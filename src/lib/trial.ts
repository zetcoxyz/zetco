import { decodeFunctionResult, encodeFunctionData, getAddress, getContractAddress } from "viem";
import { privateKeyToAddress } from "viem/accounts";
import { ANNOUNCER, MULTICALL, USDG } from "@/config/chainfacts";
import { FACTORY_ADDRESS, PAY_ADDRESS, SAFE_RULES } from "@/config/contracts";
import { FACTORY_ABI, MULTICALL_ABI, SAFE_ABI } from "@/lib/abi";
import { encodeRead, read, rpcCall, simulate, type SimAnswer, type SimCall } from "@/lib/client";
import { payEthData } from "@/lib/move";
import type { Bill } from "@/lib/stealth/link";
import { amounts, readLog, type Announcement, type Log } from "@/lib/stealth/note";
import { hex, isMine, metaAddressOf, newKeys, oneTimeAddress, oneTimeKey, parseMeta, unhex, type Hex, type Keys } from "@/lib/stealth/scheme";

/*
 * The simulation on /evidence. Keys, links and addresses come from the same functions as on /receive and /pay; the answers come from the
 * contracts deployed on the chain (client.ts, simulate). Every address is made up at the click and gets made-up ETH. Nothing is stored.
 */

const ZERO = "0x0000000000000000000000000000000000000000";
const throwaway = () => privateKeyToAddress(hex(newKeys().spend));
const balanceCall = (of: string): SimCall => ({ to: MULTICALL, data: encodeRead({ to: MULTICALL, abi: MULTICALL_ABI, fn: "getEthBalance", args: [of] }) });
const number = (a: SimAnswer) => {
  if (!a.ok || a.data.length !== 66) throw new Error("A balance could not be read, so this run shows nothing.");
  return BigInt(a.data);
};

/** A note without its block and transaction: in a simulation both are made up by the RPC, so they never reach the page. */
type TrialNote = Pick<Announcement, "address" | "caller" | "ephemeralPublicKey" | "viewTag" | "metadata">;
export type PayTrial = { address: Hex; payer: Hex; ok: boolean; refusal: string; gas: number; before: bigint; after: bigint; note: TrialNote | null };

/** Plays the payer of an ETH bill: a fresh one-time address, and the call the payment page would send. */
export async function tryPayment(bill: Bill & { amount: bigint }): Promise<PayTrial> {
  const one = oneTimeAddress(parseMeta(bill.meta)!);
  const payer = throwaway();
  const [[before, paid, after]] = await simulate([{ give: { [payer]: bill.amount }, calls: [balanceCall(one.address), { from: payer, to: PAY_ADDRESS, data: payEthData(one), value: bill.amount }, balanceCall(one.address)] }]);
  // Only a note of the announcer that was written for ZetcoPay counts, as in a real search.
  const notes = paid.logs.filter((l) => l.address.toLowerCase() === ANNOUNCER.toLowerCase()).map((l) => readLog(l as unknown as Log));
  const seen = notes.find((x) => x && x.caller.toLowerCase() === PAY_ADDRESS);
  const note = seen ? { address: seen.address, caller: seen.caller, ephemeralPublicKey: seen.ephemeralPublicKey, viewTag: seen.viewTag, metadata: seen.metadata } : null;
  return { address: one.address, payer, ok: paid.ok, refusal: paid.refusal, gas: paid.gas, before: number(before), after: number(after), note };
}

export type FindTrial = { mine: boolean; amount: bigint; opens: boolean };

/** What these keys make of a note: is it theirs, what does it say, and does their key open the address. */
export function tryKeys(keys: Keys, note: TrialNote): FindTrial {
  const form = isMine(note, keys.view, unhex(metaAddressOf(keys)).slice(0, 33));
  if (!form) return { mine: false, amount: 0n, opens: false };
  const opened = privateKeyToAddress(oneTimeKey(keys, note.ephemeralPublicKey, form));
  return { mine: true, amount: amounts(note.metadata, USDG).eth, opens: opened === getAddress(note.address) };
}

export const SAFE_TRIAL = { deposit: 100_000_000_000_000_000n, ask: 50_000_000_000_000_000n } as const;
export type SafeTrial = { early: { ok: boolean; refusal: string }; late: { ok: boolean; refusal: string }; received: bigint; left: bigint };

/** One Safe from start to end: made, confirmed twice, filled, asked, then completed one second too early and once in time. */
export async function trySafe(): Promise<SafeTrial> {
  const [owner, guardian, recovery, to] = [throwaway(), throwaway(), throwaway(), throwaway()];
  const count = await read<bigint>({ to: FACTORY_ADDRESS, abi: FACTORY_ABI, fn: "safeCount" });
  const block = await rpcCall<{ timestamp: string }>("eth_getBlockByNumber", ["latest", false]);
  // The factory makes nothing but Safes, so the number of Safes gives the address of the next one.
  const safe = getContractAddress({ from: FACTORY_ADDRESS as Hex, nonce: count + 1n });
  const call = (from: string, fn: string, args: unknown[] = []): SimCall => ({ from, to: safe, data: encodeFunctionData({ abi: SAFE_ABI, functionName: fn, args } as never) });
  const start = BigInt(block.timestamp) + 600n;
  const unlock = start + BigInt(SAFE_RULES.delay);
  const complete = call(owner, "completeWithdrawal", [ZERO]);
  const [setup, [early], [late, received, left]] = await simulate([
    {
      time: start,
      give: { [owner]: SAFE_TRIAL.deposit },
      calls: [
        { from: owner, to: FACTORY_ADDRESS, data: encodeFunctionData({ abi: FACTORY_ABI, functionName: "createSafe", args: [guardian, recovery] } as never) },
        call(guardian, "confirm"),
        call(recovery, "confirm"),
        { from: owner, to: safe, value: SAFE_TRIAL.deposit },
        call(owner, "requestWithdrawal", [ZERO, to, SAFE_TRIAL.ask]),
      ],
    },
    { time: unlock - 1n, calls: [complete] },
    { time: unlock, calls: [complete, balanceCall(to), balanceCall(safe)] },
  ]);
  if (!setup[0].ok) throw new Error(`The Safe could not be made: ${setup[0].refusal}`);
  // Somebody else may have made a Safe between the two questions. Then the calls went to another address and prove nothing.
  if (decodeFunctionResult({ abi: FACTORY_ABI, functionName: "createSafe", data: setup[0].data as Hex } as never) !== safe) throw new Error("Another Safe was made at the same moment. Run it again.");
  const stuck = setup.find((s) => !s.ok);
  if (stuck) throw new Error(`The Safe could not be prepared: ${stuck.refusal}`);
  return { early: { ok: early.ok, refusal: early.refusal }, late: { ok: late.ok, refusal: late.refusal }, received: number(received), left: number(left) };
}
