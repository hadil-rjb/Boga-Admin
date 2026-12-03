import { BadGatewayException } from "@nestjs/common";

/** Pure prompt + parser for POST /ai/social-content: suggestions for a post's copy and carousel slides */
export type ContentAction = "hooks" | "body" | "cta" | "caption" | "slides" | "improve" | "check" | "draft" | "pillars";
export type ContentField = "hook" | "body" | "cta" | "caption";
export type SlideType = "hook" | "point" | "quote" | "stat" | "cta";
export type Slide = { type: SlideType; title: string; body: string };
export type ContentInput = {
  action: ContentAction; brand: string; voice?: string; dos?: string; donts?: string; lang?: string; audience?: string; cta?: string; hashtags?: string;
  networks?: string[];
  brief?: { idea?: string; objective?: string; audience?: string; message?: string; format?: string };
  copy?: { hook?: string; body?: string; cta?: string; caption?: string };
  slides?: { type?: string; title?: string; body?: string }[];
  /** Strategy draft: why this post, the angle, and the sources behind it */
  angle?: string; why?: string; sources?: string[];
  field?: ContentField; text?: string; style?: "improve" | "shorter" | "punchier" | "voice";
};
export type Draft = { brief: { audience: string; message: string }; copy: { hook: string; body: string; cta: string; caption: string }; slides: Slide[] };
export type PillarDraft = { name: string; desc: string; share: number };
export type ContentAnswer = { suggestions: string[] } | { slides: Slide[] } | { draft: Draft } | { pillars: PillarDraft[] } | { issues: { field: string; problem: string; fix: string }[] };

export const clip = (s: unknown, n: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const NET: Record<string, string> = { ig: "Instagram", li: "LinkedIn", x: "X (280 characters max)", fb: "Facebook", tt: "TikTok", tg: "Telegram", yt: "YouTube" };
const SLIDE_TYPES: SlideType[] = ["hook", "point", "quote", "stat", "cta"];
const FIELDS = ["hook", "body", "cta", "caption", "slides"];
const LIMIT: Record<ContentField, number> = { hook: 150, body: 400, cta: 150, caption: 2200 };
const STYLE: Record<string, string> = { improve: "Improve it: clearer and stronger, same meaning.", shorter: "Make it shorter without losing the point.", punchier: "Make it punchier and more direct.", voice: "Rewrite it so it matches the brand voice exactly." };
const ERR = "The AI answer could not be read — try again";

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
Format: ${b.format === "carousel" ? "carousel" : "single image"}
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
    case "slides": return { system: `${common}\nWrite the carousel as 3 to 10 slides. The first slide has type "hook" and the last has type "cta"; the others are "point", "quote" or "stat". Each slide has a title (120 characters max) and a body (400 characters max, may be empty). ${json('{"slides":[{"type":"hook","title":"...","body":"..."}]}')}`, user: ctx, maxTokens: 3000 };
    case "draft": {
      const why = [d.angle && `Angle: ${clip(d.angle, 400)}`, d.why && `Why this post: ${clip(d.why, 400)}`, (d.sources ?? []).length && `Sources: ${(d.sources ?? []).slice(0, 8).map((x) => clip(x, 200)).join("; ")}`].filter(Boolean).join("\n");
      const carousel = b.format === "carousel";
      const shape = `{"brief":{"audience":"...","message":"..."},"copy":{"hook":"...","body":"...","cta":"...","caption":"..."}${carousel ? ',"slides":[{"type":"hook","title":"...","body":"..."}]' : ""}}`;
      return { system: `${common}\nWrite the whole post from the idea: the audience and the key message (one sentence each), then the copy: hook (150 characters max), body (400 characters max), call to action (150 characters max) and caption (2200 characters max, with 3 to 5 hashtags).${carousel ? ' Also write the carousel as 4 to 8 slides: the first has type "hook", the last has type "cta", the others are "point", "quote" or "stat"; title 120 characters max, body 400 characters max.' : ""} ${json(shape)}`, user: ctx + (why ? `\n${why}` : ""), maxTokens: 4500 };
    }
    case "pillars": return { system: `${common}\nPropose 3 to 6 content pillars for this brand: the recurring themes its posts will rotate through. Each has a short name (40 characters max), a one-sentence description (200 characters max) and a share: the percentage of posts it gets (whole numbers, adding up to 100). ${json('{"pillars":[{"name":"...","desc":"...","share":40}]}')}`, user: `Industry and brand notes: ${clip(b.idea, 400) || "(none)"}\nAudience: ${aud || "(none)"}`, maxTokens: 1500 };
    case "improve": {
      const f = d.field && d.field in LIMIT ? d.field : "hook";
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

export function parseContentAnswer(action: ContentAction, text: string, format?: string): ContentAnswer {
  const j: any = readJson(text);
  if (action === "slides") {
    const arr = Array.isArray(j) ? j : j?.slides;
    if (!Array.isArray(arr)) throw new BadGatewayException(ERR);
    let s: Slide[] = arr
      .filter((x: any) => x && typeof x === "object" && SLIDE_TYPES.includes(x.type))
      .map((x: any) => ({ type: x.type as SlideType, title: clip(x.title, 120), body: clip(x.body, 400) }));
    if (s.length < 3) throw new BadGatewayException(ERR);
    if (s.length > 10) s = [...s.slice(0, 9), s[s.length - 1]];
    s[0] = { ...s[0], type: "hook" };
    s[s.length - 1] = { ...s[s.length - 1], type: "cta" };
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
      const sl = (Array.isArray(o.slides) ? o.slides : []).filter((x: any) => x && typeof x === "object" && SLIDE_TYPES.includes(x.type))
        .map((x: any) => ({ type: x.type as SlideType, title: clip(x.title, 120), body: clip(x.body, 400) }));
      if (sl.length < 4) throw new BadGatewayException(ERR);
      const s8 = sl.length > 8 ? [...sl.slice(0, 7), sl[sl.length - 1]] : sl;
      s8[0] = { ...s8[0], type: "hook" };
      s8[s8.length - 1] = { ...s8[s8.length - 1], type: "cta" };
      draft.slides = s8;
    }
    return { draft };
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
  const max = action === "caption" || action === "improve" ? 2200 : action === "body" ? 400 : 150;
  const n = action === "hooks" ? 5 : 3;
  const out = arr.filter((x: any) => typeof x === "string" && x.trim()).map((x: string) => (action === "caption" || action === "improve" ? String(x).trim().slice(0, max) : clip(x, max))).slice(0, action === "improve" ? 3 : n);
  if (!out.length) throw new BadGatewayException(ERR);
  return { suggestions: out };
}
