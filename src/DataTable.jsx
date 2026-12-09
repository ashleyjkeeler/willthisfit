// Reusable data table: sort by any column (click the header; click again to reverse),
// filter rows, show/hide columns, save named views, and export what's shown as CSV.
// Views are kept in this browser (localStorage) under the table's id.
import { useState, useMemo, useEffect } from "react";

const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } };

export default function DataTable({ id, columns, rows, initialSort, caption, pageSize = 25 }) {
  const base = { sort: initialSort || { key: columns[0].key, dir: "desc" }, hidden: columns.filter((c) => c.hidden).map((c) => c.key), filter: "" };
  const [view, setView] = useState(() => ({ ...base, ...load(`wtf-table-${id}`, {}) }));
  const [views, setViews] = useState(() => load(`wtf-views-${id}`, {}));
  const [showCols, setShowCols] = useState(false);
  const [limit, setLimit] = useState(pageSize);
  useEffect(() => save(`wtf-table-${id}`, view), [id, view]);

  const visible = columns.filter((c) => !view.hidden.includes(c.key));
  const shown = useMemo(() => {
    const q = view.filter.trim().toLowerCase();
    let out = q ? rows.filter((r) => visible.some((c) => String(r[c.key] ?? "").toLowerCase().includes(q))) : rows.slice();
    const { key, dir } = view.sort;
    const m = dir === "asc" ? 1 : -1;
    out.sort((a, b) => {
      const x = a[key], y = b[key];
      if (x == null && y == null) return 0;
      if (x == null) return 1;
      if (y == null) return -1;
      return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "en-GB", { numeric: true })) * m;
    });
    return out;
  }, [rows, view, visible]);

  const sortBy = (key) => setView((v) => ({ ...v, sort: { key, dir: v.sort.key === key && v.sort.dir === "desc" ? "asc" : "desc" } }));
  const toggleCol = (key) => setView((v) => ({ ...v, hidden: v.hidden.includes(key) ? v.hidden.filter((k) => k !== key) : (visible.length > 1 ? [...v.hidden, key] : v.hidden) }));
  const saveView = () => {
    const name = window.prompt("Name this view");
    if (!name) return;
    const next = { ...views, [name.slice(0, 40)]: view };
    setViews(next); save(`wtf-views-${id}`, next);
  };
  const deleteView = (name) => { const next = { ...views }; delete next[name]; setViews(next); save(`wtf-views-${id}`, next); };
  const exportCsv = () => {
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csv = [visible.map((c) => esc(c.label)).join(","), ...shown.map((r) => visible.map((c) => esc(r[c.key])).join(","))].join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `willthisfit-${id}.csv`; a.click();
  };

  const btn = { padding: "5px 10px", borderRadius: 8, fontSize: 12, border: "1px solid var(--c-border)", background: "var(--c-surface)", color: "var(--c-ink-2)", cursor: "pointer" };
  return (
    <div className="ins" style={{ marginTop: 8 }}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
        <input aria-label={`Filter ${caption}`} placeholder="Filter…" value={view.filter} onChange={(e) => setView((v) => ({ ...v, filter: e.target.value }))}
          style={{ ...btn, minWidth: 140, flex: "1 1 140px", maxWidth: 260, cursor: "text", color: "var(--c-ink)" }} />
        <div style={{ position: "relative" }}>
          <button className="btn" style={btn} aria-expanded={showCols} onClick={() => setShowCols((s) => !s)}>Columns ▾</button>
          {showCols && (
            <div style={{ position: "absolute", zIndex: 20, top: "110%", left: 0, background: "var(--c-surface)", border: "1px solid var(--c-border)", borderRadius: 8, padding: 10, boxShadow: "var(--sh-2)", minWidth: 180 }}>
              {columns.map((c) => (
                <label key={c.key} style={{ display: "flex", gap: 8, fontSize: 13, color: "var(--c-ink)", padding: "3px 0" }}>
                  <input type="checkbox" checked={!view.hidden.includes(c.key)} onChange={() => toggleCol(c.key)} /> {c.label}
                </label>
              ))}
            </div>
          )}
        </div>
        <button className="btn" style={btn} onClick={saveView}>Save view</button>
        {Object.keys(views).map((n) => (
          <span key={n} style={{ ...btn, display: "inline-flex", gap: 6, alignItems: "center", padding: "3px 4px 3px 10px" }}>
            <button className="btn" onClick={() => setView({ ...base, ...views[n] })} style={{ background: "none", color: "var(--c-brand-text)", fontSize: 12, padding: 0 }}>{n}</button>
            <button className="btn" aria-label={`Delete view ${n}`} onClick={() => deleteView(n)} style={{ background: "none", color: "var(--c-ink-3)", fontSize: 13, padding: "0 4px" }}>×</button>
          </span>
        ))}
        <button className="btn" style={btn} onClick={() => setView(base)}>Reset</button>
        <button className="btn" style={btn} onClick={exportCsv}>Export CSV</button>
      </div>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, color: "var(--c-ink)" }}>
          <caption style={{ textAlign: "left", fontSize: 12, color: "var(--c-ink-3)", paddingBottom: 6 }}>{caption} · {shown.length} row{shown.length === 1 ? "" : "s"}</caption>
          <thead>
            <tr>
              {visible.map((c) => {
                const on = view.sort.key === c.key;
                return (
                  <th key={c.key} aria-sort={on ? (view.sort.dir === "asc" ? "ascending" : "descending") : "none"} style={{ textAlign: c.num ? "right" : "left", padding: "6px 8px", borderBottom: "1px solid var(--c-border-strong)", whiteSpace: "nowrap" }}>
                    <button className="btn" onClick={() => sortBy(c.key)} style={{ background: "none", padding: 0, fontSize: 12, fontWeight: 600, color: on ? "var(--c-ink)" : "var(--c-ink-2)" }}>
                      {c.label} {on ? (view.sort.dir === "asc" ? "▲" : "▼") : ""}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {shown.slice(0, limit).map((r, i) => (
              <tr key={i} style={{ borderTop: "1px solid var(--c-border)" }}>
                {visible.map((c) => (
                  <td key={c.key} style={{ padding: "6px 8px", textAlign: c.num ? "right" : "left", fontVariantNumeric: "tabular-nums", whiteSpace: c.wrap ? "normal" : "nowrap" }}>
                    {c.format ? c.format(r[c.key], r) : (r[c.key] ?? "—")}
                  </td>
                ))}
              </tr>
            ))}
            {shown.length === 0 && <tr><td colSpan={visible.length} style={{ padding: 12, color: "var(--c-ink-3)" }}>No rows yet.</td></tr>}
          </tbody>
        </table>
      </div>
      {shown.length > limit && <button className="btn" style={{ ...btn, marginTop: 8 }} onClick={() => setLimit((l) => l + pageSize)}>Show {Math.min(pageSize, shown.length - limit)} more</button>}
    </div>
  );
}
