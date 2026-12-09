// /api/event — public, cookieless analytics. POST {name, path?, label?, ref?, utm_source?, utm_medium?, utm_campaign?}
// Stores no IP, user agent or account ID. "visitor" is a 16-hex-character HMAC of
// (UTC date, IP, user agent) under a server secret: it groups one person's events
// within a day, changes every day, and cannot be reversed. Bots are dropped.
// Always answers 204 so a failure never affects the page.
import { createHmac } from "node:crypto";
import { db } from "../lib/server.js";

export const NAMES = new Set(["view", "convert", "measure", "signin", "contribute", "wardrobe_add", "guide_view", "guide_cta", "embed_view"]);
const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|pingdom|uptime|monitor|curl|wget|python|httpclient|axios|node-fetch|go-http|java\/|facebookexternalhit|embedly|whatsapp|telegram/i;
const OWN = /(^|\.)willthisfit\.me$/i;

const env = (n) => { const v = process.env[n] ?? globalThis.Netlify?.env?.get?.(n); return typeof v === "string" ? v.trim() : v; };
const clip = (v, n) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);
const tag = (v) => { const s = clip(v, 60); return s ? s.toLowerCase().replace(/[^a-z0-9._-]/g, "-") : null; };

export function refHost(ref) {
  if (typeof ref !== "string" || !ref) return null;
  try {
    const h = new URL(ref).hostname.toLowerCase().replace(/^www\./, "").replace(/^(m|l|lm)\./, "");
    return h && !OWN.test(h) ? h.slice(0, 100) : null;
  } catch { return null; }
}

export function cleanPath(p) {
  if (typeof p !== "string" || !p.startsWith("/")) return null;
  return p.split(/[?#]/)[0].slice(0, 200); // no query string: it could carry sizes or brands typed by the user
}

export function device(ua) {
  if (/ipad|tablet|kindle|silk|(android(?!.*mobile))/i.test(ua)) return "tablet";
  if (/mobi|iphone|ipod|android/i.test(ua)) return "mobile";
  return "desktop";
}

export function visitorHash(day, ip, ua, secret) {
  return createHmac("sha256", secret).update(`${day}|${ip}|${ua}`).digest("hex").slice(0, 16);
}

const noContent = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });

export default async (req, ctx) => {
  if (req.method !== "POST") return new Response(null, { status: 405 });
  try {
    const ua = req.headers.get("user-agent") || "";
    if (!ua || BOT.test(ua)) return noContent();
    if (req.headers.get("dnt") === "1" || req.headers.get("sec-gpc") === "1") return noContent();
    let b; try { b = JSON.parse(await req.text()); } catch { return noContent(); } // sendBeacon sends text/plain
    if (!b || !NAMES.has(b.name)) return noContent();
    const secret = env("ANALYTICS_SALT") || env("SUPABASE_SECRET_KEY");
    if (!secret) return noContent();
    const ip = ctx?.ip || req.headers.get("x-nf-client-connection-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "";
    const day = new Date().toISOString().slice(0, 10);
    const country = ctx?.geo?.country?.code;
    await db("POST", "events", [{
      day,
      name: b.name,
      path: cleanPath(b.path),
      label: clip(b.label, 80),
      ref_host: refHost(b.ref),
      utm_source: tag(b.utm_source),
      utm_medium: tag(b.utm_medium),
      utm_campaign: tag(b.utm_campaign),
      country: typeof country === "string" && /^[A-Z]{2}$/.test(country) ? country : null,
      device: device(ua),
      visitor: visitorHash(day, ip, ua, secret),
    }], { prefer: "return=minimal" });
  } catch (e) {
    console.error("event not stored:", e.message);
  }
  return noContent();
};

export const config = { path: "/api/event" };
