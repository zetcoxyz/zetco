import "server-only";
import { rpc } from "@/lib/feeds/rpc";

/** The newest block, asked at most once every few seconds however many visitors need it. Null when the chain cannot say. */
const KEEP_MS = 5_000;
let last: { at: number; block: Promise<number | null> } | null = null;

const ask = () =>
  rpc<string>("eth_blockNumber", []).then(
    (v) => (/^0x[0-9a-f]{1,12}$/i.test(v) ? Number(v) : null),
    () => null,
  );

export function currentHead(now = Date.now()): Promise<number | null> {
  if (!last || now - last.at >= KEEP_MS) last = { at: now, block: ask() };
  return last.block;
}
