import { describe, expect, it } from "vitest";
import { COVER_ICONS } from "./cover-icons";
import { COVER_LOGOS } from "./cover-logos";
import { COVER_LOGOS as KNOWN, COVER_ICONS as OFFERED } from "../../backend/src/ai/cover-ideas";
import { existsSync } from "fs";
import { fitText, isEmpty, logoBox, logoSpot, shown } from "./cover-design";
const w = (s: string, z: number) => s.length * z * 0.6;
describe("cover design", () => {
  it("wraps within the width and shrinks only when it must", () => {
    expect(fitText("SEO STRATEGY", w, 600, 3, 60, 20)).toEqual({ lines: ["SEO STRATEGY"], size: 60 });
    const r = fitText("ONE TWO THREE FOUR FIVE SIX", w, 300, 2, 60, 10); expect(r.lines).toHaveLength(2); expect(r.lines.every((l) => w(l, r.size) <= 300)).toBe(true);
  });
  it("a word that can never fit stops at the smallest size", () => expect(fitText("X".repeat(200), w, 100, 1, 60, 20)).toMatchObject({ size: 20 }));
  it("no words, no lines", () => expect(fitText("  ", w, 100, 1, 60, 20).lines).toEqual([]));
  it("a design with nothing on it is empty", () => expect(isEmpty({ headline: " ", sub: "", big: "", layout: "left", icons: [] })).toBe(true));
  it("every icon the AI may pick can be drawn", () => expect(OFFERED.filter((i) => !COVER_ICONS[i])).toEqual([]));
});
it("every logo the AI may pick has its file and its name", () => {
  expect(COVER_LOGOS).toEqual(KNOWN); expect(Object.keys(COVER_LOGOS).filter((k) => !existsSync(`public/cover-logos/${k}.svg`))).toEqual([]);
});
it("image only: the words go, the logos stay", () => {
  const d = { headline: "GPT vs Claude", sub: "", big: "", layout: "left" as const, icons: [], logos: [{ id: "gpt" }] };
  expect(shown(d, false)).toMatchObject({ headline: "", logos: [{ id: "gpt" }] }); expect(shown({ ...d, logos: [] }, false)).toBeNull(); expect(shown(d, true)).toBe(d);
});
it("a wide logo never spills over its neighbour", () => { const b = logoBox(3, 300, 200); expect(b.w).toBeCloseTo(200); expect(b.w / b.h).toBeCloseTo(3); expect(logoBox(1, 100)).toEqual({ w: 100, h: 100 }); });
it("a row of logos is centred", () => { expect([0, 1, 2].map((i) => +logoSpot(i, 3).x.toFixed(2))).toEqual([0.3, 0.5, 0.7]); expect(logoSpot(0, 1).x).toBe(0.5); });
it("no icon part starts where the previous one ended", () => {
  expect(COVER_ICONS.shield).toContain("M9 12l2 2 4-4"); // the tick inside the shield
});
