import { describe, expect, it } from "vitest";
import { formatCover, type CoverSpec } from "../../backend/src/ai/cover-ideas";
import { readPrompt } from "./cover-prompt";

const spec: CoverSpec = { visual: "A wide black podium.", setting: "Red halo.", composition: "Podium in the centre.", ratio: "16:9", alt: "", headline: "Match model to task", sub: "", big: "AI", layout: "top", logos: ["gpt", "gemini", "claude"], logoStyle: "hero", icons: [] };
const text = formatCover(spec), ids = (t: string) => [...readPrompt(t).design.logos!].sort((a, b) => a.x! - b.x!).map((l) => l.id);
describe("readPrompt", () => {
  it("reads back exactly what the AI wrote, for every layout and style", () => {
    const r = readPrompt(text);
    expect(r).toMatchObject({ image: "A wide black podium. Red halo. Podium in the centre.", ratio: "16:9", unknown: [] });
    expect(r.design).toMatchObject({ headline: "Match model to task", sub: "", big: "AI", layout: "top", logoStyle: "hero", logoSize: 1, logoWhite: false, icons: [] }); expect(ids(text)).toEqual(["gpt", "gemini", "claude"]);
    for (const layout of ["left", "top", "split", "statement"] as const) expect(readPrompt(formatCover({ ...spec, layout })).design.layout).toBe(layout);
    expect(readPrompt(formatCover({ ...spec, logoStyle: "badge", icons: ["clock"] })).design).toMatchObject({ logoStyle: "badge", icons: ["clock"] });
    expect(readPrompt(formatCover({ ...spec, headline: "", big: "", logos: [] })).design).toMatchObject({ headline: "", logos: [] });
  });
  it("follows what is edited: words, places, colours, logos added or taken out", () => {
    expect(readPrompt(text.replace("Match model to task", "Pick: the right one")).design.headline).toBe("Pick: the right one");
    expect(ids(text.replace("(OpenAI): left", "(OpenAI): centre").replace("Gemini: centre", "Gemini: left"))).toEqual(["gemini", "gpt", "claude"]);
    expect(readPrompt(text.replace("Claude: right\n", "")).design.logos).toHaveLength(2);
    expect(readPrompt(text.replace("brand colors", "white").replace("Size: medium", "Size: large")).design).toMatchObject({ logoWhite: true, logoSize: 1.2 });
    expect(readPrompt(text.replace("Gemini: centre", "Visa: centre\nLinkedIn: right"))).toMatchObject({ unknown: ["LinkedIn"] });
  });
  it("understands a prompt written by hand, with or without headings", () => {
    expect(readPrompt("A chess knight in red light.\n\nAspect ratio: 16:9")).toMatchObject({ image: "A chess knight in red light.", design: { headline: "", logos: [] } });
    const r = readPrompt("Un cavalier noir\n\nTexte\nTitre: « Stratégie SEO »\nPosition: gauche\n\nLogos\nChatGPT: droite"); expect(r.image).toBe("Un cavalier noir");
    expect(r.design).toMatchObject({ headline: "Stratégie SEO", layout: "left" }); expect(r.design.logos).toMatchObject([{ id: "gpt", x: 0.7 }]);
  });
});
