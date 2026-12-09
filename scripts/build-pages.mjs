// Builds static, search-engine-readable size-guide pages into dist/ after `vite build`:
//   /size-guide/                       A–Z index of every brand
//   /size-guide/<brand>-<gender>/      one page per brand and gender
//   /size-guide/vintage/<…>/           decade charts from dated labels
//   /sitemap.xml, /robots.txt
// Only pages whose every chart is verified against the brand's own guide are indexable
// and listed in the sitemap; the rest carry noindex until the audit reaches them.
// Run: node scripts/build-pages.mjs [outDir]   (npm run build does this)
import fs from "node:fs";
import path from "node:path";
import { loadBrandData, buildPages, status, slugify } from "./brand-data.mjs";

const SITE = "https://willthisfit.me";
const OUT = path.resolve(process.argv[2] || "dist");
const TODAY = new Date().toISOString().slice(0, 10);

export const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const monthName = (ym) => { const [y, m] = String(ym || "").split("-").map(Number); return y && m ? `${MONTHS[m - 1]} ${y}` : null; };

// Size-chart columns, in display order. Measurement columns are body measurements in cm.
export const COLS = [
  ["label", "Size"], ["uk", "UK"], ["eu", "EU"], ["us", "US"], ["altLabel", "Also sold as"],
  ["bust", "Bust", true], ["chest", "Chest", true], ["waist", "Waist", true], ["hips", "Hips", true],
  ["height", "Height", true], ["inseam", "Inside leg", true],
];

export function cell(size, key) {
  const r = size.rng?.[key];
  if (Array.isArray(r) && r.length === 2) return `${r[0]}–${r[1]}`;
  const v = size[key];
  return v === undefined || v === null || v === "" ? "" : String(v);
}

function sizeTable(entry) {
  const cols = COLS.filter(([k]) => entry.sizes.some((s) => cell(s, k) !== ""));
  const head = cols.map(([k, l, m]) => `<th scope="col"${m ? ' class="m"' : ""}><button type="button" data-sort="${k}">${esc(l)}${m ? ' <span class="u">cm</span>' : ""}</button></th>`).join("");
  const rows = entry.sizes.map((s, i) => `<tr data-i="${i}">${cols.map(([k, , m]) => {
    const v = cell(s, k);
    return k === "label" ? `<th scope="row">${esc(v)}</th>` : `<td${m ? ` class="m" data-cm="${esc(v)}"` : ""}>${esc(v) || "—"}</td>`;
  }).join("")}</tr>`).join("\n");
  return `<div class="tablewrap"><table class="chart"><thead><tr>${head}</tr></thead><tbody>\n${rows}\n</tbody></table></div>`;
}

function badge(entry) {
  const st = status(entry);
  const when = monthName(entry.lastVerified);
  if (st === "verified") return `<p class="status ok">✓ Checked line by line against ${esc(entry.name)}’s own size guide${when ? ` in ${when}` : ""}.</p>`;
  if (st === "flagged") return `<p class="status bad">🔍 <strong>Couldn’t be confirmed.</strong> ${esc(entry.auditFlag || "We couldn’t confirm these figures on the brand’s own website at the last audit.")} Treat these numbers with caution.</p>`;
  return `<p class="status wait">Not yet re-checked. These figures were collected before our line-by-line audit started${when ? ` (last looked at ${when})` : ""}. Use them as a guide until the audit reaches this brand.</p>`;
}

function sources(entry) {
  if (!entry.sources?.length) return "";
  return `<h3>Sources</h3><ul class="sources">${entry.sources.map((s) => `<li><a href="${esc(s.url)}" rel="nofollow noopener" target="_blank">${esc(s.label)}</a>${s.checked ? ` <span class="muted">· checked ${esc(monthName(s.checked) || s.checked)}</span>` : ""}</li>`).join("")}</ul>`;
}

function measuredOn(page) {
  const keys = new Set();
  for (const e of page.entries) for (const s of e.sizes) for (const [k, , m] of COLS) if (m && cell(s, k) !== "") keys.add(k);
  const names = { bust: "bust", chest: "chest", waist: "waist", hips: "hips", height: "height", inseam: "inside leg" };
  const list = [...keys].map((k) => names[k]);
  return list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list.at(-1)}` : list[0] || "body";
}

function sizeSpan(entry) {
  const l = entry.sizes.map((s) => s.label);
  return l.length > 1 ? `${l[0]} to ${l.at(-1)}` : l[0] || "";
}

const CSS_HREF = "/size-guide/guide.css";
const JS_HREF = "/size-guide/guide.js";

function layout({ title, description, canonical, indexable, body, slug, crumbs, version }) {
  const ld = crumbs && {
    "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: crumbs.map(([name, url], i) => ({ "@type": "ListItem", position: i + 1, name, item: SITE + url })),
  };
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${SITE}${canonical}">
${indexable ? "" : '<meta name="robots" content="noindex, follow">\n'}<meta name="theme-color" content="#0e1e14">
<meta property="og:type" content="website">
<meta property="og:site_name" content="WillThisFit.me">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${SITE}${canonical}">
<meta property="og:image" content="${SITE}/brand/og-image.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/svg+xml" href="/brand/app-icon.svg">
<link rel="apple-touch-icon" href="/brand/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fraunces:wght@400;500&family=Instrument+Sans:wght@400;500;600&display=swap">
<link rel="stylesheet" href="${CSS_HREF}?v=${esc(version)}">
${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>\n` : ""}</head>
<body data-slug="${esc(slug)}">
<header class="top"><a href="/" class="logo" aria-label="WillThisFit.me home"><img src="/brand/wordmark-on-dark.svg" alt="WillThisFit.me" width="170" height="28"></a><nav><a href="/size-guide/">Size guides</a><a href="/" data-cta="nav">Size checker</a></nav></header>
<main>
${crumbs ? `<nav class="crumbs" aria-label="Breadcrumb">${crumbs.map(([n, u], i) => i === crumbs.length - 1 ? `<span aria-current="page">${esc(n)}</span>` : `<a href="${u}">${esc(n)}</a>`).join(" › ")}</nav>` : ""}
${body}
</main>
<footer class="foot">
<p>WillThisFit.me: body-measurement size charts for second-hand shoppers, each linked to its source and dated. Not affiliated with any brand. Garments vary: when a listing gives its own measurements, trust those.</p>
<p><a href="/">Size checker</a> · <a href="/size-guide/">All size guides</a> · <a href="/integrate">Add it to your site</a> · <a href="/privacy.html">Privacy</a> · ${esc(version)}</p>
</footer>
<script src="${JS_HREF}?v=${esc(version)}" defer></script>
</body>
</html>
`;
}

function brandPage(page, all, version) {
  const first = page.entries[0];
  const g = page.genderLabel; // "Women's"
  const gl = g.toLowerCase();
  const multi = page.entries.length > 1;
  const when = monthName(page.lastVerified);
  const title = `${page.name} ${gl} size guide: ${measuredOn(page)} in cm and inches`;
  const description = page.status === "verified"
    ? `${page.name} ${gl} sizes ${sizeSpan(first)} with ${measuredOn(page)} measurements, from ${page.name}’s own size guide${when ? `, checked ${when}` : ""}. For Vinted, eBay and Depop shoppers.`
    : `${page.name} ${gl} sizes ${sizeSpan(first)} with ${measuredOn(page)} measurements. Not yet confirmed against the brand’s own guide: see the status note. For second-hand shoppers.`;
  const q = new URLSearchParams({ brand: page.name, gender: page.gender });
  const qm = new URLSearchParams({ brand: page.name, gender: page.gender, mode: "measure" });

  const related = all.filter((p) => p !== page && p.gender === page.gender && p.entries[0].tier === first.tier)
    .sort((a, b) => (b.indexable - a.indexable) || a.name.localeCompare(b.name, "en-GB")).slice(0, 10);

  const charts = page.entries.map((e, i) => `
<section class="entry">
${multi ? `<h2>${esc(page.name)} ${gl} chart ${i + 1} of ${page.entries.length}${e.fit ? `: ${esc(e.fit)}` : ""}</h2>` : `<h2>${esc(page.name)} ${gl} size chart</h2>`}
${badge(e)}
${e.chartYear ? `<p class="muted">Chart year: ${esc(e.chartYear)}${e.lastVerified ? ` · Last verified: ${esc(monthName(e.lastVerified) || e.lastVerified)}` : ""}</p>` : ""}
${sizeTable(e)}
${e.notes || e.fit ? `<h3>Fit notes <span class="muted">(ours, not the brand’s)</span></h3>${e.fit ? `<p><strong>${esc(e.fit)}</strong></p>` : ""}${e.notes ? `<p>${esc(e.notes)}</p>` : ""}` : ""}
${e.inconsistencyWarning ? `<p class="status wait">This brand is known to vary between collections. Check the measurements on each listing.</p>` : ""}
${sources(e)}
</section>`).join("\n");

  const body = `
<h1>${esc(page.name)} ${gl} size guide</h1>
<p class="lede">Body measurements for each ${esc(page.name)} ${gl} size, ${page.status === "verified" ? `taken from ${esc(page.name)}’s own published size chart` : "with our confidence in them stated below"}. Measurements are of the body the size is made to fit, not of the garment.</p>
${multi ? `<p class="status wait">We hold ${page.entries.length} separate ${esc(page.name)} ${gl} charts that haven’t been reconciled yet. Each is shown with its own status.</p>` : ""}
<div class="controls"><span>Show measurements in</span> <button type="button" data-unit="cm" aria-pressed="true">cm</button><button type="button" data-unit="in" aria-pressed="false">inches</button> <details class="cols"><summary>Columns</summary><div class="colpick"></div></details></div>
${charts}
<aside class="cta">
<h2>Checking a second-hand listing?</h2>
<p>Enter the size on the label and see what it means at ${esc(page.name)} and every other brand, or enter your own measurements and find your size.</p>
<p><a class="btn" data-cta="convert" href="/?${esc(q.toString())}">Convert ${esc(page.name)} sizes</a> <a class="btn alt" data-cta="measure" href="/?${esc(qm.toString())}">Match my measurements</a></p>
</aside>
${related.length ? `<h2>More ${gl} size guides</h2><ul class="related">${related.map((p) => `<li><a href="/size-guide/${p.slug}/">${esc(p.name)}</a></li>`).join("")}</ul>` : ""}
<p class="muted">Spotted a mistake? <a href="/">Send a correction</a> with a link to the brand’s own guide. We only use figures the brand publishes.</p>`;

  return layout({
    title, description, canonical: `/size-guide/${page.slug}/`, indexable: page.indexable, body, slug: page.slug, version,
    crumbs: [["Size guides", "/size-guide/"], [`${g} sizes`, `/size-guide/#${page.gender}`], [page.name, `/size-guide/${page.slug}/`]],
  });
}

function indexPage(pages, vintage, version) {
  const counts = { verified: pages.filter((p) => p.status === "verified").length, all: pages.length };
  const sections = [["women", "Women’s"], ["men", "Men’s"], ["kids", "Kids’"]].map(([g, l]) => {
    const list = pages.filter((p) => p.gender === g);
    const letters = new Map();
    for (const p of list) {
      const L = /^[a-z]/i.test(p.name) ? p.name[0].toUpperCase() : "#";
      if (!letters.has(L)) letters.set(L, []);
      letters.get(L).push(p);
    }
    return `<section id="${g}"><h2>${l} size guides <span class="muted">(${list.length})</span></h2>
${[...letters].map(([L, ps]) => `<h3>${L}</h3><ul class="az">${ps.map((p) => `<li data-name="${esc(p.name.toLowerCase())}"><a href="/size-guide/${p.slug}/">${esc(p.name)}</a>${p.status === "verified" ? ' <span class="tick" title="Checked against the brand’s own guide">✓</span>' : p.status === "flagged" ? ' <span title="Couldn’t be confirmed">🔍</span>' : ""}</li>`).join("")}</ul>`).join("\n")}
</section>`;
  }).join("\n");
  const body = `
<h1>Brand size guides</h1>
<p class="lede">Body-measurement size charts for ${counts.all} brand guides across women’s, men’s and kids’ clothing, for anyone buying second-hand on Vinted, eBay or Depop. Every chart links to its source and says how recently it was checked.</p>
<p><span class="tick">✓</span> ${counts.verified} have been re-checked line by line against the brand’s own size guide. 🔍 means we couldn’t confirm the figures. The rest are queued for the same check.</p>
<p><input type="search" id="az-filter" placeholder="Find a brand…" aria-label="Find a brand"> <a href="#women">Women</a> · <a href="#men">Men</a> · <a href="#kids">Kids</a> · <a href="#vintage">Vintage</a></p>
${sections}
<section id="vintage"><h2>Vintage sizing by decade</h2><p>A size 12 from the 1970s isn’t a size 12 today. These charts come from the “to fit” measurements printed on dated garment labels.</p>
<ul class="az">${vintage.map((v) => `<li><a href="/size-guide/vintage/${v.slug}/">${esc(v.title)}</a></li>`).join("")}</ul></section>`;
  return layout({
    title: "Brand size guides A–Z: body measurements for 480+ brands",
    description: `Size charts with bust, chest, waist and hip measurements for ${counts.all} brand guides, each linked to its source and dated. ${counts.verified} re-checked against the brand’s own guide. For second-hand shoppers.`,
    canonical: "/size-guide/", indexable: true, body, slug: "size-guide", version,
    crumbs: [["Size guides", "/size-guide/"]],
  });
}

const BRAND_NAMES = { "ms-w": ["Marks & Spencer", "women"] };

function vintagePages(data, version) {
  const out = [];
  for (const [id, decades] of Object.entries(data.HISTORICAL_DATA)) {
    const src = data.HISTORICAL_SOURCES[id];
    const all = [...data.WOMEN_BRANDS, ...data.MEN_BRANDS, ...data.KIDS_BRANDS];
    const brand = all.find((b) => b.id === id);
    const [name, gender] = BRAND_NAMES[id] || [brand?.name || id, id.endsWith("-m") ? "men" : id.endsWith("-k") ? "kids" : "women"];
    const gl = gender === "women" ? "women’s" : gender === "men" ? "men’s" : "kids’";
    const slug = `${slugify(name)}-${gender}`;
    const keys = ["bust", "waist", "hips"];
    const decadeList = Object.keys(decades).sort();
    const tables = decadeList.map((dec) => {
      const rows = decades[dec];
      const used = keys.filter((k) => rows.some((r) => r[k] != null));
      return `<section class="entry"><h2>${dec}s</h2><div class="tablewrap"><table class="chart"><thead><tr><th scope="col"><button type="button" data-sort="label">Size</button></th>${used.map((k) => `<th scope="col" class="m"><button type="button" data-sort="${k}">${k[0].toUpperCase() + k.slice(1)} <span class="u">cm</span></button></th>`).join("")}<th scope="col">On the label</th><th scope="col">Labels seen</th></tr></thead><tbody>
${rows.map((r, i) => `<tr data-i="${i}"><th scope="row">${esc(r.label)}</th>${used.map((k) => `<td class="m" data-cm="${r[k] ?? ""}">${r[k] ?? "—"}</td>`).join("")}<td>${esc(used.filter((k) => r.inch?.[k] != null).map((k) => `${k} ${r.inch[k]} in`).join(", ")) || "—"}</td><td>${esc(used.filter((k) => r.labels?.[k]).map((k) => `${k}: ${r.labels[k]}`).join(", ")) || "—"}</td></tr>`).join("\n")}
</tbody></table></div>${src?.notes?.[dec] ? `<p class="status wait">${esc(src.notes[dec])}</p>` : ""}</section>`;
    }).join("\n");
    const title = `${name} ${gl} vintage sizes: ${decadeList[0]}s to ${decadeList.at(-1)}s`;
    const body = `
<h1>${esc(name)} ${gl} vintage size guide, ${decadeList[0]}s–${decadeList.at(-1)}s</h1>
<p class="lede">What a ${esc(name)} size meant in each decade, taken from the body measurements printed on dated garment labels (“to fit bust 34in, hips 36in”). Use it when buying vintage: an old size 12 is not today’s size 12.</p>
${src ? `<p class="status ok">Source: <a href="${esc(src.url)}" rel="nofollow noopener" target="_blank">${esc(src.label)}</a>${src.checked ? `, checked ${esc(monthName(src.checked))}` : ""}.</p><p>${esc(src.method)}</p>` : ""}
<div class="controls"><span>Show measurements in</span> <button type="button" data-unit="cm" aria-pressed="true">cm</button><button type="button" data-unit="in" aria-pressed="false">inches</button></div>
${tables}
<p class="muted">Gaps mean the labels we’ve seen for that size and decade don’t give that measurement. We leave them empty rather than guess. Have a dated label with “to fit” measurements? <a href="/">Send it in</a>.</p>
<aside class="cta"><h2>Compare with today</h2><p><a class="btn" data-cta="vintage" href="/?mode=history">Open vintage sizing in the size checker</a> <a class="btn alt" href="/size-guide/${slug}/">Today’s ${esc(name)} chart</a></p></aside>`;
    out.push({
      slug, title: `${name} ${gl} sizes by decade, ${decadeList[0]}s–${decadeList.at(-1)}s`,
      html: layout({
        title, description: `${name} ${gl} sizes in the ${decadeList.map((d) => d + "s").join(", ")}: bust, waist and hip measurements from dated labels in the ${src?.label || "brand archive"}.`,
        canonical: `/size-guide/vintage/${slug}/`, indexable: true, body, slug: `vintage/${slug}`, version,
        crumbs: [["Size guides", "/size-guide/"], ["Vintage", "/size-guide/#vintage"], [name, `/size-guide/vintage/${slug}/`]],
      }),
    });
  }
  return out;
}

const GUIDE_CSS = `:root{--bg:#f5f3ee;--surface:#fff;--surface-2:#f7f5f0;--border:#e6e1d7;--border-strong:#d6d0c4;--ink:#122318;--ink-2:#4f5b52;--ink-3:#6f7871;--brand:#2d7a4a;--brand-text:#1e6a3c;--brand-tint:#eaf4ee;--night:#0e1e14;--danger:#9a3320;--danger-tint:#fdece8;--warn:#7a5310;--warn-tint:#fdf5e6;--focus:#2d7a4a;--f-display:'Fraunces',Georgia,serif;--f-ui:'Instrument Sans',system-ui,-apple-system,'Segoe UI',sans-serif}
@media (prefers-color-scheme:dark){:root{--bg:#0d1a14;--surface:#14231a;--surface-2:#1a2d21;--border:#2a4535;--border-strong:#365a45;--ink:#e6f1ea;--ink-2:#a9c2b2;--ink-3:#8fa898;--brand-text:#7fd9a3;--brand-tint:#173525;--danger:#f2a594;--danger-tint:#3a1d17;--warn:#f0cc80;--warn-tint:#2e2410;--focus:#7fd9a3}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 var(--f-ui)}
a{color:var(--brand-text)}:focus-visible{outline:2px solid var(--focus);outline-offset:2px}
.top{background:var(--night);display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px clamp(16px,4vw,40px);flex-wrap:wrap}
.top img{display:block;height:28px;width:auto}.top nav a{color:#e8f2ec;margin-left:18px;font-size:14px;text-decoration:none}.top nav a:hover{text-decoration:underline}
main{max-width:960px;margin:0 auto;padding:24px clamp(16px,4vw,32px) 48px}
h1{font:500 clamp(28px,4vw,40px)/1.15 var(--f-display);margin:8px 0 10px;letter-spacing:-.01em}
h2{font:500 24px/1.25 var(--f-display);margin:32px 0 8px}h3{font-size:15px;margin:20px 0 6px}
.lede{font-size:17px;color:var(--ink-2);max-width:720px}.muted{color:var(--ink-3);font-size:14px}
.crumbs{font-size:13px;color:var(--ink-3)}.crumbs a{color:var(--ink-2)}
.status{padding:10px 14px;border-radius:12px;font-size:14px;margin:10px 0}.status.ok{background:var(--brand-tint);color:var(--brand-text)}.status.bad{background:var(--danger-tint);color:var(--danger)}.status.wait{background:var(--warn-tint);color:var(--warn)}
.controls{display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:14px;color:var(--ink-2);margin:16px 0 4px}
.controls button,.cols summary{font:inherit;padding:4px 12px;border-radius:999px;border:1px solid var(--border-strong);background:var(--surface);color:var(--ink-2);cursor:pointer}
.controls button[aria-pressed=true]{background:var(--brand);border-color:var(--brand);color:#fff}
.cols{position:relative}.cols summary{list-style:none}.colpick{position:absolute;z-index:5;top:120%;left:0;background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:8px 12px;min-width:160px;box-shadow:0 8px 30px rgba(18,35,24,.12)}.colpick label{display:flex;gap:8px;padding:2px 0;font-size:14px;color:var(--ink)}
.tablewrap{overflow-x:auto;background:var(--surface);border:1px solid var(--border);border-radius:16px;margin:8px 0}
table.chart{border-collapse:collapse;width:100%;font-size:14px;font-variant-numeric:tabular-nums}
.chart th,.chart td{padding:8px 12px;text-align:left;border-top:1px solid var(--border);white-space:nowrap}.chart thead th{border-top:0;background:var(--surface-2)}
.chart .m{text-align:right}.chart thead button{font:600 13px var(--f-ui);color:var(--ink-2);background:none;border:0;padding:0;cursor:pointer}.chart thead button[data-dir]::after{content:" ▼"}.chart thead button[data-dir=asc]::after{content:" ▲"}
.u{font-weight:400;color:var(--ink-3)}
.sources{padding-left:18px;font-size:14px}
.cta{border:1px solid #2a4535;background:var(--night);color:#e8f2ec;border-radius:16px;padding:20px 24px;margin:32px 0}.cta h2{margin-top:0;color:#fff}.cta p{color:#c9dcd0}
.btn{display:inline-block;background:var(--brand);color:#fff;text-decoration:none;padding:10px 18px;border-radius:10px;font-weight:600;margin:4px 8px 4px 0}.btn.alt{background:transparent;border:1px solid #4db87a;color:#e8f2ec}
.related,.az{list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:4px 16px}
.tick{color:var(--brand-text);font-weight:700}#az-filter{font:inherit;padding:8px 12px;border-radius:8px;border:1.5px solid var(--border-strong);background:var(--surface);color:var(--ink);min-width:220px}
.foot{max-width:960px;margin:0 auto;padding:24px clamp(16px,4vw,32px) 40px;border-top:1px solid var(--border);font-size:13px;color:var(--ink-3)}.foot a{color:var(--ink-2)}
`;

// Client script: cm/inch toggle (2.54 exactly, 0.1 rounding), sortable and hideable columns,
// A–Z filter, and the same cookieless page counter as the app (honours DNT, GPC, ?notrack=1).
const GUIDE_JS = `(function(){
var d=document;
function off(){try{var q=new URLSearchParams(location.search).get("notrack");if(q==="1")localStorage.setItem("wtf-notrack","1");if(q==="0")localStorage.removeItem("wtf-notrack");if(localStorage.getItem("wtf-notrack")==="1")return true}catch(e){}return navigator.doNotTrack==="1"||navigator.globalPrivacyControl===true}
function send(name,extra){if(off())return;var b=JSON.stringify(Object.assign({name:name,path:location.pathname,label:d.body.getAttribute("data-slug")},extra||{}));try{if(navigator.sendBeacon&&navigator.sendBeacon("/api/event",b))return}catch(e){}fetch("/api/event",{method:"POST",body:b,keepalive:true}).catch(function(){})}
var q=new URLSearchParams(location.search);
send("guide_view",{ref:d.referrer||"",utm_source:q.get("utm_source")||q.get("ref")||undefined,utm_medium:q.get("utm_medium")||undefined,utm_campaign:q.get("utm_campaign")||undefined});
d.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest("[data-cta]");if(a)send("guide_cta",{label:(d.body.getAttribute("data-slug")||"")+":"+a.getAttribute("data-cta")})});
function toIn(s){return String(s).replace(/\\d+(\\.\\d+)?/g,function(n){return String(Math.round(parseFloat(n)/2.54*10)/10)})}
var unit="cm";try{unit=localStorage.getItem("wtf-unit")||"cm"}catch(e){}
function setUnit(u){unit=u;try{localStorage.setItem("wtf-unit",u)}catch(e){}
d.querySelectorAll("td[data-cm]").forEach(function(td){var v=td.getAttribute("data-cm");td.textContent=v?(u==="in"?toIn(v):v):"\\u2014"});
d.querySelectorAll(".u").forEach(function(s){s.textContent=u==="in"?"in":"cm"});
d.querySelectorAll("[data-unit]").forEach(function(b){b.setAttribute("aria-pressed",String(b.getAttribute("data-unit")===u))})}
d.querySelectorAll("[data-unit]").forEach(function(b){b.addEventListener("click",function(){setUnit(b.getAttribute("data-unit"))})});
if(unit!=="cm")setUnit(unit);
function num(s){var m=String(s).match(/-?\\d+(\\.\\d+)?/);return m?parseFloat(m[0]):null}
d.querySelectorAll("table.chart").forEach(function(t){
var heads=[].slice.call(t.querySelectorAll("thead th"));
heads.forEach(function(th,ci){var b=th.querySelector("button");if(!b)return;b.addEventListener("click",function(){
var dir=b.getAttribute("data-dir")==="asc"?"desc":"asc";heads.forEach(function(h){var x=h.querySelector("button");if(x)x.removeAttribute("data-dir")});b.setAttribute("data-dir",dir);
var tb=t.tBodies[0],rows=[].slice.call(tb.rows);
if(ci===0){rows.sort(function(a,b){return (+a.getAttribute("data-i"))-(+b.getAttribute("data-i"))});if(dir==="desc")rows.reverse()}
else rows.sort(function(a,b){var x=a.cells[ci].getAttribute("data-cm")||a.cells[ci].textContent,y=b.cells[ci].getAttribute("data-cm")||b.cells[ci].textContent,nx=num(x),ny=num(y);var r=(nx!==null&&ny!==null)?nx-ny:String(x).localeCompare(String(y),"en-GB",{numeric:true});return dir==="asc"?r:-r});
rows.forEach(function(r){tb.appendChild(r)})})})});
var pick=d.querySelector(".colpick"),first=d.querySelector("table.chart");
if(pick&&first){var labels=[].slice.call(first.querySelectorAll("thead th")).map(function(th){return th.textContent.replace(/\\s*(cm|in)$/,"").trim()});
labels.forEach(function(l,ci){if(ci===0)return;var lab=d.createElement("label"),cb=d.createElement("input");cb.type="checkbox";cb.checked=true;
cb.addEventListener("change",function(){d.querySelectorAll("table.chart").forEach(function(t){[].slice.call(t.rows).forEach(function(r){var head=[].slice.call(t.querySelectorAll("thead th")).map(function(th){return th.textContent.replace(/\\s*(cm|in)$/,"").trim()});var i=head.indexOf(l);if(i>0&&r.cells[i])r.cells[i].style.display=cb.checked?"":"none"})})});
lab.appendChild(cb);lab.appendChild(d.createTextNode(l));pick.appendChild(lab)})}
var f=d.getElementById("az-filter");if(f)f.addEventListener("input",function(){var v=f.value.trim().toLowerCase();d.querySelectorAll("li[data-name]").forEach(function(li){li.style.display=!v||li.getAttribute("data-name").indexOf(v)>=0?"":"none"})});
})();
`;

export function build(outDir = OUT) {
  const data = loadBrandData();
  const version = data.version;
  const pages = buildPages(data);
  const vintage = vintagePages(data, version);
  const write = (rel, content) => { const f = path.join(outDir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, content); };

  write("size-guide/guide.css", GUIDE_CSS);
  write("size-guide/guide.js", GUIDE_JS);
  write("size-guide/index.html", indexPage(pages, vintage, version));
  for (const p of pages) write(`size-guide/${p.slug}/index.html`, brandPage(p, pages, version));
  for (const v of vintage) write(`size-guide/vintage/${v.slug}/index.html`, v.html);

  const lastmod = (ym) => (ym && /^\d{4}-\d{2}$/.test(ym) ? `${ym}-01` : TODAY);
  const urls = [
    [`${SITE}/`, TODAY], [`${SITE}/size-guide/`, TODAY],
    ...vintage.map((v) => [`${SITE}/size-guide/vintage/${v.slug}/`, TODAY]),
    ...pages.filter((p) => p.indexable).map((p) => [`${SITE}/size-guide/${p.slug}/`, lastmod(p.lastVerified)]),
  ];
  write("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(([u, m]) => `  <url><loc>${u}</loc><lastmod>${m}</lastmod></url>`).join("\n")}\n</urlset>\n`);
  write("robots.txt", `User-agent: *\nAllow: /\nDisallow: /stats\nDisallow: /embed\nDisallow: /api/\n\nSitemap: ${SITE}/sitemap.xml\n`);
  return { pages: pages.length, indexable: pages.filter((p) => p.indexable).length, vintage: vintage.length, sitemap: urls.length };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const r = build();
  console.log(`size guides: ${r.pages} brand pages (${r.indexable} indexable), ${r.vintage} vintage, ${r.sitemap} URLs in sitemap → ${OUT}`);
}
