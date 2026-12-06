"use client";
import { useMemo, useRef, useState } from "react";
import Icon, { type IconKey } from "./Icon";
import { calcDelta, calcPp, ds, fmtCtr, fmtN, fmtPos, type Delta } from "@/lib/seo";
import type { Perf } from "@/lib/types";

type M = "clicks" | "impressions" | "ctr" | "position";
type Pt = { key: string; clicks: number; impressions: number; ctr: number; position: number };
const METRICS: { k: M; label: string; icon: IconKey; color: string; fmt: (x: number) => string }[] = [
  { k: "clicks", label: "Total clicks", icon: "arrowUR", color: "var(--accent)", fmt: fmtN },
  { k: "impressions", label: "Impressions", icon: "eye", color: "#6366f1", fmt: fmtN },
  { k: "ctr", label: "Average CTR", icon: "chart", color: "#0ea5a4", fmt: fmtCtr },
  { k: "position", label: "Average position", icon: "trendUp", color: "#d99a1e", fmt: fmtPos },
];
const TONE = { pos: "bg-positive-bg text-positive", neg: "bg-negative-bg text-negative", flat: "bg-pill text-text-2" };

/** Every day of the range (Search Console leaves out days with no data) */
function fill(range: { start: string; end: string }, series: Perf["series"]): Pt[] {
  const m = new Map(series.map((x) => [x.key, x])), out: Pt[] = [];
  const e = new Date(range.end + "T00:00:00");
  for (const d = new Date(range.start + "T00:00:00"); d <= e; d.setDate(d.getDate() + 1)) {
    const r = m.get(ds(d));
    out.push({ key: ds(d), clicks: r?.clicks || 0, impressions: r?.impressions || 0, ctr: r?.ctr || 0, position: r?.position || 0 });
  }
  return out;
}

/** KPI cards (click one to chart it) and the day-by-day chart */
export default function SearchPerformance({ p }: { p: Perf }) {
  const [m, setM] = useState<M>("clicks");
  const pts = useMemo(() => fill(p.range, p.series), [p]);
  const C = p.compare;
  const cpts = useMemo(() => (C ? fill(C.range, C.series) : null), [C]);
  const t = p.totals, pv = C ? C.totals : p.previous;
  const ctr = t.impressions ? t.clicks / t.impressions : 0, pCtr = pv.impressions ? pv.clicks / pv.impressions : 0;
  const val: Record<M, number> = { clicks: t.clicks, impressions: t.impressions, ctr, position: t.position };
  const cval: Record<M, number> | null = C ? { clicks: pv.clicks, impressions: pv.impressions, ctr: pCtr, position: C.totals.position } : null;
  // position: lower is better
  const posD = C && t.position && C.totals.position ? (() => { const d = C.totals.position - t.position; return Math.abs(d) < 0.05 ? { text: "0", tone: "flat" as const, up: null } : { text: `${d > 0 ? "+" : "−"}${Math.abs(d).toFixed(1)}`, tone: d > 0 ? ("pos" as const) : ("neg" as const), up: d > 0 }; })() : null;
  const delta: Record<M, Delta | null> = { clicks: calcDelta(t.clicks, pv.clicks), impressions: calcDelta(t.impressions, pv.impressions), ctr: calcPp(ctr, pCtr), position: posD };
  const vs = C ? (C.mode === "year" ? "same period last year" : "previous period") : `previous ${p.range.days} days`;
  const M_ = METRICS.find((x) => x.k === m)!;

  return (
    <div className="overflow-hidden rounded-16 border border-border bg-surface">
      <div className="grid grid-cols-4 border-b border-border-soft max-[900px]:grid-cols-2">
        {METRICS.map((x, i) => {
          const on = m === x.k, d = delta[x.k];
          return (
            <button key={x.k} type="button" onClick={() => setM(x.k)} aria-pressed={on}
              className={`relative flex cursor-pointer flex-col gap-3 px-5 py-4 text-left transition-colors max-[700px]:px-4 ${i ? "border-l border-border-soft max-[900px]:[&:nth-child(3)]:border-l-0" : ""} max-[900px]:[&:nth-child(-n+2)]:border-b max-[900px]:[&:nth-child(-n+2)]:border-border-soft ${on ? "bg-icon" : "hover:bg-icon/60"}`}>
              <span className="flex items-center gap-2 text-[13px] text-text-2">
                <span className="flex size-6 items-center justify-center rounded-8" style={{ background: `color-mix(in srgb, ${x.color} 14%, transparent)`, color: x.color }}><Icon k={x.icon} size={14} /></span>
                {x.label}
              </span>
              <span className="flex flex-wrap items-end justify-between gap-2">
                <b className="font-jakarta text-[26px] font-semibold leading-none tracking-[-0.02em] tabular-nums max-sm:text-[22px]">{x.fmt(val[x.k])}</b>
                {d && <span title={`Compared with the ${vs}`} className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${TONE[d.tone]}`}>{d.up !== null && <Icon k={d.up ? "trendUp" : "trendDown"} size={12} />}{d.text}</span>}
              </span>
              {cval && <span className="-mt-1.5 text-[11px] text-text-3">vs <b className="font-medium tabular-nums text-text-2">{x.fmt(cval[x.k])}</b></span>}
              {on && <i aria-hidden className="absolute inset-x-0 bottom-0 h-[3px]" style={{ background: x.color }} />}
            </button>
          );
        })}
      </div>
      <Chart pts={pts} cpts={cpts} m={m} color={M_.color} fmt={M_.fmt} label={M_.label} />
      {C && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 px-5 pb-4 text-[11px] text-text-2 max-[700px]:px-3">
          <span className="flex items-center gap-1.5"><i className="h-0.5 w-4 rounded-full" style={{ background: M_.color }} />{fr(p.range)}</span>
          <span className="flex items-center gap-1.5"><i className="w-4 border-t-2 border-dashed" style={{ borderColor: M_.color, opacity: 0.55 }} />{fr(C.range)}</span>
        </div>
      )}
    </div>
  );
}

const fr = (r: { start: string; end: string }) => { const f = (k: string) => new Date(k + "T00:00:00").toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric" }); return `${f(r.start)} – ${f(r.end)}`; };
const W = 1000, H = 220, PL = 44, PR = 12, PT = 14, PB = 26;
function Chart({ pts, cpts, m, color, fmt, label }: { pts: Pt[]; cpts: Pt[] | null; m: M; color: string; fmt: (x: number) => string; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [hi, setHi] = useState<number | null>(null);
  const inv = m === "position"; // position 1 is best: drawn at the top, like Search Console
  const g = useMemo(() => {
    const v = pts.map((x) => x[m]), cv = (cpts ?? []).slice(0, pts.length).map((x) => x[m]);
    const has = [...v, ...cv].filter((x) => x > 0);
    let lo = inv ? Math.min(...(has.length ? has : [1])) : 0, hi_ = Math.max(...v, ...cv, 0);
    if (m === "clicks" || m === "impressions") hi_ = Math.max(2, Math.ceil(hi_ / 2) * 2); // whole-number middle line
    if (hi_ === lo) hi_ = lo + (m === "ctr" ? 0.01 : 1);
    const X = (i: number) => PL + (pts.length > 1 ? (i * (W - PL - PR)) / (pts.length - 1) : (W - PL - PR) / 2);
    const Y = (x: number) => { const f = (x - lo) / (hi_ - lo); return PT + (inv ? f : 1 - f) * (H - PT - PB); };
    // position 0 = no impressions that day: no point
    const line = (vals: number[]) => { let d = "", f = -1, l = -1; vals.forEach((x, i) => { if (inv && !(x > 0)) return; d += `${f < 0 ? "M" : " L"}${X(i).toFixed(1)},${Y(x).toFixed(1)}`; if (f < 0) f = i; l = i; }); return { d, f, l }; };
    const { d, f: first, l: last } = line(v), cd = cv.length ? line(cv).d : "";
    const ticks = [0, 0.5, 1].map((f) => lo + f * (hi_ - lo));
    return { d, cd, X, Y, ticks, first, last, v };
  }, [pts, cpts, m, inv]);
  const n = pts.length, step = Math.max(1, Math.ceil(n / 6));
  const fd = (k: string, o: Intl.DateTimeFormatOptions) => new Date(k + "T00:00:00").toLocaleDateString("en", o);
  const move = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * W;
    setHi(Math.max(0, Math.min(n - 1, Math.round(((x - PL) / (W - PL - PR)) * (n - 1)))));
  };
  const i = hi, p = i !== null ? pts[i] : null, cp = i !== null && cpts ? cpts[i] : null, px = i !== null ? (g.X(i) / W) * 100 : 0;
  const total = m === "clicks" || m === "impressions" ? pts.reduce((s, x) => s + x[m], 0) : null;

  return (
    <div className="px-5 pb-4 pt-4 max-[700px]:px-3">
      <div ref={box} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHi(null)} role="img" aria-label={`${label} per day${total !== null ? `, ${fmt(total)} in total` : ""}. Hover to see each day.`} className="relative h-[220px] cursor-crosshair touch-pan-y max-sm:h-[180px]">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden className="size-full overflow-visible">
          <defs><linearGradient id="sp-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity=".22" /><stop offset="100%" stopColor={color} stopOpacity="0" /></linearGradient></defs>
          {g.ticks.map((t, k) => <line key={k} x1={PL} x2={W - PR} y1={g.Y(t)} y2={g.Y(t)} stroke="currentColor" className="text-border-soft" strokeDasharray={k ? "3 4" : undefined} vectorEffect="non-scaling-stroke" />)}
          {g.first >= 0 && !inv && <path d={`${g.d} L${g.X(g.last)},${H - PB} L${g.X(g.first)},${H - PB} Z`} fill="url(#sp-fill)" />}
          {g.cd && <path d={g.cd} fill="none" stroke={color} strokeOpacity={0.5} strokeWidth={1.8} strokeDasharray="5 5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />}
          {g.first >= 0 && <path d={g.d} fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />}
        </svg>
        {/* axis labels in HTML so they keep their size when the SVG stretches */}
        {g.ticks.map((t, k) => <span key={k} className="pointer-events-none absolute left-0 -translate-y-1/2 text-[10px] tabular-nums text-text-3" style={{ top: `${(g.Y(t) / H) * 100}%` }}>{fmt(t)}</span>)}
        {pts.map((x, k) => (k % step === 0 || k === n - 1) && (k === n - 1 || n - 1 - k >= step / 2) ? <span key={x.key} className="pointer-events-none absolute bottom-0 -translate-x-1/2 whitespace-nowrap text-[10px] text-text-3" style={{ left: `${(g.X(k) / W) * 100}%` }}>{fd(x.key, { month: "short", day: "numeric" })}</span> : null)}
        {p && (
          <>
            <i aria-hidden className="pointer-events-none absolute w-px bg-text-3/40" style={{ left: `${px}%`, top: `${(PT / H) * 100}%`, bottom: `${(PB / H) * 100}%` }} />
            {(!inv || p.position > 0) && <i aria-hidden className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-surface" style={{ left: `${px}%`, top: `${(g.Y(p[m]) / H) * 100}%`, background: color }} />}
            <div role="tooltip" className={`pointer-events-none absolute top-0 z-20 w-max min-w-[150px] rounded-10 border border-border bg-surface px-3 py-2 text-xs text-text-1 shadow-[0_8px_24px_rgba(0,0,0,.2)] ${px < 20 ? "left-[44px]" : px > 80 ? "right-0" : "-translate-x-1/2"}`} style={px < 20 || px > 80 ? undefined : { left: `${px}%` }}>
              <b className="block font-semibold">{cp ? label : fd(p.key, { weekday: "short", month: "short", day: "numeric", year: "numeric" })}</b>
              {cp ? [p, cp].map((d, k) => (
                <span key={k} className={`mt-1 flex items-center gap-2 ${k ? "text-text-2" : "font-medium"}`}>
                  <i className={`w-3 ${k ? "border-t-2 border-dashed" : "h-0.5 rounded-full"}`} style={k ? { borderColor: color, opacity: 0.55 } : { background: color }} />
                  {fd(d.key, { month: "short", day: "numeric", year: "numeric" })}
                  <b className="ml-auto pl-4 font-semibold tabular-nums text-text-1">{m === "position" && !d.position ? "—" : fmt(d[m])}</b>
                </span>
              )) : METRICS.map((x) => <span key={x.k} className={`mt-1 flex items-center gap-2 ${x.k === m ? "font-medium" : "text-text-2"}`}><i className="size-2 rounded-full" style={{ background: x.color }} />{({ clicks: "Clicks", impressions: "Impressions", ctr: "CTR", position: "Position" } as Record<M, string>)[x.k]}<b className="ml-auto pl-4 font-semibold tabular-nums text-text-1">{x.k === "position" && !p.position ? "—" : x.fmt(p[x.k])}</b></span>)}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
