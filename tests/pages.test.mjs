// Checks the generated size-guide pages against the app's own data.
// Run: node tests/pages.test.mjs   (builds into a temp folder; does not touch dist/)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { build, cell, COLS, esc } from "../scripts/build-pages.mjs";
import { loadBrandData, buildPages, status } from "../scripts/brand-data.mjs";

const out = fs.mkdtempSync(path.join(os.tmpdir(), "wtf-pages-"));
const r = build(out);
const data = loadBrandData();
const pages = buildPages(data);
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; };
const read = (rel) => fs.readFileSync(path.join(out, rel), "utf8");

ok(r.pages === pages.length && pages.length > 400, `one page per brand and gender (${pages.length})`);
ok(new Set(pages.map((p) => p.slug)).size === pages.length, "slugs are unique");
ok(pages.every((p) => /^[a-z0-9-]+$/.test(p.slug)), "slugs are URL-safe");
const entries = pages.reduce((n, p) => n + p.entries.length, 0);
ok(entries === data.WOMEN_BRANDS.length + data.MEN_BRANDS.length + data.KIDS_BRANDS.length, "every brand entry appears on exactly one page");

// Indexing rule: indexable if and only if every chart on the page is verified.
for (const p of pages) assert.equal(p.indexable, p.entries.every((e) => status(e) === "verified"), p.slug);
pass++;

const sitemap = read("sitemap.xml");
const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
ok(locs.length === r.sitemap && new Set(locs).size === locs.length, "sitemap has no duplicates");
for (const p of pages) {
  const inMap = locs.includes(`https://willthisfit.me/size-guide/${p.slug}/`);
  assert.equal(inMap, p.indexable, `sitemap membership for ${p.slug}`);
}
pass++;
ok(/Sitemap: https:\/\/willthisfit\.me\/sitemap\.xml/.test(read("robots.txt")) && /Disallow: \/stats/.test(read("robots.txt")), "robots.txt points to sitemap and hides /stats");

// Every page: right robots tag, no leaked undefined/NaN, and every figure matches the data.
let figures = 0;
for (const p of pages) {
  const html = read(`size-guide/${p.slug}/index.html`);
  assert.equal(html.includes('name="robots" content="noindex'), !p.indexable, `robots tag ${p.slug}`);
  assert.ok(!/undefined|NaN|\[object Object\]/.test(html), `no undefined/NaN in ${p.slug}`);
  assert.ok(html.includes(`<link rel="canonical" href="https://willthisfit.me/size-guide/${p.slug}/">`), `canonical ${p.slug}`);
  for (const e of p.entries) {
    for (const s of e.sizes) {
      for (const [k, , m] of COLS) {
        const v = cell(s, k);
        if (v === "" || k === "label") continue;
        const needle = m ? `data-cm="${esc(v)}">${esc(v)}</td>` : `<td>${esc(v)}</td>`;
        assert.ok(html.includes(needle), `${p.slug}: ${s.label} ${k}=${v} shown`);
        figures++;
      }
    }
    if (e.auditFlag) assert.ok(html.includes(esc(e.auditFlag)), `${p.slug}: audit flag shown`);
    for (const src of e.sources || []) assert.ok(html.includes(`href="${esc(src.url)}"`), `${p.slug}: source linked`);
  }
}
pass++;
ok(figures > 5000, `all ${figures} figures on the pages match the data`);

// Ranges are shown as published, not collapsed to a midpoint.
const hm = pages.find((p) => p.slug === "handm-women" || p.slug === "h-and-m-women");
ok(hm && read(`size-guide/${hm.slug}/index.html`).includes('data-cm="82–90">82–90</td>'), "H&M S bust range 82–90 shown as published");

// Flagged brand shows the warning and is not indexable.
const zara = pages.find((p) => p.slug === "zara-women");
ok(zara && !zara.indexable && read("size-guide/zara-women/index.html").includes("Couldn’t be confirmed"), "Zara women flagged and noindex");

// Vintage page: M&S label counts and the 1990s note.
const v = read("size-guide/vintage/marks-and-spencer-women/index.html");
ok(v.includes("1950s") && v.includes("1990s") && v.includes("bust: 26") && v.includes("left blank until the evidence settles"), "vintage page carries decades, label counts and caveat");

// Index lists every page.
const idx = read("size-guide/index.html");
ok(pages.every((p) => idx.includes(`href="/size-guide/${p.slug}/"`)), "A–Z index links every page");

// Client script parses.
new Function(read("size-guide/guide.js"));
pass++;

fs.rmSync(out, { recursive: true, force: true });
console.log(`pages tests: ${pass} passed`);
