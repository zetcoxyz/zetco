import assert from "node:assert/strict";
import { test } from "node:test";
import { encodeAbiParameters, encodeErrorResult, encodeFunctionData, encodeFunctionResult, getContractAddress, pad, toHex } from "viem";
import { ANNOUNCER, USDG } from "@/config/chainfacts";
import { FACTORY_ADDRESS, PAY_ADDRESS } from "@/config/contracts";
import { FACTORY_ABI, PAY_ABI, SAFE_ABI } from "./abi";
import { makeLink, readLink, type Bill } from "./stealth/link";
import { ANNOUNCEMENT_TOPIC, SCHEME_TOPIC } from "./stealth/note";
import { hex, metaAddressOf, newKeys } from "./stealth/scheme";
import { SAFE_TRIAL, tryKeys, tryPayment, trySafe } from "./trial";

/*
 * The simulation must repeat what the chain says and nothing better. A stand-in RPC answers here; what the real contracts answer is
 * checked in the browser run.
 */

type Asked = { url: string; method: string; body: string };
type SentCall = { from?: string; to: string; data: `0x${string}`; value: string };
const word = (n: bigint) => pad(toHex(n), { size: 32 });
const yes = (returnData = "0x", logs: unknown[] = []) => ({ status: "0x1", returnData, gasUsed: "0x105a2", logs });
const no = (abi: typeof PAY_ABI, errorName: string, args: unknown[] = []) => ({ status: "0x0", returnData: "0x", gasUsed: "0x1", logs: [], error: { code: 3, message: "execution reverted", data: encodeErrorResult({ abi, errorName, args } as never) } });

async function withRpc<T>(answer: (blocks: { calls: SentCall[] }[]) => unknown, run: (asked: Asked[]) => Promise<T>): Promise<T> {
  const real = globalThis.fetch;
  const asked: Asked[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const { method, params } = JSON.parse(String(init.body)) as { method: string; params: { blockStateCalls: { calls: SentCall[] }[] }[] };
    asked.push({ url, method, body: String(init.body) });
    const result = method === "eth_simulateV1" ? answer(params[0].blockStateCalls) : method === "eth_getBlockByNumber" ? { timestamp: "0x6b2e2cb6" } : word(4n);
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }));
  }) as typeof fetch;
  try {
    return await run(asked);
  } finally {
    globalThis.fetch = real;
  }
}

const keys = newKeys();
const bill = readLink(makeLink("https://zetco.xyz", { meta: metaAddressOf(keys), asset: "ETH", amount: 10n ** 16n, note: "x" }).split("#")[1]) as Bill & { amount: bigint };

/** The note ZetcoPay would have the announcer write for this call. */
const noteFor = (c: SentCall, caller: string = PAY_ADDRESS) => {
  const body = c.data.slice(10);
  const address = `0x${body.slice(24, 64)}`;
  const tag = body.slice(128, 130);
  const key = `0x${body.slice(256, 322)}` as const;
  const metadata = `0x${tag}${"ee".repeat(24)}${BigInt(c.value).toString(16).padStart(64, "0")}` as const;
  return { address: ANNOUNCER, topics: [ANNOUNCEMENT_TOPIC, SCHEME_TOPIC, pad(address as `0x${string}`), pad(caller as `0x${string}`)], data: encodeAbiParameters([{ type: "bytes" }, { type: "bytes" }], [key, metadata]), blockNumber: "0x1", transactionHash: `0x${"11".repeat(32)}` };
};

test("a simulated payment uses the payment page's call, and only the recipient's keys find it", async () => {
  await withRpc(
    ([b]) => [{ calls: [yes(word(0n)), yes("0x", [noteFor(b.calls[1])]), yes(word(BigInt(b.calls[1].value)))] }],
    async (asked) => {
      const p = await tryPayment(bill);
      assert.deepEqual([p.ok, p.before, p.after], [true, 0n, 10n ** 16n]);
      assert.deepEqual(tryKeys(keys, p.note!), { mine: true, amount: 10n ** 16n, opens: true });
      assert.equal(tryKeys(newKeys(), p.note!).mine, false);
      assert.ok(!("tx" in p.note!), "the made-up transaction hash of a simulation never reaches the page");
      assert.ok(asked.length === 1 && asked[0].url.startsWith("https://"), "asked at a public RPC, not at this site");
      for (const secret of [keys.spend, keys.view]) assert.ok(!asked[0].body.includes(hex(secret).slice(2)));
      assert.notEqual((await tryPayment(bill)).address, p.address, "a new address for the next payment");
    },
  );
});

test("a refused payment, a note by somebody else and a half answer are never shown as a success", async () => {
  await withRpc(() => [{ calls: [yes(word(0n)), no(PAY_ABI, "TransferFailed"), yes(word(0n))] }], async () => {
    const p = await tryPayment(bill);
    assert.deepEqual([p.ok, p.after, p.note], [false, 0n, null]);
    assert.match(p.refusal, /refused/);
  });
  await withRpc(([b]) => [{ calls: [yes(word(0n)), yes("0x", [noteFor(b.calls[1], USDG)]), yes(word(1n))] }], async () => assert.equal((await tryPayment(bill)).note, null));
  for (const broken of [null, [], [{ calls: [yes()] }], [{ calls: [yes("0x"), yes(), yes("0x")] }], [{ calls: [{}, {}, {}] }]]) await withRpc(() => broken, () => assert.rejects(tryPayment(bill)));
});

test("the Safe is asked one second too early and once in time, and the page repeats both answers", async () => {
  const next = getContractAddress({ from: FACTORY_ADDRESS as `0x${string}`, nonce: 5n }); // four Safes exist
  const made = (safe: string) => yes(encodeFunctionResult({ abi: FACTORY_ABI, functionName: "createSafe", result: safe } as never));
  const answer = (first: unknown, early: unknown) => () => [{ calls: [first, yes(), yes(), yes(), yes()] }, { calls: [early] }, { calls: [yes(), yes(word(SAFE_TRIAL.ask)), yes(word(SAFE_TRIAL.deposit - SAFE_TRIAL.ask))] }];
  await withRpc(answer(made(next), no(SAFE_ABI, "TooEarly", [1n])), async (asked) => {
    const s = await trySafe();
    assert.deepEqual(s, { early: { ok: false, refusal: "The 24 hours are not over yet." }, late: { ok: true, refusal: "" }, received: SAFE_TRIAL.ask, left: SAFE_TRIAL.deposit - SAFE_TRIAL.ask });
    const sent = JSON.parse(asked.find((a) => a.method === "eth_simulateV1")!.body).params[0].blockStateCalls as { blockOverrides: { time: string }; calls: SentCall[] }[];
    const [t0, t1, t2] = sent.map((b) => Number(b.blockOverrides.time));
    assert.deepEqual([t1 - t0, t2 - t0], [86_399, 86_400]);
    assert.equal(sent[1].calls[0].data, encodeFunctionData({ abi: SAFE_ABI, functionName: "completeWithdrawal", args: [`0x${"0".repeat(40)}`] } as never));
    for (const a of asked.filter((x) => x.method === "eth_simulateV1")) assert.ok(a.url.startsWith("https://"));
  });
  // A contract that paid too early would be shown as such.
  await withRpc(answer(made(next), yes()), async () => assert.equal((await trySafe()).early.ok, true));
  await withRpc(answer(made(USDG), yes()), () => assert.rejects(trySafe(), /same moment/));
  await withRpc(answer(no(FACTORY_ABI, "NotAContract"), yes()), () => assert.rejects(trySafe(), /could not be made/));
});
