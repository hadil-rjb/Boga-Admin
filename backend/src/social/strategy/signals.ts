import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { dayEvents } from "../calendar/feeds";
import { news } from "../markets/markets";
import type { SignalPack } from "./prompts";
import { topicsFor } from "./topics";

/* The shared .mjs modules load the way footage/shared.ts loads its own (tsc would turn a plain import() into require()) */
const nativeImport = new Function("p", "return import(p)") as (p: string) => Promise<any>;
async function importEsm(href: string): Promise<any> {
  try { return await nativeImport(href); } catch (e: any) {
    if (!/dynamic import callback/i.test(String(e?.message))) throw e;
    return import(/* @vite-ignore */ href);
  }
}
let shared: Promise<{ model: any; occasions: any }> | null = null;
export const loadShared = () => (shared ||= Promise.all(["strategy-model.mjs", "occasions.mjs"].map((n) => importEsm(pathToFileURL(join(__dirname, "shared", n)).href)))
  .then(([model, occasions]) => ({ model, occasions })));

export type SignalDeps = { news: typeof news; dayEvents: typeof dayEvents };
export const defaultDeps: SignalDeps = { news, dayEvents };

export type SignalInput = {
  brand: any;
  contents: any[];
  proposals: any[];
  rejected: { title: string; reason?: string; decidedAt?: string }[];
  from: string; to: string; today: string; tz: string;
};

const NEWS_FROM = ["cnbc", "fxstreet", "marketwatch", "google"] as const;
const MAX_HEADLINES = 40, NEWS_DAYS = 7, EVENT_DAYS = 14, RECENT_DAYS = 60, REJECTED_DAYS = 90;
const ARABIC = /^ar|arabic|عرب/i;
const str = (v: unknown) => (typeof v === "string" ? v : "");

const shift = (d: string, n: number) => new Date(Date.parse(d + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);

/** Everything the strategist is told: brand, strategy, news, calendar events, occasions, recent and rejected work, open slots and pillar gaps. A source that fails is named in `skipped`, never fatal. */
export async function gatherSignals(input: SignalInput, deps: SignalDeps = defaultDeps): Promise<SignalPack> {
  const { brand, contents, proposals, rejected, from, to, today, tz } = input;
  const { model, occasions } = await loadShared();
  const b = brand || {};
  const strategy = model.normalizeStrategy(b.strategy, b);
  const lang: "ar" | "en" = ARABIC.test(str(b.lang)) ? "ar" : "en";
  const topics = topicsFor(b, lang); // the brand's own, else suggested from its industry, so the feeds stay on topic
  const skipped: string[] = [];

  const newsSince = shift(today, -NEWS_DAYS);
  // the news feeds and the economic calendar are slow (seconds each): fetch them all at the same time
  const last = to < shift(today, EVENT_DAYS) ? to : shift(today, EVENT_DAYS);
  const days: string[] = [];
  for (let d = from; d <= last; d = shift(d, 1)) days.push(d);
  let calendarFailed = false;
  const [feeds, perDay] = await Promise.all([
    Promise.all(NEWS_FROM.map(async (src) => {
      try {
        const r = await deps.news(src, src === "google" ? topics.join(" OR ") : "", lang, MAX_HEADLINES, topics);
        return r.items;
      } catch { skipped.push(`news:${src}`); return []; }
    })),
    Promise.all(days.map(async (d) => {
      try { return (await deps.dayEvents(d, tz, strategy.countries)).events.map((e) => ({ title: e.title, country: e.country, impact: e.impact, date: d })); }
      catch { calendarFailed = true; return []; }
    })),
  ]);
  const seen = new Set<string>();
  const headlines = feeds.flat()
    .filter((i) => i && i.title && String(i.at || "").slice(0, 10) >= newsSince)
    .sort((a, c) => String(c.at).localeCompare(String(a.at)))
    .filter((i) => { const k = i.title.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; })
    .slice(0, MAX_HEADLINES)
    .map((i) => ({ title: i.title, source: i.source || "", url: i.url || "", date: String(i.at).slice(0, 10) }));

  if (calendarFailed) skipped.push("calendar");
  const events = perDay.flat().filter((e) => e.impact === "high" || e.impact === "medium");

  const occ = occasions.occasionsIn(from, to, occasions.brandGroups(b), { fintech: occasions.isFintech(b) })
    .map((o: any) => ({ name: o.name, date: o.date }));

  const pillarName = new Map<string, string>((strategy.pillars as any[]).map((p) => [p.id, p.name]));
  const lo = shift(today, -RECENT_DAYS), hi = shift(today, RECENT_DAYS);
  const recent = (contents || [])
    .filter((c) => c && c.title && /^\d{4}-\d{2}-\d{2}$/.test(str(c.date)) && c.date >= lo && c.date <= hi)
    .map((c) => ({ title: String(c.title), pillar: c.pillar ? pillarName.get(c.pillar) || String(c.pillar) : undefined, date: c.date as string }));

  const rejSince = shift(today, -REJECTED_DAYS);
  const rej = (rejected || [])
    .filter((r) => r && r.title && str(r.decidedAt).slice(0, 10) >= rejSince)
    .map((r) => ({ title: r.title, reason: r.reason }));

  return {
    brand: { name: str(b.name), industry: str(b.industry), about: str(b.about), audience: str(b.audience), voice: str(b.voice), dos: str(b.dos), donts: str(b.donts), lang: str(b.lang) },
    strategy,
    headlines,
    events,
    occasions: occ,
    recent,
    rejected: rej,
    slots: model.openSlots({ from, to, today, strategy, contents, proposals }),
    deficits: model.pillarDeficits(strategy, contents, today),
    skipped,
  };
}
