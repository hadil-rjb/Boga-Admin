import { BadGatewayException } from "@nestjs/common";

/** Pure prompt + parser for POST /ai/social-content: suggestions for a post's copy and carousel slides */
export type ContentAction = "hooks" | "body" | "cta" | "caption" | "slides" | "improve" | "check" | "draft" | "pillars" | "gems" | "questions" | "translate";
export type ContentField = "hook" | "body" | "cta" | "caption";
/** The question helper: the cover (slide 1) or closing (last slide) question and its hook type */
export type QuestionField = "cover" | "close";
export type QuestionType = "guess" | "personal" | "side";
/** The Content Formula's slides (old point/stat/quote/cta are still read and mapped) */
export type SlideType = "hook" | "news" | "why" | "story" | "timeline" | "didyouknow" | "comparison" | "next" | "take";
export type Slide = { type: SlideType; title: string; body: string };
export type ContentInput = {
  action: ContentAction; brand: string; voice?: string; dos?: string; donts?: string; lang?: string; audience?: string; cta?: string; hashtags?: string;
  networks?: string[];
  brief?: { idea?: string; objective?: string; audience?: string; message?: string; format?: string; type?: string; inspo?: string; risk?: string };
  copy?: { hook?: string; body?: string; cta?: string; caption?: string; coverQ?: string; closeQ?: string };
  slides?: { type?: string; title?: string; body?: string }[];
  /** Strategy draft: why this post, the angle, and the sources behind it */
  angle?: string; why?: string; sources?: string[];
  field?: ContentField | QuestionField; qtype?: QuestionType; text?: string; style?: "improve" | "shorter" | "punchier" | "voice";
};
export type Draft = { brief: { audience: string; message: string }; copy: { hook: string; body: string; cta: string; caption: string }; slides: Slide[] };
export type Translation = { copy: { hook: string; body: string; cta: string; caption: string; coverQ: string; closeQ: string }; slides: { title: string; body: string }[] };
export type PillarDraft = { name: string; desc: string; share: number };
export type GemPattern = "last" | "number" | "daily" | "why" | "turn" | "who";
export type Gem = { pattern: GemPattern; text: string };
export type ContentAnswer = { gems: Gem[] } | { suggestions: string[] } | { slides: Slide[] } | { draft: Draft } | { pillars: PillarDraft[] } | { issues: { field: string; problem: string; fix: string }[] } | { translation: Translation };

export const clip = (s: unknown, n: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const NET: Record<string, string> = { ig: "Instagram", li: "LinkedIn", x: "X (280 characters max)", fb: "Facebook", tt: "TikTok", tg: "Telegram", yt: "YouTube" };
const SLIDE_TYPES: SlideType[] = ["hook", "news", "why", "story", "timeline", "didyouknow", "comparison", "next", "take"];
const OLD_TYPES: Record<string, SlideType> = { point: "why", stat: "didyouknow", quote: "story", cta: "take" };
/** A slide type from the model: a formula type, or an old one mapped; null when unknown */
const slideType = (t: unknown): SlideType | null => (SLIDE_TYPES.includes(t as SlideType) ? (t as SlideType) : OLD_TYPES[String(t)] ?? null);
const CONTENT_TYPES: Record<string, string> = { news: "news", education: "education (how it works, term of the day)", recap: "weekly or monthly recap", greeting: "greeting or quote", calendar: "economic calendar or price alert" };
const GEMS: Record<GemPattern, string> = { last: "the last time it happened", number: "the number made real", daily: "the link to daily life", why: "the simple why", turn: "the turning point", who: "who is behind it" };
/** The Content Formula's carousel rules, shared by "Plan the slides" and the carousel draft */
const FORMULA = `Build it with the Content Formula's modular slides. Slide types: "hook" (short headline + a question people can answer without swiping; always first), "news" (standalone headline naming the subject + 2-line summary), "why" (why it matters: what changes for everyday life or markets), "story" (the story behind it: history, causes, turning points), "timeline" (a dated sequence), "didyouknow" (one vivid comparison or number made real), "comparison" (then vs now, A vs B), "next" (what's next: upcoming dates), "take" (your take: a 1-line recap + an opinion question about the story, never about trading or prices; always last).
Rules: the first slide is "hook" and the last is "take". Slide 2 must stand on its own: its title names the subject (Instagram often re-serves a carousel from slide 2). 15 to 25 words per slide (title + body), 40 max. One idea per slide. Each value slide ("why", "story", "timeline", "didyouknow", "comparison") carries one gem: a bit of context, history or a number made real.`;
/** The Content Formula checks the draft is written to, so Generate passes the Formula check without Fix */
const draftRules = (carousel: boolean) => `Write it to the Content Formula from the start. The hook ends with one easy question a reader can answer without swiping${carousel ? " (slide 1, the hook slide, asks that same question)" : ""}. Caption line 1 repeats that exact question word for word, then 2 to 3 keyword lines, then the call to action and the hashtags. The body carries one concrete detail: a number, a date or a month, written with digits (e.g. "3 apps", "in 2024", "on 12 March"); take it from the brief, the copy or the sources. Never write buy/sell calls, forecasts, urgency, guarantees or profit claims, or engagement bait like "comment YES".`;
const FIELDS = ["hook", "body", "cta", "caption", "slides"];
const LIMIT: Record<ContentField, number> = { hook: 150, body: 400, cta: 150, caption: 2200 };
const STYLE: Record<string, string> = { improve: "Improve it: clearer and stronger, same meaning.", shorter: "Make it shorter without losing the point.", punchier: "Make it punchier and more direct.", voice: "Rewrite it so it matches the brand voice exactly." };
const ERR = "The AI answer could not be read — try again";
/** Hook types allowed per question (Content Formula question bank) */
const QTYPES: Record<QuestionField, QuestionType[]> = { cover: ["guess", "personal", "side"], close: ["side", "personal"] };
const QTYPE: Record<QuestionType, string> = {
  guess: `"guess before you swipe": a question with exactly one right answer (a year, a number, A/B/C options) that a later slide reveals; name that slide, e.g. "Answer on slide 6". Only use a slide that really holds the answer; if none does, give options and say the answer is in the post`,
  personal: `"personal experience": an everyday question anyone can answer without knowing the topic (e.g. "Have you noticed prices rising on laptops or phones?")`,
  side: `"pick a side on the story": an informed opinion about the story with 2 or 3 options (e.g. "What drives gold most today: inflation, conflict or central banks?")`,
};
/** Questions that are never allowed: trading intent, price prediction, engagement bait */
const BANNED_Q = [/\b(would|will|should|did) you (buy|sell|invest|trade|short|go long)\b/i, /\b(buying|selling|trading) (now|today|this)\b/i, /(^|[.:!?]\s*)will\b.{0,60}\b(hit|reach|break|cross|fall|drop|rise)\b/i, /\b(price|target) (prediction|target)\b/i, /\b(comment|type|reply|drop) ["“']?(yes|no|a|1|an emoji|🔥)\b/i, /\btag (a|your) friend\b/i];

/** The brand-voice block shared by every content prompt (also used by the strategy prompts) */
export function brandCommon(b: { brand: string; lang?: string; nets?: string; voice?: string; dos?: string; donts?: string; facts?: string }): string {
  return `You help write social media posts for the brand "${clip(b.brand, 120)}". Write in ${clip(b.lang, 40) || "English"}. The post is for ${b.nets || "Instagram and LinkedIn"}.
Brand voice: ${clip(b.voice, 2000) || "clear, friendly and expert"}.
${b.dos ? `Always: ${clip(b.dos, 1000)}.` : ""} ${b.donts ? `Never: ${clip(b.donts, 1000)}.` : ""}
${b.facts ?? "Only state facts given in the brief or the copy"}; never invent figures, dates or promises.`;
}

export function buildContentPrompt(d: ContentInput): { system: string; user: string; maxTokens: number } {
  const lang = clip(d.lang, 40) || "English";
  const nets = (d.networks ?? []).map((n) => NET[n] || clip(n, 30)).join(", ") || "Instagram and LinkedIn";
  const b = d.brief ?? {}, c = d.copy ?? {};
  const aud = clip(b.audience || d.audience, 300);
  const common = brandCommon({ brand: d.brand, lang, nets, voice: d.voice, dos: d.dos, donts: d.donts });
  const ctx = `Idea: ${clip(b.idea, 400) || "(none)"}
Objective: ${clip(b.objective, 200) || "(none)"}
Audience: ${aud || "(none)"}
Key message: ${clip(b.message, 400) || "(none)"}
${b.inspo ? `Inspiration (the look or post to take after, never copy): ${clip(b.inspo, 400)}\n` : ""}${b.risk ? `Risk line (never say, imply or promise this): ${clip(b.risk, 300)}\n` : ""}Format: ${b.format === "carousel" ? "carousel" : b.format === "story" ? "story (vertical 9:16, seen for 24 hours)" : b.format === "reel" ? "reel (short vertical video, 9:16)" : "single image"}${b.type && CONTENT_TYPES[b.type] ? `\nContent type: ${b.type}` : ""}
Current copy:
- Hook: ${clip(c.hook, 150) || "(empty)"}
- Body: ${clip(c.body, 400) || "(empty)"}
- CTA: ${clip(c.cta, 150) || clip(d.cta, 200) || "(empty)"}
- Caption: ${clip(c.caption, 2200) || "(empty)"}`;
  const seed = d.text ? `\nStarting point to build on: "${clip(d.text, 2200)}"` : "";
  const json = (shape: string) => `Reply with JSON only, no prose and no code fence: ${shape}`;
  const tags = d.hashtags ? ` Prefer these hashtags: ${clip(d.hashtags, 400)}.` : "";
  switch (d.action) {
    case "hooks": return { system: `${common}\nWrite 5 different hooks: the first line that stops the scroll, 150 characters max each, each with a different angle. ${json('["hook 1", "hook 2", "hook 3", "hook 4", "hook 5"]')}`, user: ctx + seed, maxTokens: 1000 };
    case "body": return { system: `${common}\nWrite 3 different versions of the post body: 400 characters max each, built on the hook. ${json('["body 1", "body 2", "body 3"]')}`, user: ctx + seed, maxTokens: 1500 };
    case "cta": return { system: `${common}\nWrite 3 different calls to action: short and specific, 150 characters max each. ${json('["cta 1", "cta 2", "cta 3"]')}`, user: ctx + seed, maxTokens: 800 };
    case "caption": return { system: `${common}\nWrite 3 different captions: a strong first line, one or two short paragraphs, the call to action, then 3 to 5 hashtags.${tags} 2200 characters max each. ${json('["caption 1", "caption 2", "caption 3"]')}`, user: ctx + seed, maxTokens: 4000 };
    case "slides": return { system: `${common}\nWrite the carousel as 5 to 10 slides (6 to 10 for most news; a smaller update needs only hook, news, why, next, take).\n${FORMULA}\nEach slide has a type, a title (120 characters max) and a body (400 characters max, may be empty). ${json('{"slides":[{"type":"hook","title":"...","body":"..."}]}')}`, user: ctx, maxTokens: 3000 };
    case "gems": {
      const src = (d.sources ?? []).slice(0, 8).map((x) => clip(x, 200)).filter(Boolean);
      const pats = (Object.keys(GEMS) as GemPattern[]).map((k) => `"${k}" (${GEMS[k]})`).join(", ");
      return { system: `${common}\nFind 3 to 5 gems for this post: a bit of context, history or a number made real that makes the news stick and earns a save. Not mind-blowing, just interesting. Each gem is one or two sentences (15 to 25 words) and is tagged with one pattern: ${pats}. Use a different pattern for each gem where you can. Only use facts from the brief, the copy, the slides or the sources; if a fact is not given, phrase the gem so it can be checked and add no figures. ${json('{"gems":[{"pattern":"last","text":"..."}]}')}`, user: ctx + (src.length ? `\nSources: ${src.join("; ")}` : ""), maxTokens: 1500 };
    }
    case "draft": {
      const why = [d.angle && `Angle: ${clip(d.angle, 400)}`, d.why && `Why this post: ${clip(d.why, 400)}`, (d.sources ?? []).length && `Sources: ${(d.sources ?? []).slice(0, 8).map((x) => clip(x, 200)).join("; ")}`].filter(Boolean).join("\n");
      const carousel = b.format === "carousel";
      const shape = `{"brief":{"audience":"...","message":"..."},"copy":{"hook":"...","body":"...","cta":"...","caption":"..."}${carousel ? ',"slides":[{"type":"hook","title":"...","body":"..."}]' : ""}}`;
      return { system: `${common}\nWrite the whole post from the idea: the audience and the key message (one sentence each), then the copy: hook (150 characters max), body (400 characters max), call to action (150 characters max) and caption (2200 characters max, with 3 to 5 hashtags).\n${draftRules(carousel)}${carousel ? `\nAlso write the carousel as 4 to 8 slides, title 120 characters max, body 400 characters max.\n${FORMULA}` : ""} ${json(shape)}`, user: ctx + (why ? `\n${why}` : ""), maxTokens: 4500 };
    }
    case "questions": {
      const f: QuestionField = d.field === "close" ? "close" : "cover";
      const types = d.qtype && QTYPES[f].includes(d.qtype) ? [d.qtype] : QTYPES[f];
      const where = f === "cover" ? "the cover question (slide 1), for the quick reader who only sees the cover: answerable at once, without swiping" : "the closing question (last slide), for the full reader who swiped everything: an informed opinion on the story";
      const sl = (Array.isArray(d.slides) ? d.slides : []).filter((s) => s && typeof s === "object").slice(0, 12).map((s, i) => `${i + 1}. [${clip(s.type, 10)}] ${clip(s.title, 120)} - ${clip(s.body, 400)}`).join("\n") || "(none)";
      return { system: `${common}\nWrite 3 different options for ${where}. ${types.length > 1 ? "Use only these question types" : "Question type"}: ${types.map((t) => QTYPE[t]).join("; ")}.
Ask about the story, never the reader's trades. Never: trading intent ("Would you buy gold now?"), price prediction ("Will gold hit a record?"), engagement bait ("Comment YES"). For sensitive news (war, sanctions, elections) ask about a date, a number or a historical parallel, never take a side. One question each, 200 characters max, ending with "?" (a guess may add where the answer is). ${json('["question 1", "question 2", "question 3"]')}`, user: `${ctx}\nSlides:\n${sl}`, maxTokens: 1000 };
    }
    case "pillars": return { system: `${common}\nPropose 3 to 6 content pillars for this brand: the recurring themes its posts will rotate through. Each has a short name (40 characters max), a one-sentence description (200 characters max) and a share: the percentage of posts it gets (whole numbers, adding up to 100). ${json('{"pillars":[{"name":"...","desc":"...","share":40}]}')}`, user: `Industry and brand notes: ${clip(b.idea, 400) || "(none)"}\nAudience: ${aud || "(none)"}`, maxTokens: 1500 };
    case "translate": {
      // the copy (and the slides' texts) in the target language d.lang, in the brand voice: natural, never word for word
      const cp = d.copy ?? {}, sl = (Array.isArray(d.slides) ? d.slides : []).filter((s) => s && typeof s === "object").slice(0, 12);
      const src = JSON.stringify({ copy: { hook: clip(cp.hook, 150), body: clip(cp.body, 400), cta: clip(cp.cta, 150), caption: clip(cp.caption, 2200), coverQ: clip(cp.coverQ, 200), closeQ: clip(cp.closeQ, 200) }, slides: sl.map((s) => ({ title: clip(s.title, 120), body: clip(s.body, 400) })) });
      const ar = /arab/i.test(lang) ? " Use Modern Standard Arabic as social media posts in the region write it: short, natural sentences; use the Arabic question mark (؟); keep numbers, brand and product names, tickers and URLs as they are." : "";
      return { system: `${common}\nTranslate this post into ${lang}. Keep the meaning, the facts and the figures; rewrite it the way a native copywriter of the brand would say it, not word for word. Keep each field about as long as the original and within its limit (hook 150, body 400, CTA 150, caption 2200, questions 200, slide title 120, slide body 400 characters). Keep empty fields empty, and the same number of slides in the same order. Hashtags: translate them when a ${lang} hashtag is common, else keep them.${ar} ${json('{"copy":{"hook":"...","body":"...","cta":"...","caption":"...","coverQ":"...","closeQ":"..."},"slides":[{"title":"...","body":"..."}]}')}`, user: `${ctx}\n\nThe post to translate (JSON):\n${src}`, maxTokens: 6000 };
    }
    case "improve": {
      const f = (d.field && d.field in LIMIT ? d.field : "hook") as ContentField;
      return { system: `${common}\nRewrite the ${f} of the post. ${STYLE[d.style ?? "improve"] ?? STYLE.improve} ${LIMIT[f]} characters max each. Give 3 different versions. ${json('["version 1", "version 2", "version 3"]')}`, user: `${ctx}\n\nText to rewrite (${f}): "${clip(d.text, 2200)}"`, maxTokens: 1500 };
    }
    default: {
      const sl = (Array.isArray(d.slides) ? d.slides : []).filter((s) => s && typeof s === "object").slice(0, 12).map((s, i) => `${i + 1}. [${clip(s.type, 10)}] ${clip(s.title, 120)} - ${clip(s.body, 400)}`).join("\n") || "(none)";
      return { system: `${common}\nCheck the copy against the brand voice, the dos and don'ts and the key message. List only real problems, each with the part it is in and a concrete fix. If the copy is fine, return an empty list. ${json('{"issues":[{"field":"hook|body|cta|caption|slides","problem":"...","fix":"..."}]}')}`, user: `${ctx}\nSlides:\n${sl}`, maxTokens: 1500 };
    }
  }
}

function readJson(text: string): unknown {
  const t = String(text ?? "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  try { return JSON.parse(t); } catch { /* look for the JSON inside the prose */ }
  const m = /[[{][\s\S]*[\]}]/.exec(t);
  if (m) { try { return JSON.parse(m[0]); } catch { /* fall through */ } }
  throw new BadGatewayException(ERR);
}

/** Slides from the model: known (or old, mapped) types only, texts clipped */
function readSlides(arr: unknown[]): Slide[] {
  return arr.filter((x: any) => x && typeof x === "object" && slideType(x.type))
    .map((x: any) => ({ type: slideType(x.type) as SlideType, title: clip(x.title, 120), body: clip(x.body, 400) }));
}

export function parseContentAnswer(action: ContentAction, text: string, format?: string): ContentAnswer {
  const j: any = readJson(text);
  if (action === "gems") {
    const arr = Array.isArray(j) ? j : j?.gems;
    if (!Array.isArray(arr)) throw new BadGatewayException(ERR);
    const out = arr.filter((x: any) => x && typeof x === "object" && Object.hasOwn(GEMS, x.pattern) && typeof x.text === "string" && x.text.trim())
      .slice(0, 5).map((x: any) => ({ pattern: x.pattern as GemPattern, text: clip(x.text, 400) }));
    if (!out.length) throw new BadGatewayException(ERR);
    return { gems: out };
  }
  if (action === "slides") {
    const arr = Array.isArray(j) ? j : j?.slides;
    if (!Array.isArray(arr)) throw new BadGatewayException(ERR);
    let s: Slide[] = readSlides(arr);
    if (s.length < 3) throw new BadGatewayException(ERR);
    if (s.length > 10) s = [...s.slice(0, 9), s[s.length - 1]];
    s[0] = { ...s[0], type: "hook" };
    s[s.length - 1] = { ...s[s.length - 1], type: "take" };
    return { slides: s };
  }
  if (action === "draft") {
    const o = j && typeof j === "object" ? j : null;
    if (!o?.copy || typeof o.copy !== "object") throw new BadGatewayException(ERR);
    const c = o.copy, br = o.brief ?? {};
    const draft: Draft = {
      brief: { audience: clip(br.audience, 300), message: clip(br.message, 400) },
      copy: { hook: clip(c.hook, 150), body: clip(c.body, 400), cta: clip(c.cta, 150), caption: String(c.caption ?? "").trim().slice(0, 2200) },
      slides: [],
    };
    if (!draft.copy.hook && !draft.copy.body) throw new BadGatewayException(ERR);
    if (format === "carousel") {
      const sl = readSlides(Array.isArray(o.slides) ? o.slides : []);
      if (sl.length < 4) throw new BadGatewayException(ERR);
      const s8 = sl.length > 8 ? [...sl.slice(0, 7), sl[sl.length - 1]] : sl;
      s8[0] = { ...s8[0], type: "hook" };
      s8[s8.length - 1] = { ...s8[s8.length - 1], type: "take" };
      draft.slides = s8;
    }
    return { draft };
  }
  if (action === "translate") {
    const o = j && typeof j === "object" ? j : null, c = o?.copy && typeof o.copy === "object" ? o.copy : null;
    if (!c) throw new BadGatewayException(ERR);
    const translation = {
      copy: { hook: clip(c.hook, 150), body: clip(c.body, 400), cta: clip(c.cta, 150), caption: String(c.caption ?? "").trim().slice(0, 2200), coverQ: clip(c.coverQ, 200), closeQ: clip(c.closeQ, 200) },
      slides: (Array.isArray(o.slides) ? o.slides : []).slice(0, 12).map((x: any) => ({ title: clip(x?.title, 120), body: clip(x?.body, 400) })),
    };
    if (!Object.values(translation.copy).some(Boolean) && !translation.slides.some((x: { title: string; body: string }) => x.title || x.body)) throw new BadGatewayException(ERR);
    return { translation };
  }
  if (action === "pillars") {
    const arr = Array.isArray(j) ? j : j?.pillars;
    if (!Array.isArray(arr)) throw new BadGatewayException(ERR);
    const out = arr.filter((x: any) => x && typeof x.name === "string" && x.name.trim()).slice(0, 6)
      .map((x: any) => ({ name: clip(x.name, 40), desc: clip(x.desc, 200), share: Math.max(0, Math.min(100, Math.round(Number(x.share) || 0))) }));
    if (out.length < 3) throw new BadGatewayException(ERR);
    return { pillars: out };
  }
  if (action === "check") {
    const arr = Array.isArray(j) ? j : j?.issues;
    if (!Array.isArray(arr)) throw new BadGatewayException(ERR);
    return { issues: arr.filter((x: any) => x && FIELDS.includes(x.field) && typeof x.problem === "string" && x.problem.trim()).map((x: any) => ({ field: String(x.field), problem: clip(x.problem, 400), fix: clip(x.fix, 400) })) };
  }
  const arr = Array.isArray(j) ? j : j?.suggestions;
  if (!Array.isArray(arr)) throw new BadGatewayException(ERR);
  if (action === "questions") {
    const out = arr.filter((x: any) => typeof x === "string" && x.trim() && !BANNED_Q.some((r) => r.test(x))).map((x: string) => clip(x, 200)).slice(0, 3);
    if (!out.length) throw new BadGatewayException(ERR);
    return { suggestions: out };
  }
  const max = action === "caption" || action === "improve" ? 2200 : action === "body" ? 400 : 150;
  const n = action === "hooks" ? 5 : 3;
  const out = arr.filter((x: any) => typeof x === "string" && x.trim()).map((x: string) => (action === "caption" || action === "improve" ? String(x).trim().slice(0, max) : clip(x, max))).slice(0, action === "improve" ? 3 : n);
  if (!out.length) throw new BadGatewayException(ERR);
  return { suggestions: out };
}
