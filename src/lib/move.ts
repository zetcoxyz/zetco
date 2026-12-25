import { decodeEventLog, encodeFunctionData, keccak256, parseSignature, toHex, type Hex as VHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { CHAIN } from "@/config/brand";
import { USDG } from "@/config/chainfacts";
import { PAY_ABI, USDG_ABI } from "@/lib/abi";
import { ChainError, prepareTx, rpcCall, waitForReceipt, type ReceiptLog } from "@/lib/client";
import type { Asset } from "@/lib/stealth/link";
import type { Hex, OneTime } from "@/lib/stealth/scheme";

/* What a payer sends to ZetcoPay. The payment page and the simulation use the same lines. */
export const callPay = (fn: string, args: unknown[]) => encodeFunctionData({ abi: PAY_ABI, functionName: fn, args } as never) as Hex;
export const tagHex = (n: number) => `0x${n.toString(16).padStart(2, "0")}`;
export const payEthData = (one: OneTime) => callPay("payETH", [one.address, one.ephemeralPublicKey, tagHex(one.viewTag)]);

/* Moving money out of a one-time address. The key signs in this browser; only the signed transaction leaves it. */

const usdgCall = (fn: string, args: unknown[]) => encodeFunctionData({ abi: USDG_ABI, functionName: fn, args } as never) as Hex;
export const USDG_DOMAIN = { name: "Global Dollar", version: "1", chainId: CHAIN.id, verifyingContract: USDG } as const;

/** Whether a receipt shows USDG really going from one address to the other. A green receipt alone does not prove it. */
export function movedUsdg(logs: ReceiptLog[], from: string, to: string, amount: bigint): boolean {
  return logs.some((l) => {
    if (l.address.toLowerCase() !== USDG.toLowerCase()) return false;
    try {
      const e = decodeEventLog({ abi: USDG_ABI, topics: l.topics as [VHex], data: l.data as VHex }) as unknown as { eventName: string; args: { from: string; to: string; value: bigint } };
      return e.eventName === "Transfer" && e.args.from.toLowerCase() === from.toLowerCase() && e.args.to.toLowerCase() === to.toLowerCase() && e.args.value === amount;
    } catch {
      return false;
    }
  });
}

/** Way 1: the one-time address holds ETH and pays its own fee. ETH goes out as "all of it, minus the most the fee can be". */
export async function sendFromOneTime(key: Hex, asset: Asset, to: Hex, amount: bigint, onHash: (h: string) => void, stop?: AbortSignal): Promise<{ hash: string; amount: bigint }> {
  const account = privateKeyToAccount(key);
  let value = 0n;
  const target = asset === "ETH" ? to : USDG;
  const data: Hex = asset === "ETH" ? "0x" : usdgCall("transfer", [to, amount]);
  // For ETH the estimate runs with one unit, then the full amount is what remains after the largest possible fee.
  const fees = await prepareTx({ from: account.address, to: target, data, ...(asset === "ETH" ? { value: "0x1" } : {}) });
  if (asset === "ETH") {
    value = amount - BigInt(fees.gas) * BigInt(fees.maxFeePerGas);
    if (value <= 0n) throw new Error("This address holds less ETH than the network fee of moving it.");
    // The destination may refuse the full amount (a Safe over its limit): find out before signing.
    await rpcCall("eth_estimateGas", [{ from: account.address, to: target, data, value: toHex(value) }, "latest"]);
  }
  const nonce = Number(BigInt(await rpcCall<string>("eth_getTransactionCount", [account.address, "pending"])));
  stop?.throwIfAborted(); // locked while the chain was asked: the key signs nothing more
  const raw = await account.signTransaction({ type: "eip1559", chainId: CHAIN.id, nonce, to: target, data, value, gas: BigInt(fees.gas), maxFeePerGas: BigInt(fees.maxFeePerGas), maxPriorityFeePerGas: BigInt(fees.maxPriorityFeePerGas) });
  const hash = keccak256(raw);
  onHash(hash);
  try {
    await rpcCall("eth_sendRawTransaction", [raw]);
  } catch (e) {
    // A second endpoint can answer "already known" after the first accepted it, so the chain has the last word.
    const known = await rpcCall<unknown>("eth_getTransactionByHash", [hash]).catch(() => null);
    if (!known) throw e instanceof ChainError ? new Error(`The network did not take the transaction: ${e.message}`) : e;
  }
  const r = await waitForReceipt(hash);
  if (!r.ok) throw new Error("The transfer was refused. The money is still at the one-time address.");
  if (asset === "USDG" && !movedUsdg(r.logs, account.address, to, amount)) throw new Error("The transaction went through but no USDG moved.");
  return { hash, amount: asset === "ETH" ? value : amount };
}

/** Way 2: no ETH there. The one-time key signs an EIP-3009 permission that only `to` can use, and `to` sends it. */
export async function permission(key: Hex, to: Hex, amount: bigint, stop?: AbortSignal): Promise<Hex> {
  const account = privateKeyToAccount(key);
  const block = await rpcCall<{ timestamp: string }>("eth_getBlockByNumber", ["latest", false]);
  const validBefore = BigInt(block.timestamp) + 3_600n;
  const nonce = toHex(crypto.getRandomValues(new Uint8Array(32)));
  stop?.throwIfAborted();
  const signature = await account.signTypedData({
    domain: USDG_DOMAIN,
    primaryType: "ReceiveWithAuthorization",
    types: {
      ReceiveWithAuthorization: [
        { name: "from", type: "address" },
        { name: "to", type: "address" },
        { name: "value", type: "uint256" },
        { name: "validAfter", type: "uint256" },
        { name: "validBefore", type: "uint256" },
        { name: "nonce", type: "bytes32" },
      ],
    },
    message: { from: account.address, to, value: amount, validAfter: 0n, validBefore, nonce },
  });
  const { r, s, v, yParity } = parseSignature(signature);
  return usdgCall("receiveWithAuthorization", [account.address, to, amount, 0n, validBefore, nonce, Number(v ?? BigInt(yParity + 27)), r, s]);
}

/** The EIP-2612 permit a payer signs so ZetcoPay may move exactly this amount of USDG. */
export function permitMessage(owner: string, spender: string, value: bigint, nonce: bigint, deadline: bigint): string {
  const f = (name: string, type: string) => ({ name, type });
  return JSON.stringify({
    domain: USDG_DOMAIN,
    primaryType: "Permit",
    types: {
      EIP712Domain: [f("name", "string"), f("version", "string"), f("chainId", "uint256"), f("verifyingContract", "address")],
      Permit: [f("owner", "address"), f("spender", "address"), f("value", "uint256"), f("nonce", "uint256"), f("deadline", "uint256")],
    },
    message: { owner, spender, value: String(value), nonce: String(nonce), deadline: String(deadline) },
  });
}
