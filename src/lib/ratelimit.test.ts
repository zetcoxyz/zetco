import { test } from "node:test";
import assert from "node:assert/strict";
import type { Store } from "./server/store";
import { PINNED_KEYS, forgetExpired, memorySize, spend } from "./ratelimit";

test("untracked aggregates are budgeted per overflow shard: one flooding block cannot starve the others", async () => {
  // Fill every pinned slot with distinct /24 aggregates.
  for (let i = 0; i < PINNED_KEYS; i++) {
    assert.equal(await spend(null, "t", `n4:10.${i >> 8}.${i & 255}.1`, 1, 1, 60, { aggregate: true }), true);
  }
  // One untracked /24 rotating leaves: each leaf is within its own limit, but the block stops at the
  // aggregate budget (max * 16) of its overflow shard instead of being skipped.
  const flood: boolean[] = [];
  for (let i = 0; i < 40; i++) flood.push(await spend(null, "t", `n4:11.0.0.${i + 1}`, 1, 1, 60, { aggregate: true }));
  assert.equal(flood.filter(Boolean).length, 16);
  // Other untracked blocks mostly land in other shards and still get through.
  let others = 0;
  for (let i = 1; i <= 32; i++) if (await spend(null, "t", `n4:12.${i}.0.1`, 1, 1, 60, { aggregate: true })) others++;
  assert.ok(others >= 24, `only ${others}/32 other blocks passed`);
});

test("all overflow shards together stay under one total ceiling", async () => {
  // The pinned map is already full from the test above. Spread over many fresh blocks, one request each:
  // every shard stays under its own budget, so only the total (16 * 8 = 128) can stop this.
  // Counters belong to one clock minute, so do not start in the last seconds of one.
  const left = 60_000 - (Date.now() % 60_000);
  if (left < 3_000) await new Promise((x) => setTimeout(x, left + 50));
  let served = 0;
  for (let i = 0; i < 1000; i++) if (await spend(null, "t2", `n4:13.${i >> 8}.${i & 255}.1`, 1, 1, 60, { aggregate: true })) served++;
  assert.equal(served, 128);
});

test("refused requests from one flooding block do not use up the shared total", async () => {
  // Pinned map still full. One block floods far past its shard budget...
  for (let i = 0; i < 500; i++) await spend(null, "t3", `n4:14.0.0.${(i % 250) + 1}`, 1, 1, 60, { aggregate: true });
  // ...and fresh blocks elsewhere are still served.
  let others = 0;
  for (let i = 0; i < 32; i++) if (await spend(null, "t3", `n4:15.${i}.0.1`, 1, 1, 60, { aggregate: true })) others++;
  assert.ok(others >= 24, `only ${others}/32 other blocks served`);
});

test("the store never gets a readable address, and counts still add up per caller", async () => {
  const names: string[] = [];
  const counts = new Map<string, number>();
  const store = { incrByEx: async (k: string, n: number) => (names.push(k), counts.set(k, (counts.get(k) ?? 0) + n), counts.get(k)!) } as unknown as Store;
  const ask = (ip: string) => spend(store, "t4", ip, 1, 2, 600, { aggregate: true });
  assert.deepEqual([await ask("n4:203.0.113.7"), await ask("n4:203.0.113.7"), await ask("n4:203.0.113.7"), await ask("n4:203.0.113.8")], [true, true, false, true]);
  await ask("n6:2001:db8:1:2/64");
  assert.equal(names.length, 9); // the refused third request does not reach the counter of its block
  // A whole field only: a random hash that ends in "a4" stands before a colon too.
  for (const n of names) assert.doesNotMatch(n, /203\.0\.113|2001:db8|:[na][46]:/);
});

test("counters are forgotten after their window", async () => {
  await spend(null, "t5", "n4:203.0.113.7", 1, 5, 60);
  assert.ok(memorySize() > 0);
  forgetExpired(Date.now() + 700_000);
  assert.equal(memorySize(), 0);
});

test("an address over its own limit does not use up the limit of its neighbours", async () => {
  for (let i = 0; i < 500; i++) await spend(null, "t6", "n4:203.0.113.7", 1, 2, 60, { aggregate: true });
  assert.equal(await spend(null, "t6", "n4:203.0.113.8", 1, 2, 60, { aggregate: true }), true);
});

test("open endpoints also count the whole /24 and /48, so changing the address does not help", async () => {
  process.env.TRUST_PROXY_HEADERS = "1";
  process.env.CLIENT_IP_HEADER = "cf-connecting-ip";
  const { allowPublic } = await import("./guard");
  const ask = (ip: string) => allowPublic(null, new Request("http://x/", { headers: { "cf-connecting-ip": ip } }), "t7", 1, 9_999);
  let four = 0;
  for (let i = 1; i <= 200; i++) if (await ask(`198.51.100.${i}`)) four++;
  assert.equal(four, 16);
  let six = 0;
  for (let i = 1; i <= 200; i++) if (await ask(`2001:db8:7:${i.toString(16)}::1`)) six++;
  assert.equal(six, 16);
  delete process.env.TRUST_PROXY_HEADERS;
  delete process.env.CLIENT_IP_HEADER;
});
