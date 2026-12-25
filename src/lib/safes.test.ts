import assert from "node:assert/strict";
import { test } from "node:test";
import { listSafes, readSafeTarget, type Raw, type SafeList, type Source } from "./safes";

const addr = (n: number) => `0x${n.toString(16).padStart(40, "0")}` as `0x${string}`;
const [ME, OWNER, COLD, THIEF] = [addr(0xa1), addr(0xb2), addr(0xc3), addr(0xd4)];
const base: Raw = { owner: OWNER, guardian: ME, recovery: COLD, guardianOk: false, recoveryOk: false, closed: false, open: false };

/** A factory list, oldest first, that answers like the contract does. */
function factory(safes: Raw[], opts: { fail?: (s: string) => boolean; onPage?: (list: Raw[], call: number) => void } = {}): Source {
  let calls = 0;
  return {
    count: async () => safes.length,
    page: async (skip, take) => {
      opts.onPage?.(safes, calls++);
      return safes.map((_, i) => addr(0x1000 + i)).reverse().slice(skip, skip + take);
    },
    states: async (list) => {
      if (list.some((s) => opts.fail?.(s))) throw new Error("offline");
      return list.map((s) => safes[Number(s) - 0x1000]);
    },
  };
}
const real: Raw = { ...base, guardianOk: true, recoveryOk: true, open: true };
const fakes = (n: number): Raw[] => Array.from({ length: n }, () => ({ ...base, owner: THIEF, recovery: THIEF, recoveryOk: true, open: true }));

test("2,000 Safes made by a stranger cannot push the guardian's own Safe out of the list or off its top", async () => {
  const seen: SafeList[] = [];
  const l = await listSafes(ME, factory([real, ...fakes(2_000)]), (x) => seen.push(x), 0);
  assert.equal(l.rows.length, 2_001);
  assert.equal(l.complete, true);
  assert.deepEqual([l.rows[0].address, l.rows[0].state?.role, l.rows[0].state?.owner], [addr(0x1000), "guardian", OWNER]);
  assert.equal(l.rows[1].state?.mine, false, "a request in a stranger's Safe does not count as this wallet's");
  // The old one is on top early, long before the flood is read.
  const first = seen.findIndex((x) => x.rows[0]?.address === addr(0x1000));
  assert.ok(first >= 0 && seen[first].read <= 200, `only after ${seen[first]?.read}`);
  assert.ok(seen.slice(0, -1).every((x) => x.busy || x.complete));
});

test("own Safes come before strangers', and open withdrawals before quiet ones", async () => {
  const l = await listSafes(ME, factory([{ ...real, open: false }, { ...real, closed: true }, real, { ...base, owner: ME, guardian: OWNER }, ...fakes(3), base]), undefined, 0);
  assert.deepEqual(l.rows.map((r) => Number(r.address) - 0x1000), [2, 3, 0, 1, 6, 5, 4, 7]);
});

test("a Safe that cannot be read stays in the list, and the list says it is incomplete", async () => {
  const l = await listSafes(ME, factory([...fakes(60), real], { fail: (s) => s === addr(0x1000 + 60) }), undefined, 0);
  assert.equal(l.rows.length, 61);
  assert.equal(l.complete, false);
  assert.ok(l.rows.some((r) => r.address === addr(0x1000 + 60) && r.state === null));
  await assert.rejects(listSafes(ME, { ...factory([real]), count: async () => { throw new Error("offline"); } }, undefined, 0));
});

test("Safes made while the list is read are found too", async () => {
  const l = await listSafes(ME, factory([real, ...fakes(900)], { onPage: (list, call) => { if (call < 2) list.push(...fakes(7)); } }), undefined, 0);
  assert.equal(l.rows.length, 915);
  assert.equal(new Set(l.rows.map((r) => r.address)).size, 915);
  assert.equal(l.complete, true);
});

test("a Safe opens by its address or by its whole link", () => {
  const a = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168";
  for (const t of [a, ` ${a} `, a.toLowerCase(), `https://zetco.xyz/safe#${a}`]) assert.equal(readSafeTarget(t), a, t);
  for (const t of ["", "0x12", `https://zetco.xyz/pay#${a}`, a.replace("0D04", "0d04")]) assert.equal(readSafeTarget(t), null, t);
});
