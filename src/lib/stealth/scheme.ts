import { secp256k1 } from "@noble/curves/secp256k1.js";
import { keccak_256 } from "@noble/hashes/sha3.js";
import { bytesToHex, concatBytes, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { getAddress } from "viem";

/*
 * ERC-5564 scheme 1 (secp256k1 with view tags). All curve arithmetic is @noble/curves; this file only puts the steps of the
 * standard in order. Nothing here talks to the network or stores anything.
 *
 *   payer:     shared = r·V        h = keccak(shared)     one-time address = address(S + h·G)     sends R = r·G and h[0]
 *   recipient: shared = v·R        same h                 one-time key     = s + h (mod n)
 *
 * The standard does not say how the shared point is written before hashing. Wallets in use hash the 33-byte compressed form, so
 * payments are made that way. The notebook published with the standard hashes the 64 bytes x and y. Scanning accepts both.
 */

const Point = secp256k1.Point;
const N = Point.Fn.ORDER;

export type Hex = `0x${string}`;
export type SharedForm = "compressed" | "xy";
export type Keys = { spend: Uint8Array; view: Uint8Array };
export type OneTime = { address: Hex; ephemeralPublicKey: Hex; viewTag: number };

export const hex = (b: Uint8Array): Hex => `0x${bytesToHex(b)}`;
export const unhex = (h: string) => hexToBytes(h.replace(/^0x/, ""));

const addressOf = (point: InstanceType<typeof Point>): Hex => getAddress(hex(keccak_256(point.toBytes(false).slice(1)).slice(-20)));

/** The shared point, 65 bytes. The costly step, done once per announcement. */
const sharedPoint = (secret: Uint8Array, publicKey: Uint8Array) => secp256k1.getSharedSecret(secret, publicKey, false);

/** keccak of the shared point as a number the curve can use, plus the view tag (its first byte). */
function hashShared(point: Uint8Array, form: SharedForm): { h: bigint; tag: number } {
  const digest = keccak_256(form === "compressed" ? Point.fromBytes(point).toBytes(true) : point.slice(1));
  const h = Point.Fn.create(BigInt(hex(digest)));
  if (h === 0n) throw new Error("Unusable shared secret.");
  return { h, tag: digest[0] };
}

export function newKeys(): Keys {
  return { spend: secp256k1.utils.randomSecretKey(), view: secp256k1.utils.randomSecretKey() };
}

export const validSecret = (b: Uint8Array) => b.length === 32 && secp256k1.utils.isValidSecretKey(b);

// ------------------------------------------------------------------ public payment address (stealth meta-address)

/** ERC-3770 short name of Robinhood Chain in ethereum-lists/chains. */
export const SHORT_NAME = "robinhoodchain";

export const metaAddressOf = (k: Keys): Hex => hex(concatBytes(secp256k1.getPublicKey(k.spend, true), secp256k1.getPublicKey(k.view, true)));
export const metaUri = (meta: Hex) => `st:${SHORT_NAME}:${checksummed(meta)}`;

/**
 * The standard gives a payment address no protection against a wrong character, and half of all such mistakes give another usable
 * address that nobody can open. ZETCO writes the check into upper and lower case, the way ERC-55 does for wallet addresses, so every
 * other wallet still reads the address: with d1 = keccak256(the 132 lower-case digits as text), d2 = keccak256(d1), d3 = keccak256(d2),
 * the letter at position i is upper case when hex digit i of d1 d2 d3 is 8 or more.
 */
export function checksummed(meta: string): Hex {
  const low = meta.slice(2).toLowerCase();
  let part: Uint8Array = utf8ToBytes(low);
  let bits = "";
  while (bits.length < low.length) bits += bytesToHex((part = keccak_256(part)));
  return `0x${[...low].map((c, i) => (parseInt(bits[i], 16) >= 8 ? c.toUpperCase() : c)).join("")}`;
}

/** `checked` is true when upper and lower case carried the check and it was right. */
export type Meta = { spendPublic: Uint8Array; viewPublic: Uint8Array; meta: Hex; checked: boolean };

/**
 * Reads "st:<chain>:0x…" or the bare 66 bytes. Null when it is not two points on the curve, when it names another chain, or when the
 * mixed case does not fit the digits. All lower or all upper case is a plain ERC-5564 address: valid, but not checked.
 */
export function parseMeta(text: string): Meta | null {
  const m = /^(?:st:([^:]{1,32}):)?(0x[0-9a-fA-F]{132})$/.exec(text.trim());
  if (!m || (m[1] !== undefined && m[1] !== SHORT_NAME)) return null;
  const digits = m[2].slice(2);
  const plain = digits === digits.toLowerCase() || digits === digits.toUpperCase();
  if (!plain && checksummed(m[2]) !== m[2]) return null;
  const raw = unhex(m[2]);
  const [spendPublic, viewPublic] = [raw.slice(0, 33), raw.slice(33)];
  try {
    Point.fromBytes(spendPublic).assertValidity();
    Point.fromBytes(viewPublic).assertValidity();
  } catch {
    return null;
  }
  return { spendPublic, viewPublic, meta: hex(raw), checked: !plain };
}

// ------------------------------------------------------------------ payer

/** A fresh one-time address for one payment. `ephemeral` is only passed by tests; it must never be used twice. */
export function oneTimeAddress(to: Meta, ephemeral: Uint8Array = secp256k1.utils.randomSecretKey(), form: SharedForm = "compressed"): OneTime {
  const { h, tag } = hashShared(sharedPoint(ephemeral, to.viewPublic), form);
  const point = Point.fromBytes(to.spendPublic).add(Point.BASE.multiply(h));
  point.assertValidity();
  return { address: addressOf(point), ephemeralPublicKey: hex(secp256k1.getPublicKey(ephemeral, true)), viewTag: tag };
}

// ------------------------------------------------------------------ recipient

export type Note = { ephemeralPublicKey: string; viewTag: number; address: string };

/** Whether an announced payment belongs to these keys, and which form its payer used. Malformed notes are simply not ours. */
export function isMine(note: Note, view: Uint8Array, spendPublic: Uint8Array): SharedForm | null {
  if (!/^0x0[23][0-9a-fA-F]{64}$/.test(note.ephemeralPublicKey)) return null;
  try {
    const point = sharedPoint(view, unhex(note.ephemeralPublicKey));
    for (const form of ["compressed", "xy"] as const) {
      const { h, tag } = hashShared(point, form);
      if (tag !== note.viewTag) continue;
      if (addressOf(Point.fromBytes(spendPublic).add(Point.BASE.multiply(h))).toLowerCase() === note.address.toLowerCase()) return form;
    }
  } catch {
    // not a point on the curve
  }
  return null;
}

/** The private key of a one-time address. */
export function oneTimeKey(k: Keys, ephemeralPublicKey: string, form: SharedForm): Hex {
  const { h } = hashShared(sharedPoint(k.view, unhex(ephemeralPublicKey)), form);
  const key = (BigInt(hex(k.spend)) + h) % N;
  if (key === 0n) throw new Error("Unusable key.");
  return hex(Point.Fn.toBytes(key));
}
