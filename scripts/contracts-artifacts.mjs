#!/usr/bin/env node
// Copies ABIs and creation bytecode from the forge build (contracts/out) into src/lib/contracts/ for the site, the local deploy
// page, the anvil deploy script and verify-deployment, and prints the sha256 of each creation code.
//   node scripts/contracts-artifacts.mjs            write
//   node scripts/contracts-artifacts.mjs --check    write nothing; exit 1 if the committed files differ from the build
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "src", "lib", "contracts");
const out = (name) => JSON.parse(readFileSync(join(root, "contracts", "out", `${name}.sol`, `${name}.json`), "utf8"));
const [pay, safe, factory] = ["ZetcoPay", "ZetcoSafe", "ZetcoSafeFactory"].map(out);
const sha = (code) => createHash("sha256").update(Buffer.from(code.slice(2), "hex")).digest("hex");
const entry = (j) => ({ code: j.bytecode.object, sha256: sha(j.bytecode.object) });
const bytecode = { ZetcoPay: entry(pay), ZetcoSafeFactory: entry(factory) };
const files = {
  "pay-abi.json": JSON.stringify(pay.abi) + "\n",
  "safe-abi.json": JSON.stringify(safe.abi) + "\n",
  "factory-abi.json": JSON.stringify(factory.abi) + "\n",
  "bytecode.json": JSON.stringify(bytecode) + "\n",
  "hashes.json": JSON.stringify({ ZetcoPay: bytecode.ZetcoPay.sha256, ZetcoSafeFactory: bytecode.ZetcoSafeFactory.sha256 }) + "\n",
};
if (process.argv.includes("--check")) {
  const stale = Object.entries(files).filter(([f, body]) => {
    try {
      return readFileSync(join(dir, f), "utf8") !== body;
    } catch {
      return true;
    }
  });
  for (const [f] of stale) console.log(`FAIL src/lib/contracts/${f} differs from contracts/out (run npm run contracts:artifacts)`);
  if (stale.length) process.exit(1);
  console.log("PASS src/lib/contracts matches the forge build");
} else {
  mkdirSync(dir, { recursive: true });
  for (const [f, body] of Object.entries(files)) writeFileSync(join(dir, f), body);
}
for (const [n, b] of Object.entries(bytecode)) console.log(`${n} creation code ${b.code.length / 2 - 1} bytes, sha256 ${b.sha256}`);
