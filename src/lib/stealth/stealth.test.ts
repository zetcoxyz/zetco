import assert from "node:assert/strict";
import { test } from "node:test";
import { encodeAbiParameters, getAddress, pad } from "viem";
import { privateKeyToAddress } from "viem/accounts";
import { USDG } from "@/config/chainfacts";
import { WrongPassword, lockKeys, openList, parseKeyFile, sealList, unlockKeys } from "./keyfile";
import { cleanNote, makeLink, parseAccount, parseAmount, pastedLink, readLink } from "./link";
import { ANNOUNCEMENT_TOPIC, SCHEME_TOPIC, amounts, readLog } from "./note";
import { isMine, metaAddressOf, metaUri, newKeys, oneTimeAddress, oneTimeKey, parseMeta, unhex, type Hex } from "./scheme";
import vectors from "./sdk-vectors.json" with { type: "json" };

const same = (a: string, b: string) => assert.equal(a.toLowerCase(), b.toLowerCase());

test("the notebook published with ERC-5564 (assets/erc-5564/minimal_poc.ipynb)", () => {
  const keys = { view: unhex("00".repeat(31) + "02"), spend: unhex("00".repeat(31) + "03") };
  const s = unhex("d952fe0740d9d14011fc8ead3ab7de3c739d3aa93ce9254c10b0134d80d26a30");
  const one = oneTimeAddress(parseMeta(metaAddressOf(keys))!, s, "xy");
  assert.equal(one.address, "0xfEd69Df0a27F1daE0D7430EAd82aaEdfAD6332bb");
  assert.equal(one.viewTag, 86);
  assert.equal(BigInt(`0x${one.ephemeralPublicKey.slice(4)}`), 22246744184454969143801186698733154500632648736073949898323976612504587645286n);
  assert.equal(isMine(one, keys.view, unhex(metaAddressOf(keys).slice(0, 68))), "xy");
  const key = oneTimeKey(keys, one.ephemeralPublicKey, "xy");
  assert.equal(BigInt(key), 39153944482575822531387237249775711740128993925789544779866399859639729033274n);
  assert.equal(privateKeyToAddress(key), one.address);
});

test("40 fixed values made with the ScopeLift SDK", () => {
  assert.equal(vectors.length, 40);
  for (const v of vectors) {
    const keys = { spend: unhex(v.spend), view: unhex(v.view) };
    same(metaAddressOf(keys), v.metaAddress);
    const one = oneTimeAddress(parseMeta(v.metaAddress)!, unhex(v.ephemeral));
    same(one.address, v.stealthAddress);
    same(one.ephemeralPublicKey, v.ephemeralPublicKey);
    assert.equal(one.viewTag, Number(v.viewTag));
    assert.equal(isMine(one, keys.view, unhex(v.metaAddress.slice(0, 68))), "compressed");
    same(oneTimeKey(keys, one.ephemeralPublicKey, "compressed"), v.stealthPrivateKey);
  }
});

test("random round trips: found, spendable, never the same address twice, nobody else's", () => {
  const [me, other] = [newKeys(), newKeys()];
  const to = parseMeta(metaUri(metaAddressOf(me)))!;
  const seen = new Set<string>();
  for (let i = 0; i < 30; i++) {
    const one = oneTimeAddress(to);
    seen.add(one.address);
    const form = isMine(one, me.view, to.spendPublic);
    assert.equal(form, "compressed");
    assert.equal(privateKeyToAddress(oneTimeKey(me, one.ephemeralPublicKey, form!)), one.address);
    assert.equal(isMine(one, other.view, unhex(metaAddressOf(other).slice(0, 68))), null);
    assert.equal(isMine({ ...one, viewTag: (one.viewTag + 1) % 256 }, me.view, to.spendPublic), null);
    assert.equal(isMine({ ...one, address: getAddress(pad("0x01", { size: 20 })) }, me.view, to.spendPublic), null);
  }
  assert.equal(seen.size, 30);
  for (const bad of ["0x", "0x02", `0x02${"ff".repeat(32)}`, `0x04${"11".repeat(32)}`, "junk"]) assert.equal(isMine({ ephemeralPublicKey: bad, viewTag: 0, address: "0x" }, me.view, to.spendPublic), null);
});

test("payment addresses: only two real points on this chain pass", () => {
  const meta = metaAddressOf(newKeys());
  assert.ok(parseMeta(meta));
  assert.ok(parseMeta(` ${metaUri(meta)} `));
  for (const bad of ["", meta.slice(0, -2), `${meta}00`, `st:eth:${meta}`, `st:robinhoodchain:${meta}x`, `0x02${"ff".repeat(32)}${meta.slice(68)}`, `${meta.slice(0, 68)}03${"00".repeat(32)}`, `0x04${meta.slice(4)}`]) assert.equal(parseMeta(bad), null, bad);
});

test("announcement logs and amounts", () => {
  const one = oneTimeAddress(parseMeta(metaAddressOf(newKeys()))!);
  const num = (n: bigint) => n.toString(16).padStart(64, "0");
  const metadata = `0x7fa9059cbb${USDG.slice(2)}${num(25_000_000n)}eeeeeeeeEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE${num(10n ** 13n)}` as Hex;
  const log = {
    topics: [ANNOUNCEMENT_TOPIC, SCHEME_TOPIC, pad(one.address), pad("0x00000000000000000000000000000000000000aa", { size: 32 })],
    data: encodeAbiParameters([{ type: "bytes" }, { type: "bytes" }], [one.ephemeralPublicKey, metadata]),
    blockNumber: "0x10",
    transactionHash: "0xabc",
  };
  const a = readLog(log)!;
  same(a.address, one.address);
  assert.deepEqual([a.viewTag, a.block], [0x7f, 16]);
  assert.deepEqual(amounts(a.metadata, USDG), { eth: 10n ** 13n, usdg: 25_000_000n });
  assert.deepEqual(amounts("0x7f", USDG), { eth: 0n, usdg: 0n });
  assert.deepEqual(amounts(metadata.replace(/a9059cbb/, "a9059cbc") as Hex, USDG).usdg, 0n);
  assert.equal(readLog({ ...log, data: "0x12" }), null);
  assert.equal(readLog({ ...log, topics: log.topics.slice(0, 3) }), null);
});

test("the key file opens with its password only, and only unchanged", async () => {
  const keys = newKeys();
  await assert.rejects(lockKeys(keys, "short", 1));
  const file = await lockKeys(keys, "correct horse battery", 145_000_000);
  const text = JSON.stringify(file);
  for (const secret of [keys.spend, keys.view]) assert.equal(text.includes(Buffer.from(secret).toString("hex")), false);
  assert.deepEqual(await unlockKeys(parseKeyFile(text)!, "correct horse battery"), keys);
  await assert.rejects(unlockKeys(file, "correct horse batterz"), WrongPassword);
  await assert.rejects(unlockKeys({ ...file, fromBlock: 1 }, "correct horse battery"), WrongPassword);
  await assert.rejects(unlockKeys({ ...file, metaAddress: metaAddressOf(newKeys()) }, "correct horse battery"), WrongPassword);
  for (const bad of ["", "{}", "[]", text.replace("65536", "1073741824"), text.replace("zetco-keys", "other"), "x".repeat(5_000)]) assert.equal(parseKeyFile(bad), null);
});

test("the list of found payments needs the viewing key", async () => {
  const [a, b] = [newKeys(), newKeys()];
  const sealed = await sealList(a.view, { cursor: 5, found: ["x"] });
  assert.deepEqual(await openList(a.view, sealed), { cursor: 5, found: ["x"] });
  assert.equal(await openList(b.view, sealed), null);
  assert.equal(await openList(a.view, "junk"), null);
});

test("payment links: everything behind the #, and nothing half-read", () => {
  const meta = metaAddressOf(newKeys());
  const link = makeLink("https://zetco.xyz", { meta, asset: "USDG", amount: 25_500_000n, note: "Invoice 7 & more #1" });
  const url = new URL(link);
  assert.deepEqual([url.pathname, url.search], ["/pay", ""]);
  const ok = { checked: true, addressChecked: true };
  assert.equal(pastedLink(` ${link} `), url.hash.slice(1));
  assert.equal(pastedLink(metaUri(meta)), null);
  assert.deepEqual(readLink(url.hash), { meta, asset: "USDG", amount: 25_500_000n, note: "Invoice 7 & more #1", ...ok });
  assert.deepEqual(readLink(new URL(makeLink("https://zetco.xyz", { meta, asset: "ETH", amount: null, note: "" })).hash), { meta, asset: "ETH", amount: null, note: "", ...ok });
  assert.equal(readLink(""), null);
  const base = `to=${metaUri(meta)}&asset=ETH`;
  for (const bad of ["to=x&asset=ETH", `${base}&amount=-1`, `${base}&amount=1e3`, `${base}&amount=0`, `${base}&amount=`, `${base}&amount=1&amount=2`, `${base}&extra=1`, `${base.replace("ETH", "BTC")}`, `${base}&to=${meta}`, `${base}&note=${"a".repeat(1_000)}`]) assert.ok("error" in (readLink(`#${bad}`) as object), bad);
  assert.equal(cleanNote("pay \u202Egnp.exe\u0000\n now"), "pay gnp.exe now");
});

test("amounts and accounts typed by people", () => {
  assert.equal(parseAmount("0.000001", "USDG"), 1n);
  for (const bad of ["0.0000001", "", ".5", "1,5", "0", "1e2", "+1", " ", "99999999999"]) assert.equal(parseAmount(bad, "USDG"), null, bad);
  assert.equal(parseAmount("1.5", "ETH"), 15n * 10n ** 17n);
  const a = getAddress("0x5fc5360d0400a0fd4f2af552add042d716f1d168");
  assert.equal(parseAccount(a.toLowerCase()), a);
  assert.equal(parseAccount(a), a);
  assert.equal(parseAccount(a.replace("D0400a0F", "d0400a0F")), null, "a wrong checksum is a typing mistake");
  assert.equal(parseAccount(`${a}0`), null);
});

test("one wrong character in an address or link made here is always noticed", () => {
  const digits = "0123456789abcdefABCDEF";
  let tried = 0;
  for (let k = 0; k < 20; k++) {
    const meta = metaAddressOf(newKeys());
    const text = metaUri(meta);
    const link = makeLink("https://zetco.xyz", { meta, asset: "USDG", amount: 25_500_000n, note: "Invoice 7" });
    assert.equal(parseMeta(text)?.checked, true);
    assert.equal((readLink(new URL(link).hash) as { checked: boolean }).checked, true);
    for (let i = text.length - 132; i < text.length; i++) {
      const c = digits[(i * 7 + k) % digits.length];
      if (c === text[i]) continue;
      tried++;
      assert.equal(parseMeta(text.slice(0, i) + c + text.slice(i + 1)), null, `position ${i}`);
    }
    for (const [a, b] of [["amount=25.5", "amount=26.5"], ["amount=25.5", "amount=255"], ["asset=USDG&amount=25.5", "asset=ETH&amount=25.5"], ["Invoice%207", "Invoice%208"], ["check=", "check=0"]]) assert.ok("error" in (readLink(new URL(link.replace(a, b)).hash) as object), b);
  }
  assert.ok(tried > 2_000);
});

test("standard ERC-5564 addresses without a check still work, but are marked", () => {
  const meta = metaAddressOf(newKeys());
  for (const t of [meta, `st:robinhoodchain:${meta}`, `0x${meta.slice(2).toUpperCase()}`]) assert.deepEqual([parseMeta(t)?.checked, parseMeta(t)?.meta], [false, meta]);
  assert.equal((readLink(`#to=st:robinhoodchain:${meta}&asset=ETH&amount=1`) as { checked: boolean }).checked, false);
  // The address can be checked, the amount cannot.
  const half = readLink(`#to=${metaUri(meta)}&asset=ETH&amount=1`) as { checked: boolean; addressChecked: boolean };
  assert.deepEqual([half.checked, half.addressChecked], [false, true]);
});

test("easy passwords are refused", async () => {
  const { weakPassword } = await import("./keyfile");
  for (const bad of ["short", "aaaaaaaaaaaa", "abababababab", "abc123abc123", "123456789012", "abcdefghijklmn", "passwordpassword"]) assert.ok(weakPassword(bad), bad);
  for (const good of ["correct horse battery staple", "k7#mVq29xLpw"]) assert.equal(weakPassword(good), null, good);
  await assert.rejects(lockKeys(newKeys(), "aaaaaaaaaaaa", 1));
});
