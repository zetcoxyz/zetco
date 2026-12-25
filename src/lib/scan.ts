import { USDG } from "@/config/chainfacts";
import { PAY_ADDRESS } from "@/config/contracts";
import { ChainError, read, rpcCall } from "@/lib/client";
import { USDG_ABI } from "@/lib/abi";
import { FIRST_BLOCK, MIN_PART, WINDOW, scanParams, windowStart } from "@/lib/neutral";
import { amounts, readLog, type Log } from "@/lib/stealth/note";
import { isMine, metaAddressOf, unhex, type Hex, type Keys, type SharedForm } from "@/lib/stealth/scheme";

/*
 * Finds payments: every announcement is fetched, for all recipients, and tried with the viewing key in this browser. The chain is read
 * in fixed windows that are the same for every visitor (neutral.ts), so a request carries nothing that belongs to one person.
 */

/** What ZetcoPay moved to an address, by transaction. Amounts are decimal text. */
type Paid = Record<string, { block: number; eth: string; usdg: string }>;
/** One address that belongs to these keys. `tx` and `block` are the first note seen for it, which anybody may have written. */
export type Found = { address: Hex; ephemeralPublicKey: Hex; form: SharedForm; block: number; tx: Hex; paid: Paid };
export type FoundList = { v: 2; next: number; found: Found[] };

/** Read again on every visit: about half an hour of blocks, in case the server that keeps the logs was behind. */
const LAG = 20_000;

export const headBlock = async () => Number(BigInt(await rpcCall<string>("eth_blockNumber", [])));

export const emptyList = (from: number): FoundList => ({ v: 2, next: windowStart(from), found: [] });
export const isList = (l: unknown): l is FoundList => {
  const x = l as FoundList | null;
  return x?.v === 2 && Number.isSafeInteger(x.next) && Array.isArray(x.found);
};

async function logs(from: number, size: number, head: number, stop?: AbortSignal): Promise<Log[]> {
  stop?.throwIfAborted();
  const to = from + size - 1;
  try {
    return await rpcCall<Log[]>("eth_getLogs", scanParams(from, to <= head ? to : "latest"));
  } catch (e) {
    stop?.throwIfAborted();
    // Too many in one answer, or a passing refusal: ask for both halves. The smallest part that still fails is a real error.
    const half = size / 2;
    if (half < MIN_PART || !(e instanceof ChainError)) throw e;
    return [...(await logs(from, half, head, stop)), ...(from + half <= head ? await logs(from + half, half, head, stop) : [])];
  }
}

const newest = (f: Found) => Math.max(...Object.values(f.paid).map((p) => p.block), Object.keys(f.paid).length ? 0 : f.block);

/**
 * `keep` gets the list after every window, so a search that breaks off loses nothing. After `stop` nothing more is asked, reported or
 * kept: the keys may have been locked or removed while an answer was on its way.
 */
export async function scan(keys: Keys, list: FoundList, onProgress: (done: number) => void, keep: (l: FoundList) => unknown = () => {}, stop?: AbortSignal): Promise<FoundList> {
  stop?.throwIfAborted();
  const head = await headBlock();
  stop?.throwIfAborted();
  const start = windowStart(Math.min(list.next, head));
  const again = windowStart(head - LAG);
  const spendPublic = unhex(metaAddressOf(keys)).slice(0, 33);
  // One entry for each address: a note can be repeated by anybody, the money is there once.
  const found = new Map(list.found.map((f) => [f.address.toLowerCase(), f]));
  let out = list;
  for (let from = start; from <= head; from += WINDOW) {
    const all = await logs(from, WINDOW, head, stop);
    stop?.throwIfAborted();
    const fresh = new Map<string, { block: number; eth: bigint; usdg: bigint }>();
    for (let i = 0; i < all.length; i++) {
      if (i % 200 === 199) {
        await new Promise((r) => setTimeout(r));
        stop?.throwIfAborted();
      }
      const a = readLog(all[i]);
      if (!a) continue;
      const form = isMine(a, keys.view, spendPublic);
      if (!form) continue;
      const id = a.address.toLowerCase();
      let f = found.get(id);
      if (!f) found.set(id, (f = { address: a.address, ephemeralPublicKey: a.ephemeralPublicKey, form, block: a.block, tx: a.tx, paid: {} }));
      // Only ZetcoPay writes what really moved; amounts in anybody else's note prove nothing.
      if (PAY_ADDRESS === "" || a.caller.toLowerCase() !== PAY_ADDRESS) continue;
      const [part, key] = [amounts(a.metadata, USDG), `${id}|${a.tx}`];
      const sum = fresh.get(key) ?? { block: a.block, eth: 0n, usdg: 0n };
      fresh.set(key, { block: a.block, eth: sum.eth + part.eth, usdg: sum.usdg + part.usdg });
    }
    // Whole transactions are replaced, never added to, so reading a window again counts nothing twice.
    for (const [key, p] of fresh) {
      const [id, tx] = key.split("|");
      const f = found.get(id)!;
      found.set(id, { ...f, paid: { ...f.paid, [tx]: { block: p.block, eth: String(p.eth), usdg: String(p.usdg) } } });
    }
    out = { v: 2, next: Math.min(from + WINDOW, again), found: [...found.values()].sort((a, b) => newest(b) - newest(a)) };
    await keep(out);
    stop?.throwIfAborted();
    onProgress(Math.min(1, (from + WINDOW - start) / (head - start + 1)));
  }
  return out;
}

/** What ZetcoPay moved to this address in total, or null when it never paid it. */
export function paidSum(f: Found): { times: number; eth: bigint; usdg: bigint; tx: string; block: number } | null {
  const all = Object.entries(f.paid);
  if (!all.length) return null;
  const [tx, last] = all.reduce((a, b) => (b[1].block > a[1].block ? b : a));
  return { times: all.length, eth: all.reduce((n, [, p]) => n + BigInt(p.eth), 0n), usdg: all.reduce((n, [, p]) => n + BigInt(p.usdg), 0n), tx, block: last.block };
}

export type Balance = { eth: bigint; usdg: bigint };

/** One address at a time, straight from this browser to a public RPC. */
export async function balanceOf(address: string): Promise<Balance> {
  const [eth, usdg] = [await rpcCall<string>("eth_getBalance", [address, "latest"]), await read<bigint>({ to: USDG, abi: USDG_ABI, fn: "balanceOf", args: [address] })];
  return { eth: BigInt(eth), usdg };
}
export { FIRST_BLOCK };
