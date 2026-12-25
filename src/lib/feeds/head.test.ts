import assert from "node:assert/strict";
import { test } from "node:test";
import { currentHead } from "./head";

test("the newest block is asked once for many visitors, and an unknown one is null, not an old number", async () => {
  const real = globalThis.fetch;
  process.env.ROBINHOOD_RPC_URL = "http://127.0.0.1:1";
  let asked = 0;
  let answer: unknown = { result: "0x64" };
  globalThis.fetch = (async () => (asked++, Response.json(answer))) as typeof fetch;
  try {
    assert.deepEqual(await Promise.all(Array.from({ length: 50 }, () => currentHead(1_000_000))), Array(50).fill(100));
    assert.equal(await currentHead(1_004_000), 100);
    assert.equal(asked, 1);
    answer = { error: { code: -32000, message: "no" } };
    assert.equal(await currentHead(1_005_000), null);
    answer = { result: "0x64" };
    assert.equal(await currentHead(1_010_000), 100);
    answer = { result: "soon" };
    assert.equal(await currentHead(1_015_000), null);
  } finally {
    globalThis.fetch = real;
    delete process.env.ROBINHOOD_RPC_URL;
  }
});
