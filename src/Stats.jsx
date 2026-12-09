// /stats — private traffic and usage numbers, for reviewers (users.is_reviewer = true).
// Data: /api/stats → analytics_summary() in Supabase (see supabase/analytics.sql).
import { useState, useEffect, useMemo } from "react";
import { api } from "./Wardrobe.jsx";
import DataTable from "./DataTable.jsx";
import { isTrackingOff, setTrackingOff } from "./track.js";

const MIN_N = 30; // below this many visitors, a rate is noise: shown, but marked
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
const fmtPct = (v, r) => (v == null ? "—" : <span title={r.visitors < MIN_N ? `Only ${r.visitors} visitors: too few to compare` : ""} style={{ color: r.visitors < MIN_N ? "var(--c-ink-3)" : "inherit" }}>{v}%{r.visitors < MIN_N ? "*" : ""}</span>);
const n = (v) => (v == null ? "—" : Number(v).toLocaleString("en-GB"));

function fillDays(daily, days) {
  const by = Object.fromEntries(daily.map((d) => [d.day, d]));
  const out = [];
  const end = new Date(); end.setUTCHours(0, 0, 0, 0);
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(end); d.setUTCDate(d.getUTCDate() - i);
    const k = d.toISOString().slice(0, 10);
    out.push(by[k] || { day: k, views: 0, visitors: 0, checks: 0, guide_views: 0, embed_views: 0, signins: 0, wardrobe_adds: 0 });
  }
  return out;
}

function DailyBars({ data, dark, metric, label }) {
  const [hover, setHover] = useState(null);
  const W = 720, H = 180, padL = 34, padB = 22, padT = 10;
  const max = Math.max(1, ...data.map((d) => d[metric]));
  const ticks = [0, Math.ceil(max / 2), max];
  const slot = (W - padL) / data.length;
  const bw = Math.min(24, Math.max(2, slot - 2));
  const y = (v) => padT + (H - padT - padB) * (1 - v / max);
  const fill = dark ? "#3fa86c" : "#2d7a4a";
  return (
    <div style={{ position: "relative" }}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label} per day`} style={{ width: "100%", height: "auto", display: "block" }} onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W} y1={y(t)} y2={y(t)} stroke="var(--c-border)" strokeWidth="1" />
            <text x={padL - 6} y={y(t) + 4} textAnchor="end" fontSize="10" fill="var(--c-ink-3)">{t}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = padL + i * slot + (slot - bw) / 2, h = y(0) - y(d[metric]);
          const r = Math.min(4, bw / 2, h);
          return (
            <g key={d.day} onMouseEnter={() => setHover(i)}>
              <rect x={padL + i * slot} y={padT} width={slot} height={H - padT - padB} fill="transparent" />
              {h > 0 && <path d={`M${x},${y(0)} V${y(d[metric]) + r} Q${x},${y(d[metric])} ${x + r},${y(d[metric])} H${x + bw - r} Q${x + bw},${y(d[metric])} ${x + bw},${y(d[metric]) + r} V${y(0)} Z`} fill={fill} opacity={hover == null || hover === i ? 1 : 0.55} />}
            </g>
          );
        })}
        {[0, data.length - 1].map((i) => data[i] && (
          <text key={i} x={padL + i * slot + slot / 2} y={H - 6} textAnchor={i === 0 ? "start" : "end"} fontSize="10" fill="var(--c-ink-3)">{data[i].day.slice(5)}</text>
        ))}
      </svg>
      {hover != null && (
        <div className="ins" style={{ position: "absolute", top: 0, left: `${Math.min(80, ((padL + hover * slot) / W) * 100)}%`, background: "var(--c-surface)", border: "1px solid var(--c-border)", borderRadius: 8, padding: "6px 10px", fontSize: 12, color: "var(--c-ink)", boxShadow: "var(--sh-1)", pointerEvents: "none" }}>
          <strong>{data[hover].day}</strong><br />{label}: {n(data[hover][metric])}
        </div>
      )}
    </div>
  );
}

export default function Stats({ user, token, onSignIn, onAuthError, dark }) {
  const [days, setDays] = useState(30);
  const [state, setState] = useState({ status: "idle" });
  const [metric, setMetric] = useState("visitors");
  const [off, setOff] = useState(isTrackingOff());

  useEffect(() => {
    if (!token) return;
    let live = true;
    api(`/api/stats?days=${days}`, { token })
      .then((d) => live && setState({ status: "ok", d, days }))
      .catch((e) => { if (!live) return; if (e.status === 401) onAuthError(); setState({ status: "error", code: e.status, msg: e.message, days }); });
    return () => { live = false; };
  }, [token, days, onAuthError]);

  const loading = state.days !== days;
  const d = loading ? null : state.d;
  const daily = useMemo(() => (d ? fillDays(d.daily, days) : []), [d, days]);
  const totals = useMemo(() => daily.reduce((t, r) => { for (const k of Object.keys(r)) if (k !== "day") t[k] = (t[k] || 0) + r[k]; return t; }, {}), [daily]);
  const sources = useMemo(() => (d ? d.sources.map((s) => ({ ...s, check_rate: pct(s.checked, s.visitors), signin_rate: pct(s.signed_in, s.visitors) })) : []), [d]);

  const card = { padding: "20px 24px", background: "var(--c-surface)", borderRadius: "var(--r-lg)", border: "1px solid var(--c-border)", marginBottom: 16 };
  const pill = (on) => ({ padding: "5px 12px", borderRadius: 16, fontSize: 12, border: `1px solid ${on ? "var(--c-brand)" : "var(--c-border)"}`, background: on ? "var(--c-brand)" : "transparent", color: on ? "white" : "var(--c-ink-2)" });

  if (!user || !token) return (
    <div style={card}><h2 style={{ fontSize: 22, fontWeight: 500, color: "var(--c-ink)" }}>Stats</h2>
      <p className="ins" style={{ color: "var(--c-ink-2)" }}>Sign in with a reviewer account to see visitor numbers.</p>
      <button className="btn ins" onClick={onSignIn} style={{ padding: "10px 20px", background: "var(--c-brand)", color: "white", borderRadius: 8, fontWeight: 600 }}>Sign in</button></div>
  );

  return (
    <div className="ins">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
        <h2 style={{ fontSize: 24, fontWeight: 500, color: "var(--c-ink)", margin: 0, fontFamily: "var(--f-display)" }}>Stats</h2>
        <div style={{ display: "flex", gap: 6 }}>
          {[7, 30, 90, 365].map((v) => <button key={v} className="btn ins" style={pill(days === v)} onClick={() => setDays(v)}>{v === 365 ? "1 year" : `${v} days`}</button>)}
        </div>
      </div>
      <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, color: "var(--c-ink-2)", marginBottom: 14 }}>
        <input type="checkbox" checked={off} onChange={(e) => { setTrackingOff(e.target.checked); setOff(e.target.checked); }} />
        Don't count my own visits on this browser (recommended for you and testers)
      </label>

      {loading && <p style={{ color: "var(--c-ink-3)" }}>Loading…</p>}
      {!loading && state.status === "error" && (
        <div style={card}>
          <p style={{ color: "var(--c-danger)", margin: 0 }}>
            {state.code === 403 ? "This account isn't a reviewer. In Supabase, run: update public.users set is_reviewer = true where email = '<your Google email>';"
              : state.code === 503 ? "Analytics isn't set up yet: run supabase/analytics.sql in the Supabase SQL editor."
              : state.msg}
          </p>
        </div>
      )}

      {d && (<>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10, marginBottom: 16 }}>
          {[["Visitors (daily uniques, summed)", totals.visitors], ["Page views", totals.views], ["Size checks", totals.checks], ["Brand-guide views", totals.guide_views],
            ["Sign-ins", totals.signins], ["Wardrobe items added", totals.wardrobe_adds], ["Accounts (all time)", d.accounts.users], ["New accounts", d.accounts.new_users_in_period],
            ["Contributors (all time)", d.accounts.contributors], ["On leaderboard", d.accounts.leaderboard_opt_in]].map(([l, v]) => (
            <div key={l} style={{ ...card, marginBottom: 0, padding: "14px 16px" }}>
              <div style={{ fontSize: 26, fontFamily: "var(--f-display)", color: "var(--c-ink)" }}>{n(v)}</div>
              <div style={{ fontSize: 12, color: "var(--c-ink-3)" }}>{l}</div>
            </div>
          ))}
        </div>

        <div style={card}>
          <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 6 }}>
            <h3 style={{ margin: 0, fontSize: 16, color: "var(--c-ink)" }}>Per day</h3>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {[["visitors", "Visitors"], ["views", "Views"], ["checks", "Size checks"], ["guide_views", "Guide views"], ["signins", "Sign-ins"]].map(([k, l]) => <button key={k} className="btn ins" style={pill(metric === k)} onClick={() => setMetric(k)}>{l}</button>)}
            </div>
          </div>
          <DailyBars data={daily} dark={dark} metric={metric} label={{ visitors: "Visitors", views: "Views", checks: "Size checks", guide_views: "Guide views", signins: "Sign-ins" }[metric]} />
          <DataTable id="stats-daily" caption="Per day" rows={daily} initialSort={{ key: "day", dir: "desc" }} pageSize={14} columns={[
            { key: "day", label: "Day" }, { key: "visitors", label: "Visitors", num: true }, { key: "views", label: "Views", num: true },
            { key: "checks", label: "Size checks", num: true }, { key: "guide_views", label: "Guide views", num: true }, { key: "embed_views", label: "Widget views", num: true, hidden: true },
            { key: "signins", label: "Sign-ins", num: true }, { key: "wardrobe_adds", label: "Wardrobe adds", num: true }]} />
        </div>

        <div style={card}>
          <h3 style={{ margin: 0, fontSize: 16, color: "var(--c-ink)" }}>Where visitors came from, and what they did</h3>
          <p style={{ fontSize: 12, color: "var(--c-ink-3)", margin: "4px 0 0" }}>Source is the utm_source tag if the link had one, otherwise the referring site. A visitor is counted once per day. * fewer than {MIN_N} visitors: the rate is too uncertain to compare channels yet.</p>
          <DataTable id="stats-sources" caption="Sources" rows={sources} initialSort={{ key: "visitors", dir: "desc" }} columns={[
            { key: "source", label: "Source" }, { key: "campaign", label: "Campaign" }, { key: "visitors", label: "Visitors", num: true },
            { key: "checked", label: "Did a size check", num: true }, { key: "check_rate", label: "Check rate", num: true, format: fmtPct },
            { key: "signed_in", label: "Signed in", num: true }, { key: "signin_rate", label: "Sign-in rate", num: true, format: fmtPct }, { key: "added", label: "Added to wardrobe", num: true }]} />
        </div>

        <div style={card}>
          <h3 style={{ margin: 0, fontSize: 16, color: "var(--c-ink)" }}>Pages</h3>
          <DataTable id="stats-pages" caption="Pages" rows={d.pages} initialSort={{ key: "views", dir: "desc" }} columns={[
            { key: "path", label: "Path", wrap: true }, { key: "views", label: "Views", num: true }, { key: "visitors", label: "Visitors", num: true }]} />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))", gap: 16 }}>
          <div style={card}><h3 style={{ margin: 0, fontSize: 16, color: "var(--c-ink)" }}>Events</h3>
            <DataTable id="stats-events" caption="Events" rows={d.events} initialSort={{ key: "count", dir: "desc" }} columns={[
              { key: "name", label: "Event" }, { key: "count", label: "Count", num: true }, { key: "visitors", label: "Visitors", num: true }]} /></div>
          <div style={card}><h3 style={{ margin: 0, fontSize: 16, color: "var(--c-ink)" }}>Countries</h3>
            <DataTable id="stats-countries" caption="Countries" rows={d.countries} initialSort={{ key: "visitors", dir: "desc" }} columns={[
              { key: "country", label: "Country" }, { key: "visitors", label: "Visitors", num: true }]} /></div>
          <div style={card}><h3 style={{ margin: 0, fontSize: 16, color: "var(--c-ink)" }}>Devices</h3>
            <DataTable id="stats-devices" caption="Devices" rows={d.devices} initialSort={{ key: "visitors", dir: "desc" }} columns={[
              { key: "device", label: "Device" }, { key: "visitors", label: "Visitors", num: true }]} /></div>
        </div>
      </>)}
    </div>
  );
}
