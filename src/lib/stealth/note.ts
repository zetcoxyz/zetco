import { decodeAbiParameters, toEventSelector } from "viem";
import type { Hex } from "./scheme";

/* The announcement of a payment (ERC-5564): how its log and its metadata are read. */

export const ANNOUNCEMENT_TOPIC = toEventSelector("Announcement(uint256,address,address,bytes,bytes)");
export const SCHEME_TOPIC: Hex = `0x${"1".padStart(64, "0")}`;
const NATIVE = "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";

export type Announcement = { address: Hex; caller: Hex; ephemeralPublicKey: Hex; viewTag: number; metadata: Hex; block: number; tx: Hex };
export type Log = { topics: string[]; data: string; blockNumber: string; transactionHash: string };

export function readLog(log: Log): Announcement | null {
  try {
    if (log.topics.length !== 4 || log.topics[0] !== ANNOUNCEMENT_TOPIC || log.topics[1] !== SCHEME_TOPIC) return null;
    const [ephemeralPublicKey, metadata] = decodeAbiParameters([{ type: "bytes" }, { type: "bytes" }], log.data as Hex);
    if (ephemeralPublicKey.length !== 68 || metadata.length < 4) return null;
    return {
      address: `0x${log.topics[2].slice(-40)}`,
      caller: `0x${log.topics[3].slice(-40)}`,
      ephemeralPublicKey,
      viewTag: Number.parseInt(metadata.slice(2, 4), 16),
      metadata,
      block: Number(BigInt(log.blockNumber)),
      tx: log.transactionHash as Hex,
    };
  } catch {
    return null;
  }
}

/** Amounts named in the metadata. Only believable when the announcement was made by ZetcoPay, which writes what really moved. */
export function amounts(metadata: Hex, usdg: string): { eth: bigint; usdg: bigint } {
  const out = { eth: 0n, usdg: 0n };
  const body = metadata.slice(4);
  for (let i = 0; i + 112 <= body.length; i += 112) {
    const [selector, token, value] = [body.slice(i, i + 8), body.slice(i + 8, i + 48).toLowerCase(), BigInt(`0x${body.slice(i + 48, i + 112)}`)];
    if (selector === "eeeeeeee" && token === NATIVE) out.eth += value;
    else if (selector === "a9059cbb" && token === usdg.slice(2).toLowerCase()) out.usdg += value;
  }
  return out;
}
