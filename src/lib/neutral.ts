import { toFunctionSelector } from "viem";
import { ANNOUNCER } from "@/config/chainfacts";
import { FACTORY_ADDRESS } from "@/config/contracts";
import { ANNOUNCEMENT_TOPIC, SCHEME_TOPIC } from "@/lib/stealth/note";

/*
 * Which chain reads may pass through this site's own server. A read is neutral when it is the same for everybody: the announcements of
 * all payments, the number of Safes, block and fee. Whatever names a wallet, a one-time address, a Safe or a transaction goes from
 * the browser straight to a public RPC, so this server never learns it. The browser (client.ts) and the relay (relay.ts) both use this
 * one rule, so a mistake in one is refused by the other.
 */

const NEUTRAL_METHODS = new Set(["eth_blockNumber", "eth_chainId", "eth_gasPrice", "eth_getBlockByNumber"]);
const SAFE_COUNT = toFunctionSelector("safeCount()");
/*
 * Announcements are read in fixed windows: every request starts and ends where everybody's requests do. When a window holds too much
 * for one answer it is halved, up to eight times, again at places that are the same for all. The newest part ends at "latest", not at a
 * block number that only one visitor saw. The official RPC refuses more than 500,000 blocks.
 */
export const WINDOW = 480_000;
export const MIN_PART = WINDOW / 256;
export const windowStart = (block: number) => Math.floor(Math.max(block, FIRST_BLOCK) / WINDOW) * WINDOW;
/** First block worth reading on this chain for ZETCO: nobody had such keys before it. */
export const FIRST_BLOCK = 145_000_000;

const HALVES = Array.from({ length: 9 }, (_, i) => WINDOW / 2 ** i);
const isFixedRange = (from: number, to: number | "latest") => from >= windowStart(0) && from % MIN_PART === 0 && (to === "latest" || HALVES.some((n) => to - from + 1 === n && from % n === 0));

/*
 * "latest" from an old start would be one request for millions of blocks. So the relay takes an open end only from the window the chain is
 * in now. This browser and the relay learn the newest block at different moments, and a long search passes a window edge on the way:
 * about ten minutes of blocks are allowed for that, which stays below the limit of the official RPC.
 */
const HEAD_DRIFT = 6_000;
/** The first block of a log request that ends at "latest", else null. */
export function openStart(call: { method: string; params?: unknown[] }): number | null {
  const f = call.params?.[0] as { fromBlock?: unknown; toBlock?: unknown } | undefined;
  return call.method === "eth_getLogs" && f?.toBlock === "latest" ? height(f.fromBlock) : null;
}
export const isCurrent = (from: number, head: number) => from >= windowStart(head - HEAD_DRIFT) && from <= head + HEAD_DRIFT;

const height = (v: unknown) => (typeof v === "string" && /^0x[0-9a-f]{1,12}$/i.test(v) ? Number(v) : NaN);

/** Exactly "all announcements of scheme 1 in one of the fixed ranges": nothing that belongs to a payer or a recipient fits in. */
function isAnnouncementScan(params: unknown[] | undefined): boolean {
  const f = params?.[0] as Record<string, unknown> | undefined;
  if (params?.length !== 1 || !f || typeof f !== "object" || Object.keys(f).sort().join() !== "address,fromBlock,toBlock,topics") return false;
  const from = height(f.fromBlock);
  const to = f.toBlock === "latest" ? "latest" : height(f.toBlock);
  return f.address === ANNOUNCER && JSON.stringify(f.topics) === JSON.stringify([ANNOUNCEMENT_TOPIC, SCHEME_TOPIC]) && isFixedRange(from, to);
}

export const scanParams = (from: number, to: number | "latest") => [{ address: ANNOUNCER, topics: [ANNOUNCEMENT_TOPIC, SCHEME_TOPIC], fromBlock: `0x${from.toString(16)}`, toBlock: to === "latest" ? to : `0x${to.toString(16)}` }];

export function isNeutral(call: { method: string; params?: unknown[] }, factory: string = FACTORY_ADDRESS): boolean {
  if (NEUTRAL_METHODS.has(call.method)) return true;
  if (call.method === "eth_getLogs") return isAnnouncementScan(call.params);
  if (call.method !== "eth_call") return false;
  const tx = call.params?.[0] as Record<string, unknown> | undefined;
  if (!tx || typeof tx !== "object" || Object.keys(tx).some((k) => !["to", "data", "gas"].includes(k))) return false;
  return factory !== "" && String(tx.to).toLowerCase() === factory.toLowerCase() && tx.data === SAFE_COUNT;
}
