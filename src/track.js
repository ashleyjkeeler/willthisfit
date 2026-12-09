// Cookieless first-party analytics. See netlify/functions/event.js for what the server keeps.
// Nothing is sent when the browser asks not to be tracked (Do Not Track / Global Privacy
// Control), or on a browser opted out with ?notrack=1 (undo with ?notrack=0).
const KEY = "wtf-notrack";

function optedOut() {
  try {
    const q = new URLSearchParams(window.location.search).get("notrack");
    if (q === "1") localStorage.setItem(KEY, "1");
    if (q === "0") localStorage.removeItem(KEY);
    if (localStorage.getItem(KEY) === "1") return true;
  } catch { /* storage blocked: fall through */ }
  return navigator.doNotTrack === "1" || navigator.globalPrivacyControl === true;
}

export function isTrackingOff() {
  if (typeof window === "undefined") return true;
  return optedOut();
}

export function setTrackingOff(off) {
  try { off ? localStorage.setItem(KEY, "1") : localStorage.removeItem(KEY); } catch { /* ignore */ }
}

export function track(name, extra = {}) {
  if (typeof window === "undefined" || optedOut()) return;
  const body = JSON.stringify({ name, path: window.location.pathname, ...extra });
  try {
    if (navigator.sendBeacon && navigator.sendBeacon("/api/event", body)) return;
  } catch { /* fall back to fetch */ }
  fetch("/api/event", { method: "POST", body, keepalive: true }).catch(() => {});
}

// First event of a page load: carries the referrer and any utm_ tags from the URL.
let landed = false;
export function trackLanding(name = "view", extra = {}) {
  if (landed || typeof window === "undefined") return;
  landed = true;
  const q = new URLSearchParams(window.location.search);
  track(name, {
    ref: document.referrer || "",
    utm_source: q.get("utm_source") || q.get("ref") || undefined,
    utm_medium: q.get("utm_medium") || undefined,
    utm_campaign: q.get("utm_campaign") || undefined,
    ...extra,
  });
}

// Fire once per distinct key per page load, after the value has settled.
const seen = new Set();
const timers = new Map();
export function trackSettled(name, key, delay = 2000) {
  clearTimeout(timers.get(name));
  timers.set(name, setTimeout(() => {
    if (seen.has(name + "|" + key)) return;
    seen.add(name + "|" + key);
    track(name);
  }, delay));
}
