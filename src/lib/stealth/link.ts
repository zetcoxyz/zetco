import { getAddress, parseUnits, formatUnits } from "viem";
import { isAddress } from "@/config/brand";
import { keccak_256 } from "@noble/hashes/sha3.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import { metaUri, parseMeta, type Hex } from "./scheme";

/*
 * Payment links. Everything the payer needs sits behind the #, the part of an address browsers never send to a server.
 *   /pay#to=st:robinhoodchain:0x…&asset=USDG&amount=25&note=Invoice%207&check=1a2b3c4d
 * `check` covers all the other fields, so a link that lost or changed a character is refused. It proves nothing about who wrote it.
 */

export type Asset = "ETH" | "USDG";
export const DECIMALS: Record<Asset, number> = { ETH: 18, USDG: 6 };
export const MAX_NOTE = 80;
/** Largest amount a link or the form takes. It guards against slips of the keyboard; the contract has no such limit. */
export const MAX_AMOUNT: Record<Asset, bigint> = { ETH: 10n ** 20n, USDG: 10n ** 13n };

export type Bill = { meta: Hex; asset: Asset; amount: bigint | null; note: string };
/** `checked`: the whole link was checked. `addressChecked`: at least the recipient was. */
export type LinkBill = Bill & { checked: boolean; addressChecked: boolean };

/** First 8 hex digits of keccak256 over "address|asset|amount in units, or nothing|note". */
const checkOf = (b: Bill) => bytesToHex(keccak_256(utf8ToBytes(`${b.meta.toLowerCase()}|${b.asset}|${b.amount ?? ""}|${cleanNote(b.note)}`))).slice(0, 8);

/** "1.5" typed by a person → units. Null for anything that is not a plain positive number in range. */
export function parseAmount(text: string, asset: Asset): bigint | null {
  const t = text.trim();
  if (!/^\d{1,9}(\.\d+)?$/.test(t) || (t.split(".")[1]?.length ?? 0) > DECIMALS[asset]) return null;
  const v = parseUnits(t, DECIMALS[asset]);
  return v > 0n && v <= MAX_AMOUNT[asset] ? v : null;
}
export const showAmount = (v: bigint, asset: Asset) => formatUnits(v, DECIMALS[asset]);

/** Plain text only: control characters and marks that reorder text could make a note look like something else. */
export const cleanNote = (s: string) => s.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, "").trim().slice(0, MAX_NOTE);

export function makeLink(origin: string, b: Bill): string {
  const parts = [`to=${metaUri(b.meta)}`, `asset=${b.asset}`];
  if (b.amount !== null) parts.push(`amount=${showAmount(b.amount, b.asset)}`);
  const note = cleanNote(b.note);
  if (note) parts.push(`note=${encodeURIComponent(note)}`);
  parts.push(`check=${checkOf(b)}`);
  return `${origin}/pay#${parts.join("&")}`;
}

/** Reads the part behind the #. Every field must be right, and none may appear twice; otherwise the whole link is refused. */
export function readLink(fragment: string): LinkBill | { error: string } | null {
  const text = fragment.replace(/^#/, "");
  if (!text) return null;
  if (text.length > 1_000) return { error: "This link is too long to be a payment link." };
  const q = new URLSearchParams(text);
  const keys = [...q.keys()];
  if (new Set(keys).size !== keys.length || keys.some((k) => !["to", "asset", "amount", "note", "check"].includes(k))) return { error: "This link has parts that do not belong in a payment link." };
  const to = parseMeta(q.get("to") ?? "");
  if (!to) return { error: "The recipient in this link is damaged or belongs to another network. Copy the link again, or ask for a new one." };
  const asset = q.get("asset");
  if (asset !== "ETH" && asset !== "USDG") return { error: "This link asks for something other than ETH or USDG." };
  const raw = q.get("amount");
  const amount = raw === null ? null : parseAmount(raw, asset);
  if (raw !== null && amount === null) return { error: "The amount in this link cannot be read." };
  const bill: Bill = { meta: to.meta, asset, amount, note: cleanNote(q.get("note") ?? "") };
  const check = q.get("check");
  if (check !== null && check !== checkOf(bill)) return { error: "Something in this link was changed or lost on the way. Copy the link again, or ask for a new one." };
  return { ...bill, checked: check !== null, addressChecked: to.checked || check !== null };
}

/** Splits a long value into groups of four, so two people can compare it by reading aloud. */
export const groups = (v: string) => v.replace(/^0x/, "").match(/.{1,4}/g) ?? [];

/** The part behind the # when somebody pastes a whole payment link, or null. */
export const pastedLink = (text: string) => /^\s*https?:\/\/[^\s#]+\/pay\/?#(\S+)\s*$/.exec(text)?.[1] ?? null;

/** True when an account address carries no check of its own, so a wrong character would go unnoticed. */
export const isPlainAccount = (text: string) => isAddress(text.trim()) && (text.trim() === text.trim().toLowerCase() || text.trim().slice(2) === text.trim().slice(2).toUpperCase());

/** An account address typed or pasted; the checksum is checked when the text has one. */
export function parseAccount(text: string): Hex | null {
  const t = text.trim();
  if (!isAddress(t)) return null;
  if (t === t.toLowerCase() || t.slice(2) === t.slice(2).toUpperCase()) return getAddress(t.toLowerCase() as Hex);
  try {
    return getAddress(t.toLowerCase() as Hex) === t ? t : null;
  } catch {
    return null;
  }
}
