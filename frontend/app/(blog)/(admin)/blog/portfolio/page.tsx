"use client";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Select from "@/components/Select";
import Icon from "@/components/Icon";
import CaseStudyDrawer from "@/components/CaseStudyDrawer";
import ImportPortfolioDialog from "@/components/ImportPortfolioDialog";
import FramerPullDialog from "@/components/FramerPullDialog";
import { PillBtn } from "@/components/ui";
import { Pager, Sort, StatusBadge, Sub, Table, TableCard, Td, Th, cmp, fieldCls, pageCls } from "@/components/table";
import { api } from "@/lib/api";
import { useData } from "@/lib/data";
import { dateOf, exportPortfolioCsv, type CaseStudy } from "@/lib/portfolio";

const SL: Record<string, string> = { title: "Project", scope: "Services", sector: "Sector", year: "Year", status: "Status", date: "Date" };
const TXT = ["title", "scope", "sector", "status"];
const chips = (s = "") => s.split(",").map((x) => x.trim()).filter(Boolean);
const fd = (d: string) => (d ? new Date(d + "T00:00:00").toLocaleDateString("en", { month: "short", day: "2-digit", year: "numeric" }) : "—");

function Portfolio() {
  const { user } = useData();
  const can = user.role === "admin" || user.role === "editor";
  const router = useRouter();
  const sp = useSearchParams();
  const [items, setItems] = useState<CaseStudy[] | null>(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState(""), [st, setSt] = useState(""), [sector, setSector] = useState("");
  const [sort, setSort] = useState<Sort>({ k: "date", d: -1 });
  const [page, setPage] = useState(1);
  const [importing, setImporting] = useState(false), [pulling, setPulling] = useState(false);
  const edit = sp.get("edit"), isNew = sp.get("new") === "1";

  const load = useCallback(async () => { try { setItems(await api<CaseStudy[]>("/case-studies")); setErr(""); } catch (e: any) { setErr(e.message); } }, []);
  useEffect(() => { load(); }, [load]);

  const A = items || [];
  const sectors = useMemo(() => [...new Set(A.map((c) => c.data.Sectors?.trim()).filter(Boolean))].sort(), [A]);
  const list = useMemo(() => {
    const K: Record<string, (c: CaseStudy) => any> = { title: (c) => c.data["Project Title"], scope: (c) => c.data.Scope, sector: (c) => c.data.Sectors, year: (c) => c.data.Year, status: (c) => c.status, date: (c) => dateOf(c.data.Date) };
    const s = q.toLowerCase();
    return A.filter((c) => (!s || [c.slug, c.data["Project Title"], c.data["Brand Name"], c.data.Scope].join(" ").toLowerCase().includes(s)) && (!st || c.status === st) && (!sector || c.data.Sectors?.trim() === sector))
      .sort((a, b) => cmp(K[sort.k](a), K[sort.k](b), sort.d) || a.slug.localeCompare(b.slug));
  }, [A, q, st, sector, sort]);
  const rows = list.slice((page - 1) * 10, page * 10);
  const onSort = (k: string) => { setSort((s) => (s.k === k ? { k, d: -s.d } : { k, d: TXT.includes(k) ? 1 : -1 })); setPage(1); };
  const th = (k: string, cls = "") => <Th k={k} label={SL[k]} sort={sort} onSort={onSort} cls={cls} />;
  const current = edit ? A.find((c) => c.slug === edit) : null;

  return (
    <div className={pageCls}>
      <div className="flex flex-wrap items-center gap-2">
        <input className={`${fieldCls} min-w-[200px] flex-1`} placeholder="Search case studies…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <Select value={st} onChange={(v) => { setSt(v); setPage(1); }}><option value="">All statuses</option><option>Live</option><option>Draft</option></Select>
        <Select value={sector} onChange={(v) => { setSector(v); setPage(1); }}><option value="">All sectors</option>{sectors.map((s) => <option key={s}>{s}</option>)}</Select>
        {can && <PillBtn onClick={() => setPulling(true)}><Icon k="download" />Get from Framer</PillBtn>}
        {can && <PillBtn onClick={() => setImporting(true)}><Icon k="upload" />Import</PillBtn>}
        <PillBtn onClick={() => exportPortfolioCsv(list)} disabled={!list.length}><Icon k="download" />Export CSV</PillBtn>
      </div>
      <TableCard head={<span className="text-xs text-text-3">{items ? `${list.length} case stud${list.length === 1 ? "y" : "ies"} · sorted by ${SL[sort.k]} ${sort.d > 0 ? "↑" : "↓"}` : "Loading…"}</span>}>
        <Table>
          <thead><tr>{th("title")}{th("scope", "max-[1100px]:hidden")}{th("sector", "max-[1500px]:hidden")}{th("year", "max-[640px]:hidden")}{th("status")}{th("date", "max-[900px]:hidden")}</tr></thead>
          <tbody>
            {rows.map((c) => {
              const sc = chips(c.data.Scope);
              return (
                <tr key={c.slug} onClick={() => router.push(`/blog/portfolio?edit=${encodeURIComponent(c.slug)}`)} className="group cursor-pointer [&:hover>td]:bg-icon">
                  <Td cls="!py-3.5">
                    <div className="flex min-w-0 items-center gap-3.5">
                      <div className="aspect-[2.2/1] w-[110px] shrink-0 overflow-hidden rounded-8 bg-pill ring-1 ring-border-soft max-[700px]:w-[88px]">
                        {c.data.Cover ? <img src={c.data.Cover} alt="" loading="lazy" className="size-full object-contain" /> : <span className="grid size-full place-items-center font-jakarta text-base font-semibold text-text-3">{(c.data["Brand Name"] || c.data["Project Title"] || "?")[0]}</span>}
                      </div>
                      <div className="min-w-0">
                        <div className="max-w-[min(360px,36vw)] truncate text-sm font-medium text-text-1">{(c.data["Project Title"] || c.slug).split("|").slice(1).join("|").trim() || c.data["Project Title"] || c.slug}</div>
                        <div className="mt-1.5 flex min-w-0 items-center gap-2 text-[12px] text-text-2">
                          {c.data["Brand Logo"] && <span title={c.data["Brand Name"]} className="flex h-6 shrink-0 items-center rounded-6 bg-white px-1.5 ring-1 ring-black/5"><img src={c.data["Brand Logo"]} alt="" className="h-3.5 w-auto max-w-[64px] object-contain" /></span>}
                          {!c.data["Brand Logo"] && <span className="truncate font-medium text-text-1/80">{c.data["Brand Name"] || "—"}</span>}
                          <span className="truncate text-text-3">/{c.slug}</span>
                        </div>
                      </div>
                    </div>
                  </Td>
                  <Td cls="max-[1100px]:hidden">
                    <div title={sc.join(", ")} className="flex max-w-[240px] items-center gap-1.5">{sc[0] ? <span className="truncate whitespace-nowrap rounded-full bg-pill px-2.5 py-1 text-[11px] text-text-2">{sc[0]}</span> : "—"}{sc.length > 1 && <span className="shrink-0 rounded-full border border-border-soft px-2 py-[3px] text-[11px] text-text-3">+{sc.length - 1}</span>}</div>
                  </Td>
                  <Td cls="max-[1500px]:hidden"><span className="line-clamp-2 max-w-[180px] text-[12px] leading-snug">{c.data.Sectors || "—"}</span></Td>
                  <Td cls="max-[640px]:hidden whitespace-nowrap tabular-nums">{c.data.Year || "—"}</Td>
                  <Td><StatusBadge s={c.status} /></Td>
                  <Td cls="max-[900px]:hidden whitespace-nowrap tabular-nums">{fd(dateOf(c.data.Date))}</Td>
                </tr>
              );
            })}
            {items && !rows.length && <tr><td colSpan={6} className="p-8 text-center text-[13px] text-text-3">{A.length ? "No case studies match." : <>No case studies yet.{can && <> <button className="cursor-pointer text-accent" onClick={() => setPulling(true)}>Get them from Framer</button>, <button className="cursor-pointer text-accent" onClick={() => setImporting(true)}>import a CSV</button> or add one with New Case Study.</>}</>}</td></tr>}
            {err && <tr><td colSpan={6} className="p-8 text-center text-[13px] text-negative">{err}</td></tr>}
          </tbody>
        </Table>
        <Pager total={list.length} page={page} onPage={setPage} />
      </TableCard>
      {pulling && <FramerPullDialog portfolio onDone={load} onClose={() => setPulling(false)} />}
      {importing && <ImportPortfolioDialog existing={A} onClose={() => setImporting(false)} onDone={load} />}
      {items && (isNew || current) && <CaseStudyDrawer key={edit || "new"} item={current || null} all={A} can={can} onClose={() => router.replace("/blog/portfolio")} onSaved={load} />}
    </div>
  );
}
export default function Page() { return <Suspense><Portfolio /></Suspense>; }
