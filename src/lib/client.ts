import { decodeErrorResult, decodeFunctionResult, encodeFunctionData, type Abi } from "viem";
import { CHAIN } from "@/config/brand";
import { FACTORY_ABI, PAY_ABI, SAFE_ABI } from "@/lib/abi";
import { isNeutral } from "@/lib/neutral";
import { buildTxFees, gasShortfall, type TxFees } from "@/lib/txfees";

const ALL_ERRORS = [...PAY_ABI, ...SAFE_ABI, ...FACTORY_ABI].filter((x) => x.type === "error");

/** Plain words for each refusal of the contracts. */
export const ERROR_WORDS: Record<string, string> = {
  ZeroAmount: "The amount must be more than zero.",
  BadStealthAddress: "The one-time address is not usable. Start again for a fresh one.",
  BadEphemeralKey: "The payment note is damaged. Start again.",
  NotAContract: "A contract this one needs is missing at the given address.",
  TransferFailed: "The transfer was refused. The receiver may not accept it, or the USDG issuer has paused USDG or frozen an address.",
  BadRoles: "Owner, guardian and recovery must be three different addresses.",
  NotOwner: "Only the Safe's owner can do that.",
  NotGuardian: "Only the Safe's guardian can do that.",
  NotAwaited: "This address has nothing to confirm here.",
  NotReady: "The guardian and the recovery address must both confirm first.",
  SafeClosed: "This Safe was closed by its guardian. It takes no more deposits or requests.",
  StillOpen: "This Safe is still open.",
  OverCap: "That would go over the Safe's limit of 0.25 ETH and 500 USDG.",
  BadAsset: "A Safe holds only ETH and USDG.",
  BadAmount: "The amount must be more than zero and not more than the Safe holds.",
  BadDestination: "This address cannot be the destination.",
  AlreadyRequested: "There is already an open request for this coin. Take it back first.",
  NothingRequested: "There is no open request for this coin.",
  TooEarly: "The 24 hours are not over yet.",
  Expired: "This request ran out 7 days after its unlock. Ask again; the 24 hours start over.",
};

/*
 * Browser-side reads. A read that names a wallet, a one-time address, a Safe or a transaction goes straight to a public RPC of the chain, never to
 * this site's server (see neutral.ts). Neutral reads try the site's relay first, because some networks intercept the RPC host.
 */

// A local test chain (anvil) gets no mainnet fallback, so reads never mix two chains.
const LOCAL = /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/|$)/.test(CHAIN.rpc);
const DIRECT = LOCAL ? [CHAIN.rpc] : [...new Set([CHAIN.rpc, ...CHAIN.fallbackRpcs])];
let preferred = 0; // the direct endpoint that answered last

function endpointsFor(calls: { method: string; params: unknown[] }[]): string[] {
  // Old logs: only the relay and the first endpoint keep them all. An empty answer from another one would hide payments.
  if (calls.some((c) => c.method === "eth_getLogs")) return ["/api/rpc", CHAIN.rpc];
  const direct = DIRECT.map((_, n) => DIRECT[(preferred + n) % DIRECT.length]);
  return calls.every((c) => isNeutral(c)) ? ["/api/rpc", ...direct] : direct;
}
const worked = (url: string) => {
  const i = DIRECT.indexOf(url);
  if (i >= 0) preferred = i;
};
const post = (url: string, body: unknown) => fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), cache: "no-store", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(20_000) });

export class ChainError extends Error {
  constructor(
    message: string,
    readonly data: string | null = null,
    readonly final = false,
  ) {
    super(message);
  }
}

type RpcBody = { id?: number; result?: unknown; error?: { message?: string; data?: unknown; code?: number } | string };

function errorData(e: { data?: unknown }) {
  if (typeof e.data === "string") return e.data;
  const inner = e.data as { data?: unknown } | null;
  return inner && typeof inner.data === "string" ? inner.data : null;
}

/** One JSON-RPC call with endpoint fallback. A revert is final (not retried elsewhere). */
export async function rpcCall<T>(method: string, params: unknown[]): Promise<T> {
  let last: unknown = null;
  for (const url of endpointsFor([{ method, params }])) {
    try {
      const res = await post(url, { jsonrpc: "2.0", id: 1, method, params });
      const body = (await res.json().catch(() => null)) as RpcBody | null;
      if (!body) throw new Error(`RPC ${res.status}`);
      if (typeof body.error === "string") throw new Error(body.error);
      if (body.error) {
        const final = body.error.code === 3;
        throw new ChainError(body.error.message ?? "RPC error", errorData(body.error), final);
      }
      worked(url);
      return body.result as T;
    } catch (error) {
      if (error instanceof ChainError && error.final) throw error;
      last = error;
    }
  }
  throw last instanceof Error ? last : new Error("The chain could not be reached.");
}

/** A batch where each entry may fail on its own (null). Entries an endpoint refuses, other than reverts, are asked at the next one. */
export async function rpcBatchLoose(calls: { method: string; params: unknown[] }[]): Promise<(unknown | null)[]> {
  if (calls.length === 0) return [];
  const out: (unknown | null)[] = calls.map(() => null);
  let open = calls.map((_, i) => i);
  let answered = false;
  let last: unknown = null;
  for (const url of endpointsFor(calls)) {
    try {
      const res = await post(url, open.map((i) => ({ jsonrpc: "2.0", id: i, ...calls[i] })));
      const body = (await res.json().catch(() => null)) as RpcBody[] | RpcBody | null;
      if (!Array.isArray(body)) throw new Error(typeof body?.error === "string" ? body.error : `RPC ${res.status}`);
      const settled = new Set<number>();
      for (const e of body) {
        if (typeof e.id !== "number" || !open.includes(e.id)) continue;
        if (!e.error && e.result !== undefined) out[e.id] = e.result;
        else if (typeof e.error !== "object" || (e.error.code !== 3 && !/revert/i.test(e.error.message ?? ""))) continue;
        settled.add(e.id);
      }
      if (!answered) worked(url);
      answered = true;
      open = open.filter((i) => !settled.has(i));
      if (!open.length) break;
    } catch (error) {
      last = error;
    }
  }
  if (answered) return out;
  throw last instanceof Error ? last : new Error("The chain could not be reached.");
}

/**
 * Runs a contract call as eth_call from the sender before the wallet opens, so a refusal reaches the visitor in plain words
 * (the contract's own reason) instead of a wallet's generic gas message. Only a revert is thrown; an unreachable node is not
 * a reason to stop the visitor, so it passes.
 */
export async function precheck(from: string, to: string, data: string): Promise<void> {
  try {
    await rpcCall<string>("eth_call", [{ from, to, data }, "latest"]);
  } catch (e) {
    if (e instanceof ChainError && e.final) throw e;
  }
}

/**
 * Gas and EIP-1559 fees for a write, asked from the browser at a public RPC: eth_estimateGas from the sender, then the
 * latest base fee. A refusal by the contract or the node (revert, not enough ETH for gas) is thrown as a final ChainError, so
 * its reasons are shown and the wallet never opens; when no endpoint answers, nothing is sent either. A sender holding less ETH
 * than the gas can cost (eth_getBalance) is stopped here too, with both amounts in the message.
 */
export async function prepareTx(tx: { from: string; to?: string; data: string; value?: string }): Promise<TxFees> {
  const call = { from: tx.from, ...(tx.to ? { to: tx.to } : {}), data: tx.data, ...(tx.value ? { value: tx.value } : {}) };
  let estimate: string;
  let baseFee: string | undefined;
  try {
    estimate = await rpcCall<string>("eth_estimateGas", [call, "latest"]);
    const block = await rpcCall<{ baseFeePerGas?: string } | null>("eth_getBlockByNumber", ["latest", false]);
    baseFee = block?.baseFeePerGas ?? (await rpcCall<string>("eth_gasPrice", []));
  } catch (e) {
    if (e instanceof ChainError && e.final) throw e;
    if (e instanceof ChainError) throw new ChainError(`The chain refused the gas estimate, so nothing was sent: ${e.message}`, e.data, true);
    throw new Error("Could not estimate gas from the chain right now, so nothing was sent. Try again in a moment.");
  }
  const fees = buildTxFees(estimate, baseFee);
  // Balance check before the wallet opens: a wallet with less ETH than gas limit × max fee would refuse or fail anyway. If the
  // balance cannot be read, the wallet decides.
  const balance = await rpcCall<string>("eth_getBalance", [tx.from, "latest"]).catch(() => null);
  if (typeof balance === "string") {
    const short = gasShortfall(balance, fees, CHAIN.name, tx.value ?? "0x0");
    if (short) throw new ChainError(short, null, true);
  }
  return fees;
}

export type Read = { to: string; abi: Abi; fn: string; args?: readonly unknown[] };

export const encodeRead = (r: Read) => encodeFunctionData({ abi: r.abi, functionName: r.fn, args: r.args ?? [] } as never);

export async function read<T>(r: Read): Promise<T> {
  const raw = await rpcCall<`0x${string}`>("eth_call", [{ to: r.to, data: encodeRead(r) }, "latest"]);
  return decodeFunctionResult({ abi: r.abi, functionName: r.fn, data: raw } as never) as T;
}

/** Many reads in batches of 20; a read that fails or does not decode is null. */
export async function readMany(reads: Read[]): Promise<unknown[]> {
  const out: unknown[] = [];
  for (let i = 0; i < reads.length; i += 20) {
    const chunk = reads.slice(i, i + 20);
    const raw = await rpcBatchLoose(chunk.map((r) => ({ method: "eth_call", params: [{ to: r.to, data: encodeRead(r) }, "latest"] })));
    chunk.forEach((r, k) => {
      try {
        out.push(typeof raw[k] === "string" && (raw[k] as string).length > 2 ? decodeFunctionResult({ abi: r.abi, functionName: r.fn, data: raw[k] as `0x${string}` } as never) : null);
      } catch {
        out.push(null);
      }
    });
  }
  return out;
}

/** Waits for a transaction receipt; resolves its status. */
export type ReceiptLog = { address: string; topics: string[]; data: string };

export async function waitForReceipt(hash: string, timeoutMs = 120_000): Promise<{ ok: boolean; blockNumber: number; contractAddress: string | null; logs: ReceiptLog[] }> {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const r = await rpcCall<{ status: string; blockNumber: string; contractAddress: string | null; logs?: ReceiptLog[] } | null>("eth_getTransactionReceipt", [hash]).catch(() => null);
    if (r) return { ok: r.status === "0x1", blockNumber: Number(BigInt(r.blockNumber)), contractAddress: r.contractAddress, logs: r.logs ?? [] };
    await new Promise((res) => setTimeout(res, 1200));
  }
  throw new Error("No receipt yet. The transaction may still land; check the explorer.");
}

export type SimCall = { from?: string; to: string; data?: string; value?: bigint };
/** Calls that share one made-up block: its time in seconds, and ETH that some addresses are given for the answer. */
export type SimBlock = { time?: bigint; give?: Record<string, bigint>; calls: SimCall[] };
export type SimAnswer = { ok: boolean; data: string; gas: number; logs: ReceiptLog[]; /** Plain words when the contract refused. */ refusal: string };

/**
 * Asks a public RPC what the contracts on the chain would do (eth_simulateV1). Later calls see what earlier ones did, and nothing is signed,
 * sent or kept. An answer that is not complete is an error, never a success. It goes straight to the RPC: our relay takes no such request.
 */
export async function simulate(blocks: SimBlock[]): Promise<SimAnswer[][]> {
  const q = (n: bigint) => `0x${n.toString(16)}`;
  const blockStateCalls = blocks.map((b) => ({
    ...(b.time === undefined ? {} : { blockOverrides: { time: q(b.time) } }),
    ...(b.give ? { stateOverrides: Object.fromEntries(Object.entries(b.give).map(([a, v]) => [a, { balance: q(v) }])) } : {}),
    calls: b.calls.map((c) => ({ ...(c.from ? { from: c.from } : {}), to: c.to, data: c.data ?? "0x", value: q(c.value ?? 0n), gas: "0x2dc6c0" })),
  }));
  type RawCall = { status?: unknown; returnData?: unknown; gasUsed?: unknown; logs?: unknown; error?: { message?: string; data?: unknown } };
  const out = await rpcCall<{ calls?: RawCall[] }[]>("eth_simulateV1", [{ blockStateCalls, validation: false, traceTransfers: false }, "latest"]);
  if (!Array.isArray(out) || out.length !== blocks.length) throw new Error("The chain gave no complete answer. Nothing was shown by this run.");
  return out.map((b, i) => {
    if (!Array.isArray(b?.calls) || b.calls.length !== blocks[i].calls.length) throw new Error("The chain gave no complete answer. Nothing was shown by this run.");
    return b.calls.map((c): SimAnswer => {
      if ((c.status !== "0x1" && c.status !== "0x0") || typeof c.returnData !== "string") throw new Error("The chain gave an answer this page cannot read.");
      const ok = c.status === "0x1";
      const why = typeof c.error?.data === "string" ? c.error.data : c.returnData;
      return { ok, data: c.returnData, gas: Number(c.gasUsed ?? 0), logs: Array.isArray(c.logs) ? (c.logs as ReceiptLog[]) : [], refusal: ok ? "" : explain(new ChainError(c.error?.message ?? "The call was refused.", why, true)) };
    });
  });
}

/** Plain words for a revert from our contracts, or the wallet's own message. */
export function explain(cause: unknown): string {
  const e = cause as { code?: number; message?: string; data?: unknown; cause?: unknown } | null;
  if (e?.code === 4001) return "The request was declined in the wallet.";
  const data = e instanceof ChainError ? e.data : typeof e?.data === "string" ? e.data : errorData((e ?? {}) as { data?: unknown });
  if (data && data.length >= 10) {
    try {
      const d = decodeErrorResult({ abi: ALL_ERRORS as Abi, data: data as `0x${string}` });
      return ERROR_WORDS[d.errorName] ?? d.errorName;
    } catch {
      // not one of ours
    }
  }
  const msg = e?.message ?? "Something went wrong.";
  return msg.length > 220 ? `${msg.slice(0, 220)}…` : msg;
}
