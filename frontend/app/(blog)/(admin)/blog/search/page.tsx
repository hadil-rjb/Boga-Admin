"use client";
import Link from "next/link";
import { Suspense, useEffect, useMemo, useState } from "react";
import Select from "@/components/Select";
import { api } from "@/lib/api";
import { useRouter, useSearchParams } from "next/navigation";
import { Button, Tabs, btn } from "@/components/ui";
import Opportunities from "@/components/Opportunities";
import SearchPerformance from "@/components/SearchPerformance";
import EmptyState from "@/components/EmptyState";
import Icon from "@/components/Icon";
import { Pager, Sort, Sub, Table, TableCard, Td, Th, Ttl, cmp, pageCls } from "@/components/table";
import { useData, usePerf } from "@/lib/data";
import { fmtCtr, fmtN, fmtPos } from "@/lib/seo";
import type { Perf } from "@/lib/types";

const DAYS = [7, 28, 90];
const noHost = (u: string) => u.replace(/^https?:\/\/[^/]+/, "") || "/";
type Section = "Home" | "Blog" | "Portfolio" | "Page";
const SECTIONS: Section[] = ["Home", "Blog", "Portfolio", "Page"];
const sectionOf = (u: string): Section => { const p = noHost(u).split(/[?#]/)[0]; return p === "/" ? "Home" : /^\/blog(\/|$)/.test(p) ? "Blog" : /^\/portfolio(\/|$)/.test(p) ? "Portfolio" : "Page"; };
type Cmp = "" | "prev" | "year";
/** Difference shown under a value in compare mode; for position, going down is the improvement */
function Diff({ cur, prev, kind }: { cur: number; prev: number | undefined; kind: "n" | "ctr" | "pos" }) {
  if (prev === undefined) return <span className="block text-[10px] text-text-3">new</span>;
  const d = kind === "pos" ? prev - cur : cur - prev;
  if (kind === "pos" && (!cur || !prev)) return <span className="block text-[10px] text-text-3">—</span>;
  const t = kind === "ctr" ? `${Math.abs(d * 100).toFixed(2)} pp` : kind === "pos" ? Math.abs(d).toFixed(1) : fmtN(Math.abs(d));
  const zero = Math.abs(d) < (kind === "ctr" ? 0.00005 : kind === "pos" ? 0.05 : 0.5);
  return <span className={`block text-[10px] font-medium ${zero ? "text-text-3" : d > 0 ? "text-positive" : "text-negative"}`}>{zero ? "=" : `${d > 0 ? "+" : "−"}${t}`}</span>;
}
const TAG: Record<Section, string> = { Home: "bg-accent/[.08] text-accent", Blog: "bg-positive-bg text-positive", Portfolio: "bg-[rgba(99,102,241,.12)] text-[#5b5fd6] dark:text-[#a5a8ff]", Page: "bg-pill text-text-2" };

export default function Page() { return <Suspense><SearchPage /></Suspense>; }

function SearchPage() {
  const { gsc, articles } = useData();
  const router = useRouter();
  const sp = useSearchParams();
  const [days, setDays] = useState(28), [kind, setKind] = useState(sp.get("tab") === "opportunities" ? 2 : 0), [page, setPage] = useState(1);
  const [sort, setSort] = useState<Sort>({ k: "clicks", d: -1 });
  const { data: base, loading, error, retry } = usePerf(days);
  const [cmpMode, setCmpMode] = useState<Cmp>("");
  const [cp, setCp] = useState<Perf | null>(null), [cmpBusy, setCmpBusy] = useState(false);
  useEffect(() => {
    if (!cmpMode || !gsc.connected) return;
    let off = false; setCmpBusy(true);
    api<Perf>(`/gsc/performance?days=${days}&compare=${cmpMode}`).then((r) => !off && setCp(r)).catch(() => !off && setCmpMode("")).finally(() => !off && setCmpBusy(false));
    return () => { off = true; };
  }, [cmpMode, days, gsc.connected]);
  const p = cmpMode && cp?.compare?.mode === cmpMode && cp.range.days === days ? cp : base;
  const C = p?.compare;
  const pages = kind === 1;
  const [cases, setCases] = useState<{ slug: string; title: string }[]>([]);
  const [sec, setSec] = useState("");
  useEffect(() => { api<{ slug: string; title: string }[]>("/case-studies").then(setCases).catch(() => {}); }, []);
  const seg = (u: string) => noHost(u).split(/[?#]/)[0].replace(/\/$/, "").split("/").pop() || "";
  const art = (u: string) => (sectionOf(u) === "Blog" ? articles.find((a) => a.slug === seg(u)) : undefined);
  const cs = (u: string) => (sectionOf(u) === "Portfolio" ? cases.find((c) => c.slug === seg(u)) : undefined);
  const open = (r: { k: string; a?: { slug: string }; c?: { slug: string } }) => r.a ? router.push(`/blog/articles?edit=${encodeURIComponent(r.a.slug)}`) : r.c ? router.push(`/blog/portfolio?edit=${encodeURIComponent(r.c.slug)}`) : window.open(r.k, "_blank", "noopener");
  const rows = useMemo(() => {
    const prev = new Map(((pages ? C?.pages : C?.queries) || []).map((x) => [x.key, x]));
    const r = ((pages ? p?.pages : p?.queries) || []).map((x) => ({ k: x.key, clicks: x.clicks, imp: x.impressions, ctr: x.ctr, pos: x.position, pv: prev.get(x.key), a: pages ? art(x.key) : undefined, c: pages ? cs(x.key) : undefined, s: pages ? sectionOf(x.key) : undefined }))
      .filter((x) => !pages || !sec || x.s === sec);
    const key = (x: (typeof r)[0]) => (sort.k === "k" ? (pages ? x.a?.title || x.c?.title || noHost(x.k) : x.k) : (x as any)[sort.k]);
    return r.sort((a, b) => cmp(key(a), key(b), sort.d) || b.imp - a.imp || b.clicks - a.clicks);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p, pages, sort, articles, cases, sec]);
  const exportCsv = () => {
    if (!p) return;
    const q = (v: unknown) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
    const head = ["Type", "Query or page", "Clicks", "Impressions", "CTR", "Position"];
    const body = [...p.queries.map((x) => ["Query", x.key, x.clicks, x.impressions, x.ctr, x.position]), ...p.pages.map((x) => ["Page", x.key, x.clicks, x.impressions, x.ctr, x.position])];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([[head, ...body].map((r) => r.map(q).join(",")).join("\n")], { type: "text/csv" }));
    a.download = `search-console-${days}d.csv`; a.click();
  };
  const onSort = (k: string) => { setSort((s) => (s.k === k ? { k, d: -s.d } : { k, d: k === "k" || k === "pos" ? 1 : -1 })); setPage(1); };
  const th = (k: string, label: string, cls = "", num = false) => <Th k={k} label={label} sort={sort} onSort={onSort} cls={cls} num={num} />;
  return (
    <div className={pageCls}>
      {!gsc.connected ? (
        <div className="rounded-16 border border-border bg-surface p-6">
          <EmptyState icon="search" title="Connect Search Console" text="See the clicks, impressions, queries and pages of your website on Google.">
            <Link href="/blog/settings?s=gsc" className={btn("primary")}>Connect Search Console</Link>
          </EmptyState>
        </div>
      ) : <>
      <div className="flex items-center justify-between gap-2">
        <div className="w-[300px] min-w-0 max-sm:flex-1"><Tabs items={DAYS.map((d) => d === 90 ? "3 months" : d + " days")} active={DAYS.indexOf(days)} onChange={(i) => { setDays(DAYS[i]); setPage(1); }} /></div>
        <div className="flex items-center gap-2">
          <Select aria-label="Compare" className={cmpMode ? "!border-accent" : ""} value={cmpMode} onChange={(v) => { setCmpMode(v as Cmp); setPage(1); }}>
            <option value="">{cmpBusy ? "Comparing…" : "Compare"}</option>
            <option value="prev">vs previous period</option>
            <option value="year">vs same period last year</option>
          </Select>
          {cmpMode && <button type="button" aria-label="Stop comparing" onClick={() => setCmpMode("")} className={btn("ghost", "icon")}><Icon k="x" /></button>}
          {p && <Button onClick={exportCsv} aria-label="Export CSV"><Icon k="download" /><span className="max-sm:hidden">Export CSV</span></Button>}
        </div>
      </div>
      {p ? <SearchPerformance p={p} />
        : error ? <div className="rounded-16 border border-border bg-surface p-6"><EmptyState icon="alert" tone="bad" title="Couldn’t load Search Console" text={error}><Button onClick={retry}>Try again</Button></EmptyState></div>
        : <div className="h-[330px] animate-pulse rounded-16 border border-border bg-pill/60" aria-busy={loading} />}
      <TableCard head={<>
        <div className="w-[360px] max-w-full"><Tabs items={["Queries", "Pages", "Opportunities"]} active={kind} onChange={(i) => { setKind(i); setPage(1); router.replace(i === 2 ? "/blog/search?tab=opportunities" : "/blog/search", { scroll: false }); }} /></div>
        {pages && <Select value={sec} onChange={(v) => { setSec(v); setPage(1); }}><option value="">All sections</option>{SECTIONS.map((x) => <option key={x} value={x}>{x === "Page" ? "Other pages" : x}</option>)}</Select>}
      </>}>
        {kind === 2 ? <Opportunities days={days === 90 ? 90 : 28} /> : <>
        {(
          <Table>
            <thead><tr>{th("k", pages ? "Page" : "Query")}{th("clicks", "Clicks", "", true)}{th("imp", "Impr.", "max-[640px]:hidden", true)}{th("ctr", "CTR", "max-[640px]:hidden", true)}{th("pos", "Position", "", true)}</tr></thead>
            <tbody>
              {rows.slice((page - 1) * 10, page * 10).map((r) => (
                <tr key={r.k} onClick={() => pages && open(r)} title={pages ? (r.a ? "Open the article" : r.c ? "Open the case study" : "Open the page on the website") : undefined} className={pages ? "cursor-pointer [&:hover>td]:bg-icon" : ""}>
                  <Td>{pages ? (
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className={`w-[68px] shrink-0 rounded-6 py-1 text-center text-[10px] font-medium ${TAG[r.s!]}`}>{r.s}</span>
                      <div className="min-w-0"><Ttl>{r.a?.title || r.c?.title || noHost(r.k)}</Ttl>{(r.a || r.c) && <Sub>{noHost(r.k)}</Sub>}</div>
                    </div>
                  ) : <Ttl>{r.k}</Ttl>}</Td>
                  <Td num>{fmtN(r.clicks)}{C && <Diff cur={r.clicks} prev={r.pv?.clicks} kind="n" />}</Td>
                  <Td num cls="max-[640px]:hidden">{fmtN(r.imp)}{C && <Diff cur={r.imp} prev={r.pv?.impressions} kind="n" />}</Td>
                  <Td num cls="max-[640px]:hidden">{fmtCtr(r.ctr)}{C && <Diff cur={r.ctr} prev={r.pv?.ctr} kind="ctr" />}</Td>
                  <Td num>{fmtPos(r.pos)}{C && <Diff cur={r.pos} prev={r.pv?.position} kind="pos" />}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        <Pager total={rows.length} page={page} onPage={setPage} />
        </>}
      </TableCard>
      </>}
    </div>
  );
}
