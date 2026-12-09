// Loads the brand data straight out of src/WillThisFit.jsx, so the static pages can never
// drift from what the app shows. The data blocks are plain literals; they are evaluated in
// an empty sandbox (no require, no process, no globals).
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function slice(src, start, end) {
  const a = src.indexOf(start), b = src.indexOf(end, a);
  if (a < 0 || b < 0) throw new Error(`brand-data: cannot find "${start}" … "${end}" in WillThisFit.jsx`);
  return src.slice(a, b);
}

export function loadBrandData(file = path.join(ROOT, "src/WillThisFit.jsx")) {
  const src = fs.readFileSync(file, "utf8");
  const version = (src.match(/export const APP_VERSION = "([^"]+)"/) || [])[1];
  const code = [
    slice(src, "const WOMEN_BRANDS = [", "const SHOE_DATA"),
    slice(src, "const HISTORICAL_SOURCES", "// Derived from HISTORICAL_DATA"),
    ";({ WOMEN_BRANDS, MEN_BRANDS, KIDS_BRANDS, HISTORICAL_SOURCES, HISTORICAL_DATA })",
  ].join("\n");
  const data = vm.runInNewContext(code, Object.create(null), { timeout: 5000 });
  return { version, ...data };
}

export const GENDERS = [["women", "WOMEN_BRANDS", "Women's"], ["men", "MEN_BRANDS", "Men's"], ["kids", "KIDS_BRANDS", "Kids'"]];

export function slugify(s) {
  return String(s).normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/&/g, " and ").replace(/\+/g, " plus ").replace(/['’.]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

// Status of one entry, matching the app's own labels.
export function status(b) {
  if (b.verifiedBy === "official-page") return "verified";
  if (b.verifiedBy === "unverified" || b.auditFlag) return "flagged";
  return "unaudited";
}

// One page per brand name per gender. Entries that share a name are kept together on
// that page (verified first) rather than silently merged.
export function buildPages(data) {
  const pages = [];
  for (const [gender, key, label] of GENDERS) {
    const groups = new Map();
    for (const b of data[key]) {
      // Some names carry the gender in brackets ("Asics (Women)"): the page already says it.
      const k = b.name.trim().replace(/\s*\((women|womens|women's|men|mens|men's|kids|girls|boys)\)$/i, "");
      const gk = k.toLowerCase(); // "Asics" and "ASICS" are one brand
      if (!groups.has(gk)) groups.set(gk, { name: k, entries: [] });
      groups.get(gk).entries.push(b);
    }
    for (const { name, entries } of groups.values()) {
      const order = { verified: 0, unaudited: 1, flagged: 2 };
      entries.sort((a, b) => order[status(a)] - order[status(b)]);
      const statuses = entries.map(status);
      pages.push({
        gender, genderLabel: label, name, entries,
        slug: `${slugify(name)}-${gender}`,
        // Offered to search engines only when every chart on the page has been re-checked
        // against the brand's own published guide.
        indexable: statuses.every((s) => s === "verified"),
        status: statuses.every((s) => s === "verified") ? "verified" : statuses.includes("flagged") ? "flagged" : "unaudited",
        lastVerified: entries.map((e) => e.lastVerified || "").sort().at(-1) || null,
      });
    }
  }
  const seen = new Map();
  for (const p of pages) { // guarantee unique slugs
    const n = (seen.get(p.slug) || 0) + 1; seen.set(p.slug, n);
    if (n > 1) p.slug += `-${n}`;
  }
  return pages.sort((a, b) => a.name.localeCompare(b.name, "en-GB") || a.gender.localeCompare(b.gender));
}
