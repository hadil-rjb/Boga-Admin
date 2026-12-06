import { BadGatewayException } from "@nestjs/common";
import { describe, expect, it } from "vitest";
import { buildContentPrompt, parseContentAnswer } from "./social-content";

const base = { action: "hooks" as const, brand: "UX Boğa", voice: "warm and direct", donts: "no jargon", lang: "French", brief: { message: "Research saves budget" }, copy: {} };
const ERR = "The AI answer could not be read — try again";

describe("buildContentPrompt", () => {
  it("includes brand voice, donts, key message, language and the no-invention rule", () => {
    const p = buildContentPrompt(base);
    const all = p.system + p.user;
    for (const s of ["warm and direct", "no jargon", "Research saves budget", "French", "never invent"]) expect(all).toContain(s);
    expect(p.maxTokens).toBeGreaterThan(0);
  });
  it("skips null and non-object slides instead of failing", () => {
    const slides: any = [null, "x", 3, { type: "point", title: "Real slide", body: "b" }, undefined];
    const p = buildContentPrompt({ ...base, action: "check", slides });
    expect(p.user).toContain("1. [point] Real slide - b");
    expect(p.user).not.toContain("2.");
  });
  it("asks for 5 hooks and 3 of the rest", () => {
    expect(buildContentPrompt(base).system).toMatch(/5/);
    expect(buildContentPrompt({ ...base, action: "cta" }).system).toMatch(/3/);
  });
});

describe("parseContentAnswer", () => {
  it("parses fenced suggestions", () => {
    expect(parseContentAnswer("hooks", '```json\n["a","b"]\n```')).toEqual({ suggestions: ["a", "b"] });
  });
  it("accepts an object wrapper", () => {
    expect(parseContentAnswer("cta", '{"suggestions":["x"]}')).toEqual({ suggestions: ["x"] });
  });
  it("clips hook text to 150", () => {
    const r: any = parseContentAnswer("hooks", JSON.stringify(["h".repeat(300)]));
    expect(r.suggestions[0].length).toBe(150);
  });
  it("forces first slide hook and last take, drops invalid types, maps old ones", () => {
    const s = [{ type: "news", title: "A", body: "a" }, { type: "meme", title: "M", body: "m" }, { type: "stat", title: "B", body: "b" }, { type: "quote", title: "C", body: "c" }];
    const r: any = parseContentAnswer("slides", JSON.stringify({ slides: s }));
    expect(r.slides).toHaveLength(3);
    expect(r.slides[0].type).toBe("hook");
    expect(r.slides[1].type).toBe("didyouknow");
    expect(r.slides[2].type).toBe("take");
    expect(r.slides.map((x: any) => x.title)).toEqual(["A", "B", "C"]);
  });
  it("keeps first 9 plus last when over 10", () => {
    const s = Array.from({ length: 14 }, (_, i) => ({ type: "why", title: "t" + i, body: "b" }));
    const r: any = parseContentAnswer("slides", JSON.stringify(s));
    expect(r.slides).toHaveLength(10);
    expect(r.slides[9].title).toBe("t13");
    expect(r.slides[8].title).toBe("t8");
  });
  it("throws with fewer than 3 valid slides", () => {
    expect(() => parseContentAnswer("slides", JSON.stringify([{ type: "hook", title: "a", body: "" }, { type: "meme", title: "b", body: "" }]))).toThrow(ERR);
  });
  it("parses check issues", () => {
    const r: any = parseContentAnswer("check", JSON.stringify({ issues: [{ field: "hook", problem: "p", fix: "f" }, { field: "bogus", problem: "p", fix: "f" }] }));
    expect(r.issues).toEqual([{ field: "hook", problem: "p", fix: "f" }]);
  });
  it("throws BadGatewayException on non-JSON or wrong shape", () => {
    expect(() => parseContentAnswer("hooks", "sorry")).toThrow(BadGatewayException);
    expect(() => parseContentAnswer("hooks", "sorry")).toThrow(ERR);
    expect(() => parseContentAnswer("check", '{"foo":1}')).toThrow(ERR);
    expect(() => parseContentAnswer("body", "[]")).toThrow(ERR);
  });
});

describe("parseContentAnswer draft and pillars", () => {
  const draft = { brief: { audience: "a", message: "m" }, copy: { hook: "h".repeat(300), body: "b", cta: "c", caption: "cap" }, slides: [{ type: "hook", title: "1", body: "" }, { type: "news", title: "2", body: "" }, { type: "why", title: "3", body: "" }, { type: "take", title: "4", body: "" }] };
  it("clips the hook and gives no slides for a single post", () => {
    const r: any = parseContentAnswer("draft", JSON.stringify(draft));
    expect(r.draft.copy.hook.length).toBe(150);
    expect(r.draft.slides).toEqual([]);
  });
  it("keeps 4-8 slides for a carousel", () => {
    const r: any = parseContentAnswer("draft", JSON.stringify(draft), "carousel");
    expect(r.draft.slides).toHaveLength(4);
    expect(r.draft.slides.map((x: any) => x.type)).toEqual(["hook", "news", "why", "take"]);
  });
  it("returns at most 6 pillars", () => {
    const p = Array.from({ length: 9 }, (_, i) => ({ name: "P" + i, desc: "d", share: 10 }));
    const r: any = parseContentAnswer("pillars", JSON.stringify({ pillars: p }));
    expect(r.pillars).toHaveLength(6);
  });
  it("builds draft and pillars prompts with angle and why", () => {
    const d = buildContentPrompt({ ...base, action: "draft", angle: "ANGLE-X", why: "WHY-Y", sources: ["S-Z"] });
    expect(d.user).toMatch(/ANGLE-X[\s\S]*WHY-Y[\s\S]*S-Z/);
    expect(buildContentPrompt({ ...base, action: "pillars" }).system).toContain("3 to 6");
  });
  it("writes the draft to the Content Formula from the start", () => {
    const s = buildContentPrompt({ ...base, action: "draft" }).system;
    expect(s).toMatch(/hook ends with one easy question/i);
    expect(s).toMatch(/without swiping/i);
    expect(s).toMatch(/caption.*line 1.*exact.*question/i);
    expect(s).toMatch(/2 to 3 keyword lines/i);
    expect(s).toMatch(/concrete detail.*number.*date.*month.*digits/i);
    expect(s).toMatch(/buy\/sell.*forecasts.*urgency.*guarantees.*comment YES/i);
    expect(s).not.toMatch(/15 to 25 words/);
    const car = buildContentPrompt({ ...base, action: "draft", brief: { ...base.brief, format: "carousel" } as any }).system;
    expect(car).toMatch(/15 to 25 words/);
    expect(car).toMatch(/slide 1.*question/i);
  });
});

describe("formula slides and gems", () => {
  it("plans the slides by the formula: hook first, take last, slide 2 standalone, 15-25 words, new types", () => {
    const p = buildContentPrompt({ ...base, action: "slides", brief: { ...base.brief, type: "news" } as any });
    for (const t of ["hook", "news", "why", "story", "timeline", "didyouknow", "comparison", "next", "take"]) expect(p.system).toContain(`"${t}"`);
    expect(p.system).toMatch(/15 to 25 words/);
    expect(p.system).toMatch(/slide 2/i);
    expect(p.system).toMatch(/one idea per slide/i);
    expect(p.system).not.toMatch(/"point"|"cta"/);
    expect(p.user).toContain("Content type: news");
  });
  it("asks for 3 to 5 gems, each tagged with one of the six patterns, from the facts given", () => {
    const p = buildContentPrompt({ ...base, action: "gems", sources: ["Reuters https://r.com"] });
    for (const k of ["last", "number", "daily", "why", "turn", "who", "3 to 5", "never invent"]) expect(p.system + p.user).toContain(k);
    expect(p.user).toContain("Reuters https://r.com");
  });
  it("parses gems: known patterns only, at most 5, throws on none", () => {
    const g = [{ pattern: "last", text: "Gold's last big spike was in 1980" }, { pattern: "meme", text: "x" }, { pattern: "who", text: "  " }, ...Array.from({ length: 6 }, (_, i) => ({ pattern: "number", text: "n" + i }))];
    const r: any = parseContentAnswer("gems", JSON.stringify({ gems: g }));
    expect(r.gems[0]).toEqual({ pattern: "last", text: "Gold's last big spike was in 1980" });
    expect(r.gems).toHaveLength(5);
    expect(r.gems.every((x: any) => x.pattern !== "meme" && x.text.trim())).toBe(true);
    expect(() => parseContentAnswer("gems", JSON.stringify({ gems: [{ pattern: "meme", text: "x" }] }))).toThrow(ERR);
    expect(parseContentAnswer("gems", JSON.stringify([{ pattern: "why", text: "w" }]))).toEqual({ gems: [{ pattern: "why", text: "w" }] });
  });
});

describe("questions", () => {
  const q = (field: "cover" | "close", qtype?: string) => buildContentPrompt({ ...base, action: "questions", field, qtype: qtype as any, slides: [{ type: "hook", title: "Gold" }, { type: "timeline", title: "1980", body: "$850" }] });
  it("a guess cover asks for one right answer and the slide that reveals it, with the slides given", () => {
    const p = q("cover", "guess");
    expect(p.system).toMatch(/exactly one right answer/);
    expect(p.system).toMatch(/slide/);
    expect(p.system).toMatch(/3/);
    expect(p.user).toContain("2. [timeline] 1980 - $850");
    for (const k of ["trading", "price", "bait", "sensitive"]) expect(p.system.toLowerCase()).toContain(k);
  });
  it("uses only the allowed types: a closer never gets a guess", () => {
    expect(q("close", "guess").system).not.toMatch(/exactly one right answer/);
    expect(q("close", "side").system).toMatch(/pick a side/i);
    expect(q("cover", "personal").system).toMatch(/personal experience/i);
    expect(q("close").system).toMatch(/pick a side/i);
  });
  it("parses 3 questions, drops trading, price-prediction and bait questions", () => {
    const r: any = parseContentAnswer("questions", JSON.stringify(["Guess the year gold hit $850: 1971, 1980 or 2011? Answer on slide 6", "Would you buy gold now?", "Will gold hit a new record this month?", "Comment YES if you agree", "Have you noticed prices rising?", "What drives gold most today?", "Extra?"]));
    expect(r.suggestions).toEqual(["Guess the year gold hit $850: 1971, 1980 or 2011? Answer on slide 6", "Have you noticed prices rising?", "What drives gold most today?"]);
    expect(() => parseContentAnswer("questions", JSON.stringify(["Would you buy gold now?"]))).toThrow(ERR);
  });
});

describe("translate", () => {
  it("asks for the post in the target language with its slides", () => {
    const p = buildContentPrompt({ action: "translate", brand: "Boga", lang: "Arabic", copy: { hook: "Why now?", coverQ: "Cover?" }, slides: [{ type: "hook", title: "T", body: "B" }] });
    expect(p.system).toContain("Translate this post into Arabic");
    expect(p.system).toContain("؟");
    expect(p.user).toContain('"coverQ":"Cover?"');
    expect(p.user).toContain('"title":"T"');
  });
  it("reads the translation and rejects an empty one", () => {
    const a: any = parseContentAnswer("translate", '{"copy":{"hook":"لماذا؟","caption":"نص"},"slides":[{"title":"خ","body":"ن"}]}');
    expect(a.translation.copy.hook).toBe("لماذا؟");
    expect(a.translation.copy.cta).toBe("");
    expect(a.translation.slides).toEqual([{ title: "خ", body: "ن" }]);
    expect(() => parseContentAnswer("translate", '{"copy":{}}')).toThrow();
  });
});
