import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { APP_NAV, DOCS_NAV, FOOTER, HOME_NAV, NAVS, ROUTES, navKind } from "@/config/nav";
import { WALLET_CATALOG } from "@/config/wallets";
import { stages } from "@/lib/copy";

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${dir}/${e.name}`) : /\.(tsx?|css)$/.test(e.name) && !e.name.endsWith(".test.ts") ? [`${dir}/${e.name}`] : []));

test("words this project never uses do not appear in the source", () => {
  const banned = /meme ?coin|planned use|community token|guaranteed|unbreakable|quantum-proof|anonym|untraceable|telegram|\baudit|\bA\.?I\b|practice run/i;
  for (const f of files("src")) {
    const hit = readFileSync(f, "utf8").split("\n").findIndex((l) => (f.includes("/contracts/") ? false : banned.test(l.replace(/\bai\b/g, ""))));
    assert.equal(hit, -1, `${f}:${hit + 1}`);
  }
});

test("claims that turned out too strong stay gone, and the ways to lose money stay named", () => {
  const [home, copy, safe, evidence, llms] = ["src/app/page.tsx", "src/lib/copy.ts", "src/components/app/SafeApp.tsx", "src/app/evidence/page.tsx", "src/app/llms.txt/route.ts"].map((f) => readFileSync(f, "utf8"));
  assert.doesNotMatch(home, /Only your key can read/);
  assert.match(copy, /A Safe pays out ETH and USDG only\. Any other token that reaches it stays there for good/);
  assert.match(safe, /Any other coin or token that reaches this Safe stays there for good/);
  for (const page of [evidence, llms]) assert.match(page, /\/api\/proof/);
});

test("a wallet link that passes through a server never carries the request behind the #", () => {
  for (const w of WALLET_CATALOG) if (w.onDevice) assert.doesNotMatch(w.deepLink!("https://zetco.xyz/pay#x"), /^https?:/, w.id);
  assert.match(readFileSync("src/components/wallet/WalletButton.tsx", "utf8"), /w\.deepLink\(w\.onDevice && full \? full : here\)/);
});

test("the page names what stays public before anyone uses it", () => {
  const home = readFileSync("src/app/page.tsx", "utf8");
  assert.match(home, /Amounts, times and the paying wallet stay on the public record/);
  assert.match(readFileSync("src/lib/copy.ts", "utf8"), /Moving money from a one-time address to your main wallet links the two in public/);
});

test("every entry of the three menus leads to a page or section that exists", () => {
  const source = { "/": readFileSync("src/app/page.tsx", "utf8"), "/docs": readFileSync("src/app/docs/page.tsx", "utf8") } as Record<string, string>;
  for (const { href } of [...Object.values(NAVS).flat(), ...FOOTER]) {
    const [page, id] = href.split("#");
    assert.ok((ROUTES as readonly string[]).includes(page), href);
    if (id) assert.match(source[page], new RegExp(`id="${id}"`), href);
  }
  assert.deepEqual([HOME_NAV.length, DOCS_NAV.length], [6, 11]);
  assert.deepEqual(["/", "/docs", "/safe", "/limits"].map(navKind), ["home", "docs", "app", "app"]);
});

test("receive, pay and Safe are one click away from every page", () => {
  const footer = FOOTER.map((f) => f.href);
  for (const app of ["/receive", "/pay", "/safe"]) {
    assert.ok(NAVS.app.some((n) => n.href === app) && footer.includes(app), app);
    assert.match(readFileSync("src/app/page.tsx", "utf8"), new RegExp(`href="${app}"`), app);
  }
});

test("links are never called encrypted, and planned work stays marked", () => {
  assert.match(readFileSync("src/app/page.tsx", "utf8"), /The link is not encrypted/);
  assert.deepEqual(stages(false).map((s) => s.tone), ["done", "done", "done", "now", "later", "later", "later", "later"]);
});

test("menus and page names are our own words, and one page keeps one name", () => {
  const theirs = ["purpose", "architecture", "mining", "the safe", "roadmap", "docs", "documentation", "overview", "wallet", "staking", "supply", "treasury", "node", "integration", "pools", "rpc", "source", "explorer", "whitepaper", "site privacy"];
  const all = [...HOME_NAV, ...DOCS_NAV, ...APP_NAV, ...FOOTER];
  assert.deepEqual(all.filter((l) => theirs.includes(l.label.toLowerCase())), []);
  const names = new Map<string, string>();
  for (const { href, label } of [...HOME_NAV, ...APP_NAV, ...FOOTER]) { assert.equal(names.get(href) ?? label, label, href); names.set(href, label); }
});
