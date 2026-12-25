#!/usr/bin/env node
// Makes the icon set and the share image from the two brand files in public/brand, and writes OG_V in src/lib/seo.ts.
//   node scripts/make-assets.mjs
import sharp from "sharp";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const p = (x) => fileURLToPath(new URL(`../${x}`, import.meta.url));
const INK = "#17191d";
const GROUND = "#f5f5f7"; // the ground of the brand's avatar; the dark mark would vanish on a dark browser tab without it
const [MARK, LETTERS] = [p("public/brand/zetco-mark.webp"), p("public/brand/zetco-letters.webp")];

/** The mark on its ground, `part` of the side wide. */
async function icon(side, part) {
  const inner = Math.round((side * part) / 2) * 2;
  const input = await sharp(MARK).resize(inner, inner).png().toBuffer();
  return sharp({ create: { width: side, height: side, channels: 3, background: GROUND } }).composite([{ input }]).png().toBuffer();
}
const [TAB, AVATAR] = [0.9, 0.62]; // browser tabs are small, so the mark fills them; elsewhere it stands as in the avatar
writeFileSync(p("src/app/icon.png"), await icon(192, TAB));
writeFileSync(p("src/app/apple-icon.png"), await icon(180, AVATAR));
writeFileSync(p("public/icon-512.png"), await icon(512, AVATAR));
const sizes = [16, 32, 48];
const pngs = await Promise.all(sizes.map(async (s) => sharp(await icon(s, TAB)).ensureAlpha().png().toBuffer()));
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
sizes.forEach((s, i) => {
  const o = 6 + 16 * i;
  head.writeUInt8(s, o);
  head.writeUInt8(s, o + 1);
  head.writeUInt16LE(1, o + 4);
  head.writeUInt16LE(32, o + 6);
  head.writeUInt32LE(pngs[i].length, o + 8);
  head.writeUInt32LE(offset, o + 12);
  offset += pngs[i].length;
});
writeFileSync(p("src/app/favicon.ico"), Buffer.concat([head, ...pngs]));

const words = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="${GROUND}"/>
<g font-family="Iowan Old Style, Palatino, Georgia, serif" fill="${INK}" font-size="68" letter-spacing="-2.5"><text x="520" y="302">Get paid without</text><text x="520" y="379" font-style="italic">exposing your wallet.</text></g>
<text x="522" y="447" font-family="Menlo, Courier, monospace" fill="#5e6067" font-size="20">Amounts, times and the sender stay public.</text></svg>`;
await sharp(Buffer.from(words))
  .composite([
    { input: await sharp(MARK).resize(340, 340).png().toBuffer(), left: 90, top: 145 },
    { input: await sharp(LETTERS).resize({ height: 36 }).png().toBuffer(), left: 522, top: 175 },
  ])
  .jpeg({ quality: 92, chromaSubsampling: "4:4:4" })
  .toFile(p("src/app/opengraph-image.jpg"));
const v = createHash("sha256").update(readFileSync(p("src/app/opengraph-image.jpg"))).digest("hex").slice(0, 8);
writeFileSync(p("src/lib/seo.ts"), readFileSync(p("src/lib/seo.ts"), "utf8").replace(/OG_V = "[0-9a-f]+"/, `OG_V = "${v}"`));
console.log(`OG_V = "${v}" written to src/lib/seo.ts`);
