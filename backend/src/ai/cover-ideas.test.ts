import { describe, expect, it } from "vitest";
import { formatCover, parseCover } from "./cover-ideas";

const answer = (o: Record<string, string>) => Object.entries({ VISUAL: "A glossy black hourglass with glowing red sand, chrome rings at both ends.", SETTING: "Near-black studio.", COMPOSITION: "Hourglass in the centre.", HEADLINE: "Right on time.", LAYOUT: "left", ...o }).map(([k, v]) => `[${k}]${v}[/${k}]`).join("\n");
const cover = (o: Record<string, string> = {}) => parseCover(answer(o), "16:9")!;
describe("cover prompt", () => {
  it("drops unknown icons and the final full stop, and an answer without a picture", () => {
    expect(cover({ ICONS: "clock, unicorn, clock" })).toMatchObject({ headline: "Right on time", icons: ["clock"], logos: [], layout: "left" });
    expect(parseCover(answer({ VISUAL: "short" }), "16:9")).toBeNull();
  });
  it("split needs exactly two words", () => { expect(cover({ LAYOUT: "split" }).layout).toBe("left"); expect(cover({ LAYOUT: "split", HEADLINE: "Trust Convert" }).layout).toBe("split"); });
  it("never shows the big word twice", () => { expect(cover({ BIG: "SEO", HEADLINE: "Fintech SEO playbook" }).big).toBe(""); expect(cover({ BIG: "AI", HEADLINE: "Paid faster" }).big).toBe("AI"); });
  it("keeps only known logos, in order, under a title on top", () => {
    expect(cover({ LOGOS: "gpt, Gemini, constructor, acme, claude, gpt", LAYOUT: "statement" })).toMatchObject({ logos: ["gpt", "gemini", "claude"], layout: "top" });
  });
  it("says everything in words: picture, text, logos and their places", () => {
    const t = formatCover(cover({ LOGOS: "gpt, gemini, claude", HEADLINE: "Match model to task" }));
    for (const x of ["VISUAL\nA glossy black hourglass", "COMPOSITION\nHourglass in the centre.", "Title: Match model to task", "Position: top", "GPT (OpenAI): left", "Gemini: centre", "Claude: right", "Style: large 3D", "FORMAT\n16:9"]) expect(t).toContain(x);
    expect(formatCover(cover({ HEADLINE: "" }))).toMatch(/TEXT\nnone\n\nLOGOS\nnone/);
  });
});
