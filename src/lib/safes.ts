import type { Abi } from "viem";
import { decodeFunctionResult } from "viem";
import { MULTICALL, USDG } from "@/config/chainfacts";
import { FACTORY_ADDRESS } from "@/config/contracts";
import { FACTORY_ABI, MULTICALL_ABI, SAFE_ABI } from "@/lib/abi";
import { encodeRead, read } from "@/lib/client";
import { parseAccount } from "@/lib/stealth/link";
import type { Hex } from "@/lib/stealth/scheme";

/*
 * Every Safe that names a wallet. Anybody may name anybody as guardian or recovery address, for a fraction of a cent, so a list can hold
 * thousands of Safes made by strangers. All of them are read, none is dropped, and the ones this wallet has taken part in itself come
 * first: a stranger cannot fake that, because only the wallet's own transaction makes it owner or confirms its role.
 */

export type Role = "owner" | "guardian" | "recovery";
export type SafeRow = {
  address: Hex;
  /** Null when this Safe could not be read just now. It is still listed. */
  state: { owner: Hex; guardian: Hex; recovery: Hex; role: Role; /** The wallet owns it or has confirmed its role. */ mine: boolean; ready: boolean; closed: boolean; open: boolean } | null;
};
export type SafeList = { rows: SafeRow[]; total: number; read: number; /** Every Safe was found and read. */ complete: boolean; busy: boolean };

export type Raw = { owner: Hex; guardian: Hex; recovery: Hex; guardianOk: boolean; recoveryOk: boolean; closed: boolean; open: boolean };
export type Source = { count: () => Promise<number>; page: (skip: number, take: number) => Promise<readonly string[]>; states: (safes: string[]) => Promise<(Raw | null)[]> };

const ZERO = "0x0000000000000000000000000000000000000000";
const PAGE = 500;
const CHUNK = 40;
const low = (s: string) => s.toLowerCase();

export function toRow(who: string, address: string, r: Raw | null): SafeRow {
  const role = r && ((low(r.owner) === low(who) && "owner") || (low(r.guardian) === low(who) && "guardian") || (low(r.recovery) === low(who) && "recovery") || null);
  if (!r || !role) return { address: address as Hex, state: null };
  const mine = role === "owner" || (role === "guardian" ? r.guardianOk : r.recoveryOk);
  return { address: address as Hex, state: { owner: r.owner, guardian: r.guardian, recovery: r.recovery, role, mine, ready: r.guardianOk && r.recoveryOk && !r.closed, closed: r.closed, open: r.open && !r.closed } };
}

/** Lower comes first: own Safes with a withdrawal running, Safes that could not be read, other own Safes, then those of strangers. */
export function rank({ state: s }: SafeRow): number {
  if (!s) return 1;
  if (s.mine) return s.open ? 0 : s.closed ? 3 : 2;
  return s.open ? 4 : s.closed ? 6 : 5;
}

async function twice<T>(f: () => Promise<T>, waitMs: number): Promise<T> {
  try {
    return await f();
  } catch {
    await new Promise((r) => setTimeout(r, waitMs));
    return f();
  }
}

export async function listSafes(who: string, source: Source, onUpdate: (l: SafeList) => void = () => {}, waitMs = 800): Promise<SafeList> {
  const all = new Set<string>();
  let total = await twice(source.count, waitMs);
  // Newest first, until the list ends. A Safe made meanwhile moves the rest back, so pages can overlap but never leave a gap. What is
  // missing after the first round can only be the newest ones, which the next round reads.
  for (let round = 0; round < 3 && all.size < total; round++) {
    const want = round === 0 ? Infinity : total - all.size;
    for (let skip = 0; skip < want; skip += PAGE) {
      const page = await twice(() => source.page(skip, Math.min(PAGE, want - skip)), waitMs);
      for (const a of page) all.add(low(a));
      if (page.length < PAGE) break;
    }
    total = Math.max(total, await twice(source.count, waitMs));
  }

  const order = [...all];
  const chunks: string[][] = [];
  for (let i = 0; i < order.length; i += CHUNK) chunks.push(order.slice(i, i + CHUNK));
  // From both ends: a flood of new Safes must not keep an old one waiting until the end.
  const queue: string[][] = [];
  while (chunks.length) queue.push(chunks.shift()!, ...(chunks.length ? [chunks.pop()!] : []));

  const rows = new Map<string, SafeRow>();
  const at = new Map(order.map((a, i) => [a, i]));
  const snapshot = (busy: boolean): SafeList => {
    const list = [...rows.values()].sort((a, b) => rank(a) - rank(b) || at.get(a.address)! - at.get(b.address)!);
    return { rows: list, total, read: rows.size, complete: rows.size >= total && list.every((r) => r.state), busy };
  };
  onUpdate(snapshot(true));
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      for (let part = queue.shift(); part; part = queue.shift()) {
        const safes = part;
        const states = await twice(() => source.states(safes), waitMs).catch(() => safes.map(() => null));
        safes.forEach((s, i) => rows.set(s, toRow(who, s, states[i] ?? null)));
        onUpdate(snapshot(true));
      }
    }),
  );
  const done = snapshot(false);
  onUpdate(done);
  return done;
}

const FNS = ["owner", "guardian", "recovery", "guardianConfirmed", "recoveryConfirmed", "closed"] as const;

/** The factory on the chain, read by this browser at a public RPC. The factory lists only Safes it made itself. */
export const chainSource = (who: string): Source => ({
  count: async () => Number(await read<bigint>({ to: FACTORY_ADDRESS, abi: FACTORY_ABI, fn: "safesCountOf", args: [who] })),
  page: (skip, take) => read<string[]>({ to: FACTORY_ADDRESS, abi: FACTORY_ABI, fn: "safesOf", args: [who, BigInt(skip), BigInt(take)] }),
  states: async (safes) => {
    const asks = safes.flatMap((to) => [...FNS.map((fn) => ({ to, fn, args: [] as unknown[] })), ...[ZERO, USDG].map((a) => ({ to, fn: "requestOf", args: [a] as unknown[] }))]);
    const calls = asks.map((q) => ({ target: q.to, allowFailure: true, callData: encodeRead({ ...q, abi: SAFE_ABI }) }));
    calls.push({ target: MULTICALL, allowFailure: false, callData: encodeRead({ to: MULTICALL, abi: MULTICALL_ABI, fn: "getCurrentBlockTimestamp" }) });
    const out = await read<{ success: boolean; returnData: Hex }[]>({ to: MULTICALL, abi: MULTICALL_ABI, fn: "aggregate3", args: [calls] });
    const now = BigInt(out[out.length - 1].returnData);
    const width = FNS.length + 2;
    return safes.map((_, i) => {
      try {
        const v = asks.slice(i * width, (i + 1) * width).map((q, k) => {
          const o = out[i * width + k];
          if (!o.success) throw new Error("unread");
          return decodeFunctionResult({ abi: SAFE_ABI as Abi, functionName: q.fn, data: o.returnData } as never) as unknown;
        });
        const open = [v[6], v[7]].some((r) => (r as bigint[])[2] > 0n && (r as bigint[])[4] > now);
        return { owner: v[0] as Hex, guardian: v[1] as Hex, recovery: v[2] as Hex, guardianOk: v[3] as boolean, recoveryOk: v[4] as boolean, closed: v[5] as boolean, open };
      } catch {
        return null;
      }
    });
  },
});

/** A Safe address, or a whole link to a Safe, typed or pasted. */
export const readSafeTarget = (text: string): Hex | null => parseAccount(/^\s*https?:\/\/[^\s#]+\/safe\/?#(\S+)\s*$/.exec(text)?.[1] ?? text);
