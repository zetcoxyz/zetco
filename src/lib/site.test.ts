import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import nextConfig from "../../next.config";
import { DEPLOYED, notTried } from "@/config/contracts";

test("browsers are told to come back over https, and pictures come from this site only", async () => {
  const [{ headers }] = await nextConfig.headers!();
  const get = (k: string) => headers.find((h) => h.key === k)?.value ?? "";
  assert.equal(get("Strict-Transport-Security"), "max-age=31536000");
  assert.match(get("Content-Security-Policy"), /img-src 'self' data:;/);
});

test("the README names the deployed contracts, so its check can be run as it stands", () => {
  const readme = readFileSync("README.md", "utf8");
  for (const v of Object.values(DEPLOYED)) assert.ok(readme.includes(v), v);
  assert.doesNotMatch(readme, /0x\.\.\. --/);
});

test("team transactions take the payment, the Safe and the real wallet off the list of what nobody ran", () => {
  assert.match(notTried(0), /payment or a Safe on the public network, a real wallet extension/);
  assert.equal(notTried(1), "the browser inside a wallet app");
});
