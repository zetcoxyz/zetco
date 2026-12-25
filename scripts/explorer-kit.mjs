#!/usr/bin/env node
// Writes the Blockscout verification kit for ZetcoPay and ZetcoSafeFactory (standard JSON input, constructor arguments, VERIFY.txt).
//   node scripts/explorer-kit.mjs [--pay 0x… --factory 0x…] [--out <dir>] [--solc <path>]
// With --solc it also compiles each JSON and checks that the creation code equals src/lib/contracts/bytecode.json.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { encodeAbiParameters } from "viem";

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, v, i, all) => (v.startsWith("--") ? [...acc, [v.slice(2), all[i + 1]]] : acc), []));
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
// Default: the project's working folder next to this repository.
const out = args.out ? `${args.out.replace(/\/$/, "")}/` : here("../../referensi/explorer/");
mkdirSync(out, { recursive: true });
const art = JSON.parse(readFileSync(here("../src/lib/contracts/bytecode.json"), "utf8"));
const source = (n) => ({ [`src/${n}.sol`]: { content: readFileSync(here(`../contracts/src/${n}.sol`), "utf8") } });
const USDG = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168";
const A = { type: "address" };
const jobs = [
  { name: "ZetcoPay", at: args.pay, sources: source("ZetcoPay"), ctor: encodeAbiParameters([A, A], ["0x55649E01B5Df198D18D95b5cc5051630cfD45564", USDG]) },
  { name: "ZetcoSafeFactory", at: args.factory, sources: { ...source("ZetcoSafeFactory"), ...source("ZetcoSafe") }, ctor: encodeAbiParameters([A], [USDG]) },
];
const text = ["ZETCO verification kit (Robinhood Chain 4663) for Blockscout", "Compiler: v0.8.30+commit.73712a01", "Optimizer: enabled, 800 runs; EVM version cancun; metadata bytecodeHash none, no CBOR", ""];
for (const j of jobs) {
  const input = { language: "Solidity", sources: j.sources, settings: { optimizer: { enabled: true, runs: 800 }, evmVersion: "cancun", metadata: { bytecodeHash: "none", appendCBOR: false }, outputSelection: { "*": { "*": ["abi", "evm.bytecode.object", "evm.deployedBytecode.object"] } } } };
  writeFileSync(`${out}${j.name}.json`, JSON.stringify(input, null, 1));
  writeFileSync(`${out}${j.name}.args.txt`, j.ctor.slice(2));
  if (args.solc) {
    const res = JSON.parse(execFileSync(args.solc, ["--standard-json"], { input: JSON.stringify(input), maxBuffer: 64 << 20 }).toString());
    const same = `0x${res.contracts[`src/${j.name}.sol`][j.name].evm.bytecode.object}` === art[j.name].code;
    console.log(`${same ? "PASS" : "FAIL"} ${j.name}: standard JSON compiles to the repository's creation code`);
    if (!same) process.exitCode = 1;
  }
  text.push(j.name, `  Address:              ${j.at ?? "(fill in after deploy)"}`, `  Contract (file:name): src/${j.name}.sol:${j.name}`, `  Standard JSON input:  ${j.name}.json`, "  License:              MIT", `  Constructor args:     ${j.name}.args.txt (${(j.ctor.length - 2) / 2} bytes, ABI-encoded, no 0x)`, "");
}
writeFileSync(`${out}VERIFY.txt`, text.join("\n"));
console.log(`kit written to ${out}`);
