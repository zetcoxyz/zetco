import { test } from "node:test";
import assert from "node:assert/strict";

// A local endpoint keeps the client on this one URL (no public fallback), so the fake fetch below sees every call.
process.env.ROBINHOOD_RPC_URL = "http://127.0.0.1:1";

test("a rate limit inside a 200 answer is retried, not taken as a failed read (F-05)", async () => {
  const { isBusyBody, rpc } = await import("./feeds/rpc");
  assert.equal(isBusyBody({ jsonrpc: "2.0", error: { code: 429, message: "Too Many Requests" } }), true);
  assert.equal(isBusyBody({ jsonrpc: "2.0", error: { code: -32000, message: "execution reverted" } }), false);
  const real = globalThis.fetch;
  let n = 0;
  globalThis.fetch = (async () => {
    n++;
    const body = n < 3 ? { jsonrpc: "2.0", id: 1, error: { code: 429, message: "Too Many Requests" } } : { jsonrpc: "2.0", id: 1, result: "0x10" };
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  try {
    assert.equal(await rpc<string>("eth_blockNumber", []), "0x10");
    assert.equal(n, 3);
  } finally {
    globalThis.fetch = real;
  }
});

test("a revert is an answer, never a busy server, whatever its text says", async () => {
  const { isBusyBody, rpc } = await import("./feeds/rpc");
  for (const error of [
    { code: 3, message: "execution reverted: rate limit reached", data: "0x08c379a0" },
    { code: 3, message: "too many requests" },
    { code: -32000, message: "execution reverted: too many requests" },
    { code: -32000, message: "rate limit", data: "0x1234" },
  ]) assert.equal(isBusyBody({ error }), false, JSON.stringify(error));
  const real = globalThis.fetch;
  let n = 0;
  globalThis.fetch = (async () => (n++, Response.json({ id: 1, error: { code: 3, message: "execution reverted: rate limit", data: "0x08c379a0" } }))) as typeof fetch;
  try {
    await assert.rejects(rpc("eth_call", []));
    assert.equal(n, 1);
  } finally {
    globalThis.fetch = real;
  }
});

test("one relayed request reaches the upstream servers a fixed number of times at most, and each of them once", async () => {
  const { MAX_ATTEMPTS, rpc, rpcBatch } = await import("./feeds/rpc");
  const before = process.env.ROBINHOOD_RPC_URL;
  delete process.env.ROBINHOOD_RPC_URL;
  const real = globalThis.fetch;
  let hosts: string[] = [];
  globalThis.fetch = (async (u: string) => (hosts.push(new URL(u).host), new Response("busy", { status: 429 }))) as typeof fetch;
  try {
    for (const ask of [() => rpc("eth_blockNumber", []), () => rpcBatch([{ method: "eth_blockNumber", params: [] }]), () => rpc("eth_getLogs", [])]) {
      hosts = [];
      await assert.rejects(ask());
      assert.ok(hosts.length <= 5, `${hosts.length} attempts`);
      assert.ok(MAX_ATTEMPTS <= 5);
    }
    hosts = [];
    await assert.rejects(rpc("eth_blockNumber", []));
    assert.equal(new Set(hosts).size, 3);
  } finally {
    globalThis.fetch = real;
    process.env.ROBINHOOD_RPC_URL = before;
  }
});
