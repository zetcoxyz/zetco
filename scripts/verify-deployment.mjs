#!/usr/bin/env node
// Checks both ZETCO deployments against this repository, using only the chain:
//   node scripts/verify-deployment.mjs --pay 0x… --pay-tx 0x… --factory 0x… --factory-tx 0x…      (one pair is enough)
// For each contract: chain id 4663; the creation transaction carries exactly this repository's creation code and the expected
// arguments and created exactly that address; the getters answer the same; the runtime code equals what this input produces.
// RPC: VERIFY_RPC_URL if set, otherwise the official Robinhood Chain RPC resolved over DNS-over-HTTPS. Exit 0 only if all pass.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { encodeAbiParameters, toFunctionSelector } from "viem";
import { rpc as rhRpc } from "./rhrpc.mjs";

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, v, i, all) => (v.startsWith("--") ? [...acc, [v.slice(2), all[i + 1]]] : acc), []));
const URL_ = process.env.VERIFY_RPC_URL;
const rpc = URL_
  ? async (method, params = []) => {
      const r = await fetch(URL_, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((x) => x.json());
      if (r.error) throw new Error("RPC refused the request");
      return r.result;
    }
  : rhRpc;
const art = JSON.parse(readFileSync(new URL("../src/lib/contracts/bytecode.json", import.meta.url)));
const USDG = "0x5fc5360d0400a0fd4f2af552add042d716f1d168";
const ANNOUNCER = "0x55649e01b5df198d18d95b5cc5051630cfd45564";
const A = { type: "address" };
const jobs = [
  { name: "ZetcoPay", at: args.pay, tx: args["pay-tx"], args: encodeAbiParameters([A, A], [ANNOUNCER, USDG]), getters: { announcer: ANNOUNCER, usdg: USDG } },
  { name: "ZetcoSafeFactory", at: args.factory, tx: args["factory-tx"], args: encodeAbiParameters([A], [USDG]), getters: { usdg: USDG } },
].filter((j) => j.at && j.tx);
if (!jobs.length || jobs.some((j) => !/^0x[0-9a-f]{40}$/i.test(j.at) || !/^0x[0-9a-f]{64}$/i.test(j.tx))) {
  console.error("usage: node scripts/verify-deployment.mjs --pay 0x… --pay-tx 0x… --factory 0x… --factory-tx 0x…");
  process.exit(2);
}
let fails = 0;
const check = (name, cond, detail = "") => {
  if (!cond) fails++;
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${detail ? `  (${detail})` : ""}`);
};
check("chain id is 4663", Number(BigInt(await rpc("eth_chainId", []))) === 4663);
for (const j of jobs) {
  const code = art[j.name].code.toLowerCase();
  const sha = createHash("sha256").update(Buffer.from(code.slice(2), "hex")).digest("hex");
  check(`${j.name}: creation code matches its published sha256`, sha === art[j.name].sha256, sha);
  const [tx, rc] = [await rpc("eth_getTransactionByHash", [j.tx]), await rpc("eth_getTransactionReceipt", [j.tx])];
  check(`${j.name}: creation transaction succeeded`, Boolean(tx && rc && rc.status === "0x1"));
  check(`${j.name}: it created exactly this address`, rc?.contractAddress?.toLowerCase() === j.at.toLowerCase(), rc?.contractAddress ?? "none");
  check(`${j.name}: its input is this repository's code with the expected arguments`, (tx?.input ?? "").toLowerCase() === code + j.args.slice(2));
  for (const [g, want] of Object.entries(j.getters)) {
    const got = await rpc("eth_call", [{ to: j.at, data: toFunctionSelector(`${g}()`) }, "latest"]);
    check(`${j.name}: ${g}() answers ${want}`, `0x${got.slice(-40)}`.toLowerCase() === want);
  }
  const live = (await rpc("eth_getCode", [j.at, "latest"])).toLowerCase();
  const expected = (await rpc("eth_call", [{ data: code + j.args.slice(2) }, "latest"])).toLowerCase();
  check(`${j.name}: runtime code equals what this repository produces`, live.length > 2 && live === expected);
}
console.log(fails ? `${fails} check(s) failed` : "all checks passed");
process.exit(fails ? 1 : 0);
