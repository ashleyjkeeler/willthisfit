// /api/stats?days=30 — private. Signed-in reviewers only (users.is_reviewer = true).
// Returns the analytics_summary() aggregate: daily counts, traffic sources with what
// those visitors went on to do, pages, countries, devices and account totals.
import { json, handle, verifyGoogle, upsertUser, db, HttpError } from "../lib/server.js";

export default handle(async (req) => {
  const g = await verifyGoogle(req);
  const user = await upsertUser(g);
  if (!user.is_reviewer) throw new HttpError(403, "stats are for reviewers only");
  const raw = Number(new URL(req.url).searchParams.get("days"));
  const days = Number.isInteger(raw) && raw >= 1 && raw <= 365 ? raw : 30;
  let summary;
  try {
    summary = await db("POST", "rpc/analytics_summary", { days });
  } catch {
    throw new HttpError(503, "analytics not set up: run supabase/analytics.sql in the Supabase SQL editor");
  }
  return json(200, { ok: true, ...summary });
});

export const config = { path: "/api/stats" };
