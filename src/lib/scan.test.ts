import assert from "node:assert/strict";
import { test } from "node:test";
import { encodeAbiParameters, pad } from "viem";
import { USDG } from "@/config/chainfacts";
import { ANNOUNCEMENT_TOPIC, SCHEME_TOPIC, type Log } from "./stealth/note";
import { metaAddressOf, newKeys, oneTimeAddress, parseMeta, type Hex, type Keys } from "./stealth/scheme";

const PAY = `0x${"aa".repeat(20)}`;
process.env.NEXT_PUBLIC_ROBINHOOD_RPC_URL = "http://127.0.0.1:1";
process.env.NEXT_PUBLIC_ZETCO_LOCAL_PAY = PAY;

type Sent = { fromBlock: string; toBlock: string };
const word = (n: bigint) => n.toString(16).padStart(64, "0");
const NATIVE = `eeeeeeee${"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee"}`;

/** A chain with these logs, whose head is `head`. `fail` makes chosen ranges fail. */
async function onChain<T>(head: number, logs: Log[], run: (sent: Sent[]) => Promise<T>, fail: (from: number) => boolean = () => false): Promise<T> {
  const real = globalThis.fetch;
  const sent: Sent[] = [];
  globalThis.fetch = (async (_: string, init: RequestInit) => {
    const { method, params } = JSON.parse(String(init.body)) as { method: string; params: [Sent] };
    if (method === "eth_blockNumber") return Response.json({ result: `0x${head.toString(16)}` });
    const f = params[0];
    sent.push(f);
    if (fail(Number(f.fromBlock))) return Response.json({ error: { code: -32000, message: "no" } });
    const to = f.toBlock === "latest" ? head : Number(f.toBlock);
    return Response.json({ result: logs.filter((l) => Number(l.blockNumber) >= Number(f.fromBlock) && Number(l.blockNumber) <= to) });
  }) as typeof fetch;
  try {
    return await run(sent);
  } finally {
    globalThis.fetch = real;
  }
}

const note = (keys: Keys) => oneTimeAddress(parseMeta(metaAddressOf(keys))!);
const log = (one: ReturnType<typeof note>, caller: string, block: number, tx: string, body = ""): Log => ({
  topics: [ANNOUNCEMENT_TOPIC, SCHEME_TOPIC, pad(one.address), pad(caller as Hex, { size: 32 })],
  data: encodeAbiParameters([{ type: "bytes" }, { type: "bytes" }], [one.ephemeralPublicKey, `0x${one.viewTag.toString(16).padStart(2, "0")}${body}`]),
  blockNumber: `0x${block.toString(16)}`,
  transactionHash: tx,
});
const STRANGER = `0x${"bb".repeat(20)}`;
const HEAD = 145_868_885;

test("every visitor asks our server for the same fixed block ranges, on the first visit and on later ones", async () => {
  const { scan } = await import("./scan");
  const seen: string[][] = [];
  // Two people who came back after having looked at different moments.
  for (const [first, second] of [[HEAD - 61_234, HEAD], [HEAD - 1_777, HEAD]]) {
    const keys = newKeys();
    const list = await onChain(first, [], () => scan(keys, { next: 145_800_000, found: [] } as never, () => {}));
    const asked = await onChain(second, [], async (sent) => {
      await scan(keys, list, () => {});
      return sent;
    });
    seen.push(asked.map((s) => `${Number(s.fromBlock)}-${s.toBlock}`));
    for (const s of asked) assert.equal(Number(s.fromBlock) % 1_875, 0, `block ${Number(s.fromBlock)} belongs to one visitor only`);
  }
  assert.deepEqual(seen[0], seen[1]);
});

test("a note repeated by a stranger stays one payment, and a note without money claims none", async () => {
  const { scan } = await import("./scan");
  const keys = newKeys();
  const [paid, empty] = [note(keys), note(keys)];
  const chain = [
    log(paid, STRANGER, HEAD - 90, "0x01"),
    log(paid, PAY, HEAD - 80, "0x02", `${NATIVE}${word(10n ** 16n)}`),
    log(paid, STRANGER, HEAD - 70, "0x03", `${NATIVE}${word(5n * 10n ** 18n)}`),
    log(empty, STRANGER, HEAD - 60, "0x04", `a9059cbb${USDG.slice(2)}${word(10n ** 9n)}`),
  ];
  let list = await onChain(HEAD, chain, () => scan(keys, { next: 145_800_000, found: [] } as never, () => {}));
  list = await onChain(HEAD + 100, chain, () => scan(keys, list, () => {}));
  assert.equal(list.found.length, 2, "one row for each address");
  const { paidSum } = await import("./scan");
  const row = (a: string) => list.found.find((f) => f.address.toLowerCase() === a.toLowerCase())!;
  assert.deepEqual(paidSum(row(paid.address)), { times: 1, eth: 10n ** 16n, usdg: 0n, tx: "0x02", block: HEAD - 80 });
  assert.equal(paidSum(row(empty.address)), null);
});

test("two real payments to one address add up, also two in one transaction, and reading them again changes nothing", async () => {
  const { scan, paidSum } = await import("./scan");
  const keys = newKeys();
  const one = note(keys);
  const body = `${NATIVE}${word(3n)}`;
  const chain = [log(one, PAY, HEAD - 9, "0x0a", body), log(one, PAY, HEAD - 9, "0x0a", body), log(one, PAY, HEAD - 5, "0x0b", body)];
  let list = await onChain(HEAD, chain, () => scan(keys, { next: 145_800_000, found: [] } as never, () => {}));
  for (let i = 0; i < 3; i++) list = await onChain(HEAD + i, chain, () => scan(keys, list, () => {}));
  assert.equal(list.found.length, 1);
  assert.equal(paidSum(list.found[0])!.eth, 9n);
  assert.equal(paidSum(list.found[0])!.times, 2);
});

test("a log server that lags behind the block number cannot hide a payment for good", async () => {
  const { scan } = await import("./scan");
  const keys = newKeys();
  const late = log(note(keys), PAY, HEAD - 9_000, "0x0c", `${NATIVE}${word(3n)}`);
  let list = await onChain(HEAD, [], () => scan(keys, { next: 145_800_000, found: [] } as never, () => {}));
  assert.equal(list.found.length, 0);
  list = await onChain(HEAD + 500, [late], () => scan(keys, list, () => {}));
  assert.equal(list.found.length, 1);
});

test("a search that breaks off keeps what it has found", async () => {
  const { scan } = await import("./scan");
  const keys = newKeys();
  const early = log(note(keys), PAY, 145_100_000, "0x0d", `${NATIVE}${word(3n)}`);
  const kept: { found: unknown[]; next: number }[] = [];
  await assert.rejects(onChain(HEAD + 2_000_000, [early], () => scan(keys, { next: 145_000_000, found: [] } as never, () => {}, (l) => kept.push(l)), (from) => from >= 146_400_000));
  assert.equal(kept.at(-1)?.found.length, 1);
  assert.ok(kept.at(-1)!.next <= 146_400_000);
});

test("a search that was called off asks for no further window and keeps nothing more", async () => {
  const { scan } = await import("./scan");
  const keys = newKeys();
  const chain = [log(note(keys), PAY, 145_100_000, "0x0e", `${NATIVE}${word(3n)}`)];
  const from = { next: 145_000_000, found: [] } as never;
  for (const [when, kept, windows] of [["during a request", 0, 1], ["while keeping", 1, 1]] as const) {
    const stop = new AbortController();
    let n = 0;
    await onChain(HEAD, chain, async (sent) => {
      const keep = () => (n++, when === "while keeping" && stop.abort());
      await assert.rejects(scan(keys, from, () => {}, keep, stop.signal), { name: "AbortError" }, when);
      assert.equal(sent.length, windows, when);
    }, () => (when === "during a request" && stop.abort(), false));
    assert.equal(n, kept, when);
  }
  const stop = AbortSignal.abort();
  await onChain(HEAD, chain, async (sent) => {
    await assert.rejects(scan(keys, from, () => {}, () => {}, stop), { name: "AbortError" });
    assert.equal(sent.length, 0);
  });
});
