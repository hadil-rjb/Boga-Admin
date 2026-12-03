import { brandCommon, clip } from "../../ai/social-content";

/** Pure prompts and tolerant parsers for the AI content strategy: the plan (proposals), the trends and the no-AI fallback */
export type SourceKind = "news" | "event" | "occasion" | "pillar";
export type Source = { kind: SourceKind; label: string; url?: string; date?: string; /** news: the outlet of the cited headline (from the feed, never from the AI) */ outlet?: string };
export type PostFormat = "single" | "carousel";
export type ProposalDraft = { date: string; format: PostFormat; pillar: string; title: string; angle: string; objective: string; why: string; sources: Source[] };
export type Trend = { topic: string; why: string; heat: "Rising" | "Hot" | "Upcoming"; sources: Source[] };

export type SignalPack = {
  brand: { name: string; industry: string; about: string; audience: string; voice: string; dos: string; donts: string; lang: string };
  strategy: { pillars?: { id?: string; name: string; share?: number; desc?: string }[]; rhythm?: { perWeek?: number; days?: unknown; formats?: { single?: number; carousel?: number } }; [k: string]: unknown };
  headlines: { title: string; source: string; url: string; date: string }[];
  events: { title: string; country: string; impact: string; date: string }[];
  occasions: { name: string; date: string }[];
  recent: { title: string; pillar?: string; date?: string }[];
  rejected: { title: string; reason?: string }[];
  /** Dates (YYYY-MM-DD) to fill, one post each */
  slots: string[];
  deficits: { id?: string; name: string; target?: number; actual?: number; gap?: number }[];
  /** Signal sources that could not be read (e.g. "news"), so the model does not assume them */
  skipped: string[];
};

const FACTS = "Only state facts given in the brief, the copy or the signals listed below (headlines, events, occasions)";
const KINDS: SourceKind[] = ["news", "event", "occasion", "pillar"];
const HEATS = ["Rising", "Hot", "Upcoming"] as const;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function extractArray(text: string): unknown[] | null {
  const t = String(text ?? "").replace(/```(?:json)?/gi, "").trim();
  try { const j = JSON.parse(t); if (Array.isArray(j)) return j; } catch { /* look inside the prose */ }
  const a = t.indexOf("["), b = t.lastIndexOf("]");
  if (a < 0 || b <= a) return null;
  try { const j = JSON.parse(t.slice(a, b + 1)); return Array.isArray(j) ? j : null; } catch { return null; }
}

const line = (s: string[]) => (s.length ? s.join("\n") : "(none)");

function signalsBlock(p: SignalPack): string {
  return `Pillars:\n${line((p.strategy.pillars ?? []).map((x) => `- ${clip(x.name, 60)}${x.share != null ? ` (${x.share}%)` : ""}${x.desc ? `: ${clip(x.desc, 200)}` : ""}`))}
Industry news (headline | source | url | date):\n${line(p.headlines.slice(0, 20).map((h) => `- ${clip(h.title, 200)} | ${clip(h.source, 60)} | ${clip(h.url, 300)} | ${clip(h.date, 10)}`))}
Upcoming events (date | impact | country | title):\n${line(p.events.slice(0, 20).map((e) => `- ${clip(e.date, 10)} | ${clip(e.impact, 20)} | ${clip(e.country, 20)} | ${clip(e.title, 200)}`))}
Occasions (date | name):\n${line(p.occasions.slice(0, 20).map((o) => `- ${clip(o.date, 10)} | ${clip(o.name, 100)}`))}`;
}

export function buildPlanPrompt(p: SignalPack, extra = 0): { system: string; user: string; maxTokens: number } {
  const max = p.slots.length + Math.max(0, extra);
  const b = p.brand;
  const common = brandCommon({ brand: b.name, lang: b.lang, voice: b.voice, dos: b.dos, donts: b.donts, facts: FACTS });
  const fm = p.strategy.rhythm?.formats ?? {};
  const system = `${common}
You are the content strategist for this brand. Propose the posts to publish on the dates given, as ONE JSON array and nothing else (no prose, no code fence).
Rules:
- At most ${max} items: exactly one per slot date, plus at most ${Math.max(0, extra)} spare ideas that still use a slot date.
- "date" must be one of the slot dates. "format" is "single" or "carousel" (the brand's mix is ${fm.single ?? 0} single to ${fm.carousel ?? 0} carousel).
- "pillar" must be copied exactly from the pillar names listed. Favour the pillars that are behind target (see the deficits), but never post only one pillar.
- Every item has a "why" that names its kind of reason: a news item, an event, an occasion, or a pillar that is behind target. State the reason plainly; do not invent facts, figures or trends.
- "sources" lists what the idea rests on: {"kind":"news|event|occasion|pillar","label":"...","url":"...","date":"YYYY-MM-DD"}. Use a news "url" only when copied exactly from the news list.
- Do not repeat recent posts and do not propose anything like the rejected ideas.
- Later weeks rely on pillars, occasions and events: there is no news that far ahead. Do not invent trends for them.${p.skipped.length ? `\n- These signals could not be read this time: ${p.skipped.join(", ")}. Do not assume anything about them.` : ""}
Each item: {"date":"YYYY-MM-DD","format":"single","pillar":"...","title":"...","angle":"...","objective":"...","why":"...","sources":[...]}. Title 100 characters max, angle and why 300 each, objective 200.`;
  const user = `Brand: ${clip(b.name, 120)}
Industry: ${clip(b.industry, 200) || "(unknown)"}
About: ${clip(b.about, 600) || "(none)"}
Audience: ${clip(b.audience, 300) || "(none)"}

${signalsBlock(p)}

Slot dates: ${p.slots.join(", ") || "(none)"}
Pillars behind target (most behind first):\n${line(p.deficits.map((d) => `- ${clip(d.name, 60)}${d.gap != null ? ` (gap ${d.gap})` : ""}`))}
Recent posts:\n${line(p.recent.slice(0, 20).map((r) => `- ${clip(r.title, 120)}${r.pillar ? ` [${clip(r.pillar, 60)}]` : ""}${r.date ? ` ${clip(r.date, 10)}` : ""}`))}
Rejected ideas (do not repeat):\n${line(p.rejected.slice(0, 20).map((r) => `- ${clip(r.title, 120)}${r.reason ? ` (${clip(r.reason, 60)})` : ""}`))}`;
  return { system, user, maxTokens: Math.min(8000, 700 + max * 450) };
}

function cleanSources(raw: unknown, pack: SignalPack): Source[] {
  if (!Array.isArray(raw)) return [];
  const outlets = new Map(pack.headlines.map((h) => [h.url, h.source || ""]));
  const out: Source[] = [];
  for (const s of raw.slice(0, 6)) {
    if (!s || typeof s !== "object") continue;
    const x = s as any;
    if (!KINDS.includes(x.kind)) continue;
    const label = clip(x.label, 200);
    if (!label) continue;
    const src: Source = { kind: x.kind, label };
    if (typeof x.url === "string" && outlets.has(x.url)) { src.url = x.url; if (x.kind === "news" && outlets.get(x.url)) src.outlet = clip(outlets.get(x.url), 60); }
    if (typeof x.date === "string" && DATE.test(x.date)) src.date = x.date;
    out.push(src);
  }
  return out;
}

/** Spreads the brand's single/carousel mix over n posts */
function mixFormats(pack: SignalPack, n: number): PostFormat[] {
  const f = pack.strategy.rhythm?.formats ?? {};
  const s = Math.max(0, Number(f.single) || 0), c = Math.max(0, Number(f.carousel) || 0);
  const share = s + c > 0 ? c / (s + c) : 0;
  return Array.from({ length: n }, (_, i) => (Math.floor((i + 1) * share + 1e-9) > Math.floor(i * share + 1e-9) ? "carousel" : "single"));
}

export function parsePlan(text: string, pack: SignalPack): ProposalDraft[] {
  const arr = extractArray(text);
  if (!arr || !pack.slots.length) return [];
  const lo = [...pack.slots].sort()[0], hi = [...pack.slots].sort().pop() as string;
  const pillars = (pack.strategy.pillars ?? []).map((x) => x.name);
  const fallback = pack.deficits[0]?.name ?? pillars[0] ?? "";
  const formats = mixFormats(pack, arr.length);
  const slotSet = new Set(pack.slots);
  const taken = new Set<string>();
  let buffer = 0;
  const out: ProposalDraft[] = [];
  arr.forEach((raw, i) => {
    if (out.length >= pack.slots.length + 2 || !raw || typeof raw !== "object") return;
    const x = raw as any;
    const title = clip(x.title, 100);
    const date = typeof x.date === "string" ? x.date.trim() : "";
    if (!title || !DATE.test(date) || date < lo || date > hi) return;
    // One per slot date; anything past that is a buffer item (at most 2)
    const isBuffer = taken.has(date) || !slotSet.has(date);
    if (isBuffer) { if (buffer >= 2) return; buffer++; }
    taken.add(date);
    out.push({
      date,
      format: x.format === "single" || x.format === "carousel" ? x.format : formats[i],
      pillar: pillars.includes(x.pillar) ? x.pillar : fallback,
      title, angle: clip(x.angle, 300), objective: clip(x.objective, 200), why: clip(x.why, 300),
      sources: cleanSources(x.sources, pack),
    });
  });
  return out;
}

export function buildTrendsPrompt(p: SignalPack): { system: string; user: string; maxTokens: number } {
  const b = p.brand;
  const system = `${brandCommon({ brand: b.name, lang: b.lang, voice: b.voice, dos: b.dos, donts: b.donts, facts: FACTS })}
You are the content strategist for this brand. From the signals given, name 5 to 8 topics worth posting about now. Reply with ONE JSON array and nothing else (no prose, no code fence).
Each item: {"topic":"...","why":"one sentence on why it matters to this audience","heat":"Rising|Hot|Upcoming","sources":[{"kind":"news|event","label":"...","url":"...","date":"YYYY-MM-DD"}]}.
- "Hot": in the news right now. "Rising": news that is picking up. "Upcoming": use it ONLY when the topic cites a dated event from the list.
- Cite only items from the lists; copy news urls exactly. Do not invent topics, figures or dates.${p.skipped.length ? `\n- These signals could not be read this time: ${p.skipped.join(", ")}.` : ""}`;
  const user = `Brand: ${clip(b.name, 120)}\nIndustry: ${clip(b.industry, 200) || "(unknown)"}\nAudience: ${clip(b.audience, 300) || "(none)"}\n\n${signalsBlock(p)}`;
  return { system, user, maxTokens: 2500 };
}

export function parseTrends(text: string, pack: SignalPack): Trend[] {
  const arr = extractArray(text);
  if (!arr) return [];
  const out: Trend[] = [];
  for (const raw of arr) {
    if (out.length >= 8 || !raw || typeof raw !== "object") continue;
    const x = raw as any;
    const topic = clip(x.topic, 150);
    if (!topic) continue;
    const sources = cleanSources(x.sources, pack).filter((s) => s.kind === "news" || s.kind === "event");
    let heat: Trend["heat"] = HEATS.includes(x.heat) ? x.heat : "Rising";
    if (heat === "Upcoming" && !sources.some((s) => s.kind === "event" && s.date)) continue;
    out.push({ topic, why: clip(x.why, 300), heat, sources });
  }
  return out;
}

/** No-AI fallback: the raw headlines, then the events */
export function rawTrends(pack: SignalPack): Trend[] {
  const news: Trend[] = pack.headlines.map((h) => ({ topic: clip(h.title, 150), why: "", heat: "Hot", sources: [{ kind: "news", label: clip(h.title, 200), url: h.url, date: h.date, ...(h.source ? { outlet: clip(h.source, 60) } : {}) }] }));
  const events: Trend[] = pack.events.map((e) => ({ topic: clip(e.title, 150), why: "", heat: "Upcoming", sources: [{ kind: "event", label: clip(e.title, 200), date: e.date }] }));
  return [...news, ...events].slice(0, 8);
}
