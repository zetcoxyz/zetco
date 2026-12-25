import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";

/*
 * The name of a rate-limit counter must be the same on every instance and after every restart that shares a store. Each load below is
 * a new process that sees only the made-up variables given here; nothing connects anywhere.
 */
const SCRIPT = 'import("./src/lib/ratelimit.ts").then((m) => process.stdout.write((m.hidden ?? m.default.hidden)("203.0.113.7", 1)))';
const load = (vars: Record<string, string>) =>
  execFileSync(process.execPath, ["--import", "tsx", "--conditions=react-server", "-e", SCRIPT], {
    env: { PATH: process.env.PATH, NODE_ENV: "test", ...vars } as NodeJS.ProcessEnv,
    encoding: "utf8",
  });

const URL_A = "redis://dummy-a.invalid:6379";
const URL_B = "redis://dummy-b.invalid:6379";
const REST = "https://dummy.invalid";

const accepted: Record<string, Record<string, string>> = {
  KV_REDIS_URL: { KV_REDIS_URL: URL_A },
  REDIS_URL: { REDIS_URL: URL_A },
  UPSTASH_REDIS_REST_TOKEN: { UPSTASH_REDIS_REST_URL: REST, UPSTASH_REDIS_REST_TOKEN: "dummy-upstash" },
  KV_REST_API_TOKEN: { KV_REST_API_URL: REST, KV_REST_API_TOKEN: "dummy-kv" },
};

for (const [name, vars] of Object.entries(accepted)) {
  test(`${name} gives the same key on two loads`, () => {
    const first = load(vars);
    assert.match(first, /^[0-9a-f]{32}$/);
    assert.equal(load(vars), first);
  });
}

test("the key follows the store actually chosen", () => {
  const all = { ...accepted.KV_REST_API_TOKEN, ...accepted.UPSTASH_REDIS_REST_TOKEN };
  assert.equal(load(all), load(accepted.UPSTASH_REDIS_REST_TOKEN));
  assert.equal(load({ ...all, REDIS_URL: URL_B }), load({ REDIS_URL: URL_B }));
  assert.equal(load({ ...all, REDIS_URL: URL_B, KV_REDIS_URL: URL_A }), load(accepted.KV_REDIS_URL));
  assert.notEqual(load({ REDIS_URL: URL_B }), load({ REDIS_URL: URL_A }));
});

test("without a shared store the key is random per process, also when a token has no URL", () => {
  assert.notEqual(load({}), load({}));
  assert.notEqual(load({ KV_REST_API_TOKEN: "dummy-kv" }), load({ KV_REST_API_TOKEN: "dummy-kv" }));
});
