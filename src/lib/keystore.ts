import { storageKey } from "@/config/storage";
import { parseKeyFile, openList, sealList, type KeyFile } from "@/lib/stealth/keyfile";
import type { Hex, Keys } from "@/lib/stealth/scheme";

/*
 * What this browser keeps for the recipient: the encrypted key file and, sealed with the viewing key, the list of found payments.
 * The list lives only as long as its key file. Every tab of this site shares the storage, so before a write the storage itself is asked
 * whether the key file is still there: "Remove from this browser" in one tab also ends the writing in the others.
 */

export const FILE = storageKey("keyfile");
export const listAt = (meta: string) => storageKey("found", meta.slice(-16));

const get = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null; // blocked storage reads as empty
  }
};
const put = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
    return true;
  } catch {
    return false;
  }
};
const drop = (k: string) => {
  try {
    localStorage.removeItem(k);
  } catch {
    // nothing stored
  }
};

export const storedFile = (): KeyFile | null => parseKeyFile(get(FILE) ?? "");
export const isStored = (meta: Hex) => storedFile()?.metaAddress === meta;
/** False when the browser keeps nothing, for example in some private windows. */
export const storeFile = (f: KeyFile) => put(FILE, JSON.stringify(f));
export const dropList = (meta: Hex) => drop(listAt(meta));
export function forget(meta: Hex) {
  drop(FILE);
  dropList(meta);
}

export const storedList = (keys: Keys, meta: Hex) => openList<unknown>(keys.view, get(listAt(meta)) ?? "");

/** Seals and stores the list, unless the search was called off or the key file has gone from this browser meanwhile. */
export async function storeList(keys: Keys, meta: Hex, list: unknown, stop: AbortSignal): Promise<boolean> {
  stop.throwIfAborted();
  const sealed = await sealList(keys.view, list);
  stop.throwIfAborted();
  return isStored(meta) && put(listAt(meta), sealed);
}
