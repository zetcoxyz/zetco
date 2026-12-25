import { hkdf } from "@noble/hashes/hkdf.js";
import { scryptAsync } from "@noble/hashes/scrypt.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { concatBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { hex, metaAddressOf, unhex, validSecret, type Hex, type Keys } from "./scheme";

/*
 * The key file: both private keys, encrypted with a password (scrypt, then AES-256-GCM of the browser). The same text is kept in
 * this browser and downloaded as the backup. The public part is authenticated, so a changed file does not open.
 */

const KDF = { n: 65_536, r: 8, p: 1 } as const;
export const MIN_PASSWORD = 12;

/** Why a new password is refused, or null. Whoever has the file can try passwords as fast as they like, so patterns are not enough. */
export function weakPassword(p: string): string | null {
  if (p.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
  const steps = [...p].slice(1).map((c, i) => c.charCodeAt(0) - p.charCodeAt(i));
  const inRow = Math.max(...[-1, 0, 1].map((d) => steps.filter((s) => s === d).length));
  if (new Set(p).size < 5 || /^(.+?)\1+$/.test(p) || inRow > steps.length * 0.7) return "This repeats a simple pattern and would be guessed quickly. Four or more random words work well.";
  return null;
}

export type KeyFile = { format: "zetco-keys"; version: 1; metaAddress: Hex; fromBlock: number; kdf: "scrypt"; n: number; r: number; p: number; salt: Hex; iv: Hex; data: Hex };
export class WrongPassword extends Error {}

const label = (f: Pick<KeyFile, "metaAddress" | "fromBlock">) => utf8ToBytes(`zetco-keys|1|${f.metaAddress}|${f.fromBlock}`);
const own = (b: Uint8Array) => new Uint8Array(b) as Uint8Array<ArrayBuffer>;
const aes = (raw: Uint8Array, use: KeyUsage) => crypto.subtle.importKey("raw", own(raw), "AES-GCM", false, [use]);

async function seal(raw: Uint8Array, plain: Uint8Array, extra: Uint8Array) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { iv, data: new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: own(extra) }, await aes(raw, "encrypt"), own(plain))) };
}
const unseal = async (raw: Uint8Array, iv: Uint8Array, data: Uint8Array, extra: Uint8Array) =>
  new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: own(iv), additionalData: own(extra) }, await aes(raw, "decrypt"), own(data)));

const stretch = (password: string, salt: Uint8Array) => scryptAsync(utf8ToBytes(password.normalize("NFKC")), salt, { N: KDF.n, r: KDF.r, p: KDF.p, dkLen: 32 });

export async function lockKeys(keys: Keys, password: string, fromBlock: number): Promise<KeyFile> {
  const weak = weakPassword(password);
  if (weak) throw new Error(weak);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const head = { metaAddress: metaAddressOf(keys), fromBlock };
  const { iv, data } = await seal(await stretch(password, salt), concatBytes(keys.spend, keys.view), label(head));
  return { format: "zetco-keys", version: 1, ...head, kdf: "scrypt", ...KDF, salt: hex(salt), iv: hex(iv), data: hex(data) };
}

/** Checks the shape of a file somebody chose. The cost numbers are fixed, so a hostile file cannot ask for endless work. */
export function parseKeyFile(text: string): KeyFile | null {
  try {
    if (text.length > 4_000) return null;
    const f = JSON.parse(text) as KeyFile;
    const h = (v: unknown, bytes: number) => typeof v === "string" && new RegExp(`^0x[0-9a-f]{${bytes * 2}}$`).test(v);
    const good =
      f.format === "zetco-keys" && f.version === 1 && f.kdf === "scrypt" && f.n === KDF.n && f.r === KDF.r && f.p === KDF.p &&
      Number.isSafeInteger(f.fromBlock) && f.fromBlock >= 0 && h(f.metaAddress, 66) && h(f.salt, 16) && h(f.iv, 12) && h(f.data, 80);
    return good ? f : null;
  } catch {
    return null;
  }
}

export async function unlockKeys(file: KeyFile, password: string): Promise<Keys> {
  let plain: Uint8Array;
  const raw = await stretch(password, unhex(file.salt));
  try {
    plain = await unseal(raw, unhex(file.iv), unhex(file.data), label(file));
  } catch {
    throw new WrongPassword("The password does not open this file, or the file was changed.");
  }
  const keys = { spend: plain.slice(0, 32), view: plain.slice(32, 64) };
  if (!validSecret(keys.spend) || !validSecret(keys.view) || metaAddressOf(keys) !== file.metaAddress) throw new WrongPassword("The file does not hold the keys it names.");
  return keys;
}

// ------------------------------------------------------------------ the list of found payments, readable only with the keys

const listKey = (view: Uint8Array) => hkdf(sha256, view, undefined, utf8ToBytes("zetco found payments"), 32);
const LIST = utf8ToBytes("zetco-found|1");

export async function sealList(view: Uint8Array, value: unknown): Promise<string> {
  const { iv, data } = await seal(listKey(view), utf8ToBytes(JSON.stringify(value)), LIST);
  return `${hex(iv)}.${hex(data)}`;
}

export async function openList<T>(view: Uint8Array, text: string): Promise<T | null> {
  try {
    const [iv, data] = text.split(".");
    return JSON.parse(new TextDecoder().decode(await unseal(listKey(view), unhex(iv), unhex(data), LIST))) as T;
  } catch {
    return null;
  }
}
