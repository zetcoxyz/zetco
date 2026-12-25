import assert from "node:assert/strict";
import { test } from "node:test";
import { FILE, forget, listAt, storeFile, storeList, storedList } from "./keystore";
import { lockKeys } from "./stealth/keyfile";
import { newKeys } from "./stealth/scheme";

const box = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", { value: { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) } });
const LIST = { v: 2, next: 1, found: [] };

test("the payment list is stored only while its key file is, and never after the search was called off", async () => {
  const [keys, other] = [newKeys(), newKeys()];
  const file = await lockKeys(keys, "correct horse battery staple", 0);
  const at = listAt(file.metaAddress);
  const go = new AbortController();

  storeFile(file);
  assert.equal(await storeList(keys, file.metaAddress, LIST, go.signal), true);
  assert.deepEqual(await storedList(keys, file.metaAddress), LIST);
  forget(file.metaAddress);
  assert.equal(box.size, 0);

  // Removed in another tab while this one was sealing: no signal reached this tab yet, the storage already knows.
  storeFile(file);
  let writing = storeList(keys, file.metaAddress, LIST, go.signal);
  forget(file.metaAddress);
  assert.equal(await writing, false);
  assert.equal(box.size, 0);

  // Other keys took the place.
  storeFile(await lockKeys(other, "correct horse battery staple", 0));
  assert.equal(await storeList(keys, file.metaAddress, LIST, go.signal), false);
  assert.equal(box.has(at), false);

  // Called off in this tab while sealing, with the key file still stored: locking.
  storeFile(file);
  writing = storeList(keys, file.metaAddress, LIST, go.signal);
  go.abort();
  await assert.rejects(writing, { name: "AbortError" });
  assert.deepEqual([...box.keys()], [FILE]);
});
