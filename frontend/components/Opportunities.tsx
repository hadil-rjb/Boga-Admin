"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Icon, { type IconKey } from "./Icon";
import { Button } from "./ui";
import Select from "./Select";
import { Pager } from "./table";
import { useFeedback } from "./feedback";
import { api } from "@/lib/api";
import { useData } from "@/lib/data";
import { findOpportunities, type OppKind, type Opportunity, type Where } from "@/lib/opportunities";
import { usePageQueries } from "@/lib/pageQueries";
import { fmtCtr, fmtN, fmtPos } from "@/lib/seo";

const KINDS: { k: OppKind; label: string; short: string; icon: IconKey; tone: string }[] = [
  { k: "striking", label: "Striking distance", short: "Near page 1", icon: "trendUp", tone: "bg-accent/10 text-accent" },
  { k: "ctr", label: "Low CTR", short: "Low CTR", icon: "eye", tone: "bg-[rgba(217,154,30,.14)] text-[#b7790f] dark:text-[#e0a83a]" },
  { k: "decay", label: "Declining", short: "Declining", icon: "trendDown", tone: "bg-negative-bg text-negative" },
  { k: "gap", label: "Content gaps", short: "Content gap", icon: "plus", tone: "bg-positive-bg text-positive" },
  { k: "cannibal", label: "Competing pages", short: "Competing", icon: "copy", tone: "bg-pill text-text-2" },
];
const KIND = Object.fromEntries(KINDS.map((x) => [x.k, x])) as Record<OppKind, (typeof KINDS)[0]>;
const SIZE = 8;
const WHERE: Record<Where, { label: string; tone: string }> = {
  article: { label: "Blog", tone: "bg-positive-bg text-positive" },
  case: { label: "Portfolio", tone: "bg-[rgba(99,102,241,.12)] text-[#5b5fd6] dark:text-[#a5a8ff]" },
  page: { label: "Page", tone: "bg-pill text-text-2" },
};

/** SEO opportunities from real Search Console data, each with its next step */
export default function Opportunities({ days }: { days: 28 | 90 }) {
  const { articles, gsc, user } = useData();
  const { toast } = useFeedback();
  const router = useRouter();
  const can = user.role === "admin" || user.role === "editor";
  const { data, loading, error, retry } = usePageQueries(days, gsc.connected);
  const [kind, setKind] = useState<OppKind | "">(""), [page, setPage] = useState(1), [busy, setBusy] = useState("");
  const [where, setWhere] = useState<Where | "">("");
  const [cases, setCases] = useState<{ slug: string; title: string }[]>([]);
  useEffect(() => { api<{ slug: string; title: string }[]>("/case-studies").then(setCases).catch(() => {}); }, []);
  const all = useMemo(() => {
    if (!data) return [];
    const host = (gsc.domain || "").split(".")[0];
    return findOpportunities(data, articles, { brand: ["ux boga", "uxboga", "boğa", host].filter(Boolean), cases });
  }, [data, articles, gsc.domain, cases]);
  const inWhere = (o: Opportunity) => !where || o.where === where || !!o.pages?.some((p) => p.where === where) || (!o.where && !o.pages && where === "article");
  const scoped = all.filter(inWhere);
  const list = kind ? scoped.filter((o) => o.kind === kind) : scoped;
  const count = (k: OppKind) => scoped.filter((o) => o.kind === k).length;
  /** Opens a page where it is edited: the article or case study editor, else the live page */
  const open = (w: Where, slug: string, url: string) => w === "article" ? router.push(`/blog/articles?edit=${encodeURIComponent(slug)}`) : w === "case" ? router.push(`/blog/portfolio?edit=${encodeURIComponent(slug)}`) : window.open(url, "_blank", "noopener");

  const edit = (slug: string, mode: "refresh" | "snippet", q?: string) => router.push(`/blog/articles?edit=${encodeURIComponent(slug)}&refresh=${mode}${q ? "&q=" + encodeURIComponent(q) : ""}`);
  const plan = async (o: Opportunity) => {
    setBusy(o.id);
    try {
      await api("/ai/ideas/generate", { method: "POST", body: { count: 2, focus: `Search Console content gap: “${o.query}” (${o.impressions} impressions, best position ${fmtPos(o.position)})`.slice(0, 200) } });
      toast("2 article ideas added to the Calendar");
    } catch (e: any) { toast(e.message); }
    setBusy("");
  };

  if (!gsc.connected) return <p className="px-5 py-10 text-center text-xs text-text-3">Connect Search Console in Settings to find opportunities in your real clicks, queries and pages.</p>;
  if (loading) return <div className="flex flex-col gap-2 p-4">{[0, 1, 2].map((i) => <div key={i} className="h-[92px] animate-pulse rounded-12 bg-pill" />)}</div>;
  if (error) return <div className="flex flex-col items-center gap-3 px-5 py-10 text-center text-xs text-text-3"><span>{error}</span><Button size="sm" onClick={retry}>Try again</Button></div>;

  return (
    <div className="flex flex-col gap-3 p-4 max-[700px]:p-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <div className="flex min-w-0 flex-1 flex-wrap gap-1.5" role="tablist" aria-label="Opportunity type">
          <Chip on={!kind} onClick={() => { setKind(""); setPage(1); }}>All <b className="font-semibold">{scoped.length}</b></Chip>
          {KINDS.filter((x) => count(x.k)).map((x) => <Chip key={x.k} on={kind === x.k} onClick={() => { setKind(x.k); setPage(1); }}><Icon k={x.icon} size={13} />{x.label} <b className="font-semibold">{count(x.k)}</b></Chip>)}
        </div>
        <Select aria-label="Section" value={where} onChange={(v) => { setWhere(v as Where | ""); setPage(1); }}>
          <option value="">Whole website</option>{(Object.keys(WHERE) as Where[]).map((w) => <option key={w} value={w}>{w === "page" ? "Other pages" : WHERE[w].label}</option>)}
        </Select>
        <span title={`From your Search Console data, ${data!.range.start} → ${data!.range.end}, compared with the ${days} days before. Estimated clicks use your own pages' CTR.`} className="flex size-8 cursor-help items-center justify-center rounded-full text-text-3 hover:bg-icon hover:text-text-1"><Icon k="info" size={16} /></span>
      </div>
      {!list.length && <p className="rounded-12 border border-dashed border-border px-4 py-8 text-center text-xs text-text-3">{all.length ? "Nothing of this type right now." : "No opportunity found in this period. Try 90 days for more data."}</p>}
      <ul className="flex flex-col divide-y divide-border-soft overflow-hidden rounded-12 border border-border-soft">
        {list.slice((page - 1) * SIZE, page * SIZE).map((o) => <Card key={o.id} o={o} can={can} busy={busy === o.id} onEdit={edit} onPlan={plan} onOpen={open} />)}
      </ul>
      <Pager total={list.length} page={page} onPage={setPage} size={SIZE} />
    </div>
  );
}

const Chip = ({ on, children, ...p }: { on: boolean; children: React.ReactNode; onClick: () => void; disabled?: boolean }) => (
  <button type="button" role="tab" aria-selected={on} {...p}
    className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs transition-colors disabled:cursor-default disabled:opacity-45 ${on ? "border-text-1 bg-text-1 text-surface" : "border-border text-text-2 hover:enabled:border-text-3 hover:enabled:text-text-1"}`}>{children}</button>
);

/** One short line: what to look at, the numbers that matter, the next step. The full explanation opens on click. */
function summary(o: Opportunity) {
  switch (o.kind) {
    case "striking": return <>Position <b>{fmtPos(o.position)}</b> for “{o.query}”</>;
    case "ctr": return <>CTR <b>{fmtCtr(o.ctr)}</b> · expected {fmtCtr(o.expectedCtr ?? 0)}</>;
    case "decay": return <>Clicks <b>{fmtN(o.prevClicks ?? 0)} → {fmtN(o.clicks)}</b></>;
    case "gap": return <>No page about it · best position <b>{fmtPos(o.position)}</b></>;
    case "cannibal": return <><b>{o.pages?.length}</b> pages compete</>;
  }
}

function Card({ o, can, busy, onEdit, onPlan, onOpen }: { o: Opportunity; can: boolean; busy: boolean; onEdit: (s: string, m: "refresh" | "snippet", q?: string) => void; onPlan: (o: Opportunity) => void; onOpen: (w: Where, slug: string, url: string) => void }) {
  const K = KIND[o.kind];
  const [open, setOpen] = useState(false);
  const head = o.kind === "gap" || o.kind === "cannibal" ? `“${o.query}”` : o.title;
  const btnLabel = o.action === "refresh" ? "Refresh" : o.action === "snippet" ? "Rewrite" : o.action === "idea" ? (busy ? "Planning…" : "Plan article") : o.where === "page" ? "View" : "Open";
  const btnIcon: IconKey = o.action === "idea" ? (busy ? "clock" : "calPlus") : o.action === "open" ? (o.where === "page" ? "ext" : "pen") : "sparkles";
  const act = () => o.action === "refresh" ? onEdit(o.slug!, "refresh", o.query) : o.action === "snippet" ? onEdit(o.slug!, "snippet") : o.action === "idea" ? onPlan(o) : onOpen(o.where!, o.slug!, o.page!);
  const showBtn = o.kind !== "cannibal" && (o.action === "open" || can);
  return (
    <li className="bg-surface">
      <div className="flex items-center gap-3 px-3.5 py-3 max-[560px]:flex-wrap">
        <span title={K.label} className={`flex size-8 shrink-0 items-center justify-center rounded-10 ${K.tone}`}><Icon k={K.icon} size={16} /></span>
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="min-w-0 flex-1 cursor-pointer text-left">
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate text-[13px] font-medium text-text-1">{head}</span>
            {o.where && <span className={`shrink-0 rounded-6 px-1.5 py-px text-[10px] font-medium ${WHERE[o.where].tone}`}>{WHERE[o.where].label}</span>}
          </span>
          <span className="mt-0.5 block truncate text-[12px] text-text-2 [&_b]:font-medium [&_b]:text-text-1">{summary(o)}</span>
        </button>
        <span className="flex shrink-0 items-center gap-3 text-right text-[11px] text-text-3 max-[700px]:hidden">
          <span><b className="block text-[13px] font-medium tabular-nums text-text-1">{fmtN(o.impressions)}</b>impr.</span>
          {o.estClicks ? <span><b className="block text-[13px] font-medium tabular-nums text-positive">+{fmtN(o.estClicks)}</b>clicks</span> : null}
        </span>
        {showBtn && <Button size="sm" disabled={busy} onClick={act} className="max-[560px]:ml-11"><Icon k={btnIcon} />{btnLabel}</Button>}
        <button type="button" onClick={() => setOpen(!open)} aria-label={open ? "Hide details" : "Show details"} className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-8 text-text-3 hover:bg-icon hover:text-text-1"><Icon k="chevD" size={16} className={`transition-transform ${open ? "rotate-180" : ""}`} /></button>
      </div>
      {open && (
        <div className="flex flex-col gap-2 px-3.5 pb-3.5 pl-[58px] max-[560px]:pl-3.5">
          <p className="text-xs leading-relaxed text-text-2">{o.why}</p>
          {o.pages && (
            <ul className="flex flex-col gap-1">
              {o.pages.map((p, i) => (
                <li key={p.slug}><button type="button" onClick={() => onOpen(p.where, p.slug, p.page)} className="flex w-full cursor-pointer items-center gap-2 rounded-8 bg-pill px-2.5 py-1.5 text-left text-xs hover:bg-icon">
                  <span className="min-w-0 flex-1 truncate text-text-1">{i === 0 && <b className="mr-1 font-semibold text-positive">Main</b>}<span className={`mr-1.5 rounded-[4px] px-1 py-px text-[9px] font-medium ${WHERE[p.where].tone}`}>{WHERE[p.where].label}</span>{p.title}</span>
                  <span className="shrink-0 text-text-3">{fmtN(p.impressions)} impr. · pos. {fmtPos(p.position)}</span>
                </button></li>
              ))}
            </ul>
          )}
        </div>
      )}
    </li>
  );
}
