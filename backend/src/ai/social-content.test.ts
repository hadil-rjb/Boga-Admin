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
  it("forces first slide hook and last cta, drops invalid types", () => {
    const s = [{ type: "point", title: "A", body: "a" }, { type: "meme", title: "M", body: "m" }, { type: "stat", title: "B", body: "b" }, { type: "quote", title: "C", body: "c" }];
    const r: any = parseContentAnswer("slides", JSON.stringify({ slides: s }));
    expect(r.slides).toHaveLength(3);
    expect(r.slides[0].type).toBe("hook");
    expect(r.slides[2].type).toBe("cta");
    expect(r.slides.map((x: any) => x.title)).toEqual(["A", "B", "C"]);
  });
  it("keeps first 9 plus last when over 10", () => {
    const s = Array.from({ length: 14 }, (_, i) => ({ type: "point", title: "t" + i, body: "b" }));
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
  const draft = { brief: { audience: "a", message: "m" }, copy: { hook: "h".repeat(300), body: "b", cta: "c", caption: "cap" }, slides: [{ type: "hook", title: "1", body: "" }, { type: "point", title: "2", body: "" }, { type: "point", title: "3", body: "" }, { type: "cta", title: "4", body: "" }] };
  it("clips the hook and gives no slides for a single post", () => {
    const r: any = parseContentAnswer("draft", JSON.stringify(draft));
    expect(r.draft.copy.hook.length).toBe(150);
    expect(r.draft.slides).toEqual([]);
  });
  it("keeps 4-8 slides for a carousel", () => {
    const r: any = parseContentAnswer("draft", JSON.stringify(draft), "carousel");
    expect(r.draft.slides).toHaveLength(4);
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
});
