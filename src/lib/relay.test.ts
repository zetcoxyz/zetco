import assert from "node:assert/strict";
import { test } from "node:test";
import { encodeFunctionData } from "viem";
import { ANNOUNCER, REGISTRY, USDG } from "@/config/chainfacts";
import { FACTORY_ABI, SAFE_ABI, USDG_ABI } from "./abi";
import { FIRST_BLOCK, MIN_PART, WINDOW, isNeutral, scanParams, windowStart } from "./neutral";
import { PERSONAL, checkBatch, runRelay } from "./relay";
import { ANNOUNCEMENT_TOPIC, SCHEME_TOPIC } from "./stealth/note";

const W0 = windowStart(FIRST_BLOCK);
const whole = scanParams(W0, W0 + WINDOW - 1);
const FACTORY = "0x" + "ab".repeat(20);
const WALLET = "0x" + "cd".repeat(20);
const HASH = "0x" + "11".repeat(32);
const one = (method: string, ...params: unknown[]) => checkBatch([{ method, params }], FACTORY);
const okay = (r: ReturnType<typeof checkBatch>) => "units" in r;
const data = (abi: typeof USDG_ABI, fn: string, args: unknown[] = []) => encodeFunctionData({ abi, functionName: fn, args } as never);

test("neutral reads pass", () => {
  assert.ok(okay(one("eth_call", { to: FACTORY, data: data(FACTORY_ABI, "safeCount") }, "latest")));
  assert.ok(okay(one("eth_getLogs", ...whole)));
  assert.ok(okay(one("eth_getLogs", ...scanParams(W0 + 3 * MIN_PART, W0 + 4 * MIN_PART - 1))));
  assert.ok(okay(one("eth_getLogs", ...scanParams(W0 + WINDOW / 2, "latest"))));
  assert.ok(okay(one("eth_getBlockByNumber", "latest", false)));
  assert.ok(okay(one("eth_blockNumber")));
});

test("nothing that names a wallet, a one-time address, a Safe or a transaction gets through, alone or in a batch", () => {
  const [scan] = whole;
  const padded = "0x" + "00".repeat(12) + "cd".repeat(20);
  const personal: [string, unknown[]][] = [
    ["eth_getBalance", [WALLET, "latest"]],
    ["eth_getCode", [WALLET, "latest"]],
    ["eth_call", [{ to: USDG, data: data(USDG_ABI, "balanceOf", [WALLET]) }, "latest"]],
    ["eth_call", [{ to: USDG, data: data(USDG_ABI, "nonces", [WALLET]) }, "latest"]],
    ["eth_call", [{ to: REGISTRY, data: HASH }, "latest"]],
    ["eth_call", [{ to: FACTORY, data: data(FACTORY_ABI, "safesOf", [WALLET, 0n, 20n]) }, "latest"]],
    ["eth_call", [{ to: FACTORY, data: data(FACTORY_ABI, "isSafe", [WALLET]) }, "latest"]],
    ["eth_call", [{ to: WALLET, data: data(SAFE_ABI, "owner") }, "latest"]],
    ["eth_call", [{ from: WALLET, to: FACTORY, data: data(FACTORY_ABI, "safeCount") }, "latest"]],
    ["eth_simulateV1", [{ blockStateCalls: [{ calls: [{ to: FACTORY, data: data(FACTORY_ABI, "safeCount") }] }] }, "latest"]],
    ["eth_estimateGas", [{ from: WALLET, to: USDG, data: "0x" }, "latest"]],
    ["eth_getTransactionReceipt", [HASH]],
    ["eth_getTransactionByHash", [HASH]],
    ["eth_getTransactionCount", [WALLET, "pending"]],
    ["eth_sendRawTransaction", ["0x02"]],
    ["eth_getLogs", [{ ...scan, topics: [ANNOUNCEMENT_TOPIC, SCHEME_TOPIC, padded] }]],
    ["eth_getLogs", [{ ...scan, topics: [ANNOUNCEMENT_TOPIC, SCHEME_TOPIC, null, padded] }]],
    ["eth_getLogs", [{ ...scan, address: WALLET }]],
    ["eth_getLogs", [{ ...scan, address: [ANNOUNCER, WALLET] }]],
    ["eth_getLogs", [{ ...scan, blockHash: HASH }]],
    ["eth_getLogs", scanParams(W0, W0 + 2 * WINDOW - 1)],
    ["eth_getLogs", scanParams(W0 + 1, W0 + WINDOW)],
    ["eth_getLogs", scanParams(W0, W0 + 68_685)], // a block only one visitor would name
    ["eth_getLogs", scanParams(W0 + 68_685, "latest")],
    ["eth_getLogs", scanParams(W0 + MIN_PART, W0 + 3 * MIN_PART - 1)],
    ["eth_getLogs", scanParams(0, "latest")],
    ["eth_getLogs", [{ ...scan, toBlock: "pending" }]],
    ["eth_getLogs", [scan, WALLET]],
  ];
  for (const [method, params] of personal) {
    assert.equal(isNeutral({ method, params }, FACTORY), false, `${method} ${JSON.stringify(params).slice(0, 80)}`);
    assert.deepEqual(one(method, ...params), { error: PERSONAL }, method);
    assert.ok("error" in checkBatch([{ method: "eth_chainId" }, { method, params }], FACTORY), `${method} in a batch`);
  }
});

test("other shapes are refused", () => {
  const no = [
    one("constructor"),
    one("eth_getBlockByNumber", "latest", true),
    one("eth_getBlockByNumber", "latest", false, WALLET),
    one("eth_chainId", WALLET),
    one("eth_call", { to: FACTORY, data: data(FACTORY_ABI, "safeCount") }, "latest", { [WALLET]: { balance: "0x1" } }), // made-up balances
    checkBatch([], FACTORY),
    checkBatch(Array(21).fill({ method: "eth_chainId" }), FACTORY),
    checkBatch([{ method: "eth_getLogs", params: whole }, { method: "eth_getLogs", params: whole }], FACTORY),
  ];
  no.forEach((r, i) => assert.ok("error" in r, `case ${i} passed`));
});

test("a refused or unpaid request never reaches the RPC", async () => {
  let asked = 0;
  const deps = { charge: async () => null as string | null, one: async () => (asked++, { result: 1 }), many: async () => (asked++, []), head: async () => (asked++, 0) };
  assert.equal((await runRelay({ method: "eth_getBalance", params: [WALLET, "latest"] }, deps, FACTORY)).status, 400);
  assert.equal((await runRelay({ method: "eth_chainId" }, { ...deps, charge: async () => "no" }, FACTORY)).status, 429);
  assert.equal(asked, 0);
  assert.equal((await runRelay({ method: "eth_chainId", id: 7 }, deps, FACTORY)).status, 200);
  assert.equal(asked, 1);
});

test("the browser sends personal reads and signed transactions to the chain, never to this site", async () => {
  const { precheck, prepareTx, rpcBatchLoose, rpcCall, waitForReceipt } = await import("./client");
  const { sendFromOneTime } = await import("./move");
  const real = globalThis.fetch;
  const sent: { url: string; body: string }[] = [];
  let down = "";
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    sent.push({ url, body: String(init.body) });
    if (down && url.includes(down)) throw new Error("offline");
    const j = JSON.parse(String(init.body)) as { id: number; method: string } | { id: number; method: string }[];
    const answer = (c: { id: number; method: string }) => ({
      id: c.id,
      result: c.method === "eth_getTransactionReceipt" ? { status: "0x1", blockNumber: "0x1", contractAddress: null, logs: [] } : c.method === "eth_getBlockByNumber" ? { baseFeePerGas: "0x1" } : c.method === "eth_getBalance" ? "0xffffffffffffffff" : c.method === "eth_getLogs" ? [] : "0x5208",
    });
    return new Response(JSON.stringify(Array.isArray(j) ? j.map(answer) : answer(j)), { status: 200 });
  }) as typeof fetch;
  try {
    for (const off of ["", "rpc.mainnet", "publicnode"]) {
      down = off;
      await prepareTx({ from: WALLET, to: USDG, data: "0x" });
      await precheck(WALLET, USDG, "0x");
      await rpcCall("eth_getBalance", [WALLET, "latest"]);
      await rpcBatchLoose([{ method: "eth_chainId", params: [] }, { method: "eth_call", params: [{ to: USDG, data: data(USDG_ABI, "balanceOf", [WALLET]) }, "latest"] }]);
      await waitForReceipt(HASH);
      await sendFromOneTime(`0x${"22".repeat(32)}`, "ETH", WALLET as `0x${string}`, 10n ** 18n, () => {});
    }
    const here = sent.filter((r) => r.url.startsWith("/"));
    assert.ok(sent.length - here.length > 20);
    for (const r of here) assert.doesNotMatch(r.body.toLowerCase(), /cdcdcdcd|11111111|sendraw|estimategas|getbalance/);
    down = "";
    sent.length = 0;
    await rpcCall("eth_getLogs", whole);
    assert.deepEqual(sent.map((s) => s.url), ["/api/rpc"], "looking for payments uses the relay");
    // If the relay fails, only the endpoint that keeps every old log may answer. An empty list from another would hide payments.
    down = "/api/rpc";
    sent.length = 0;
    await rpcCall("eth_getLogs", whole);
    assert.deepEqual(sent.map((s) => new URL(s.url, "http://x").host), ["x", "rpc.mainnet.chain.robinhood.com"]);
  } finally {
    globalThis.fetch = real;
  }
});

test("a range that stays open at the end is relayed only from the current window", async () => {
  const asked: string[] = [];
  const at = (head: number | null) => ({ charge: async () => null, one: async (m: string) => (asked.push(m), { result: [] }), many: async () => [], head: async () => head });
  const ask = async (from: number, head: number | null, to: number | "latest" = "latest") => (await runRelay({ method: "eth_getLogs", params: scanParams(from, to) }, at(head), FACTORY)).status;
  const W2 = W0 + 2 * WINDOW;
  const now = W2 + 200_000;
  assert.equal(await ask(W0, now), 400, "two windows ago: 1.1 million blocks for the price of one read");
  assert.equal(await ask(W2 - MIN_PART, now), 400, "the window before");
  assert.equal(asked.length, 0, "a refused range never reaches the RPC");
  assert.equal(await ask(W2, now), 200);
  assert.equal(await ask(W2 + WINDOW / 4, now), 200, "a half of the current window");
  assert.equal(await ask(W2 - WINDOW, now, W2 - 1), 200, "a closed old window needs no head");
  // The browser and this server do not see the same block at the same moment, so a window edge is not a wall.
  assert.equal(await ask(W2 - WINDOW, W2 + 50), 200, "the head just left the window");
  assert.equal(await ask(W2, W2 - 50), 200, "the head is about to enter the window");
  assert.equal(await ask(W2 + WINDOW, now), 400, "a window that has not begun");
  // Nobody can say what is current: refuse, do not guess.
  assert.equal(await ask(W2, null), 503);
  assert.equal(await ask(W2, null, W2 + WINDOW - 1), 200);
});
