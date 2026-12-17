import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { buildStylePrompt, contactSheet, parseVisualStyle, refPicture } from "./visual-style";

const pic = (c: string, w = 300, h = 200) => sharp({ create: { width: w, height: h, channels: 4, background: c } }).png().toBuffer();
describe("the style of a brand's earlier visuals", () => {
  it("shows them all on one numbered sheet", async () => {
    const m = await sharp(await contactSheet([await pic("#ff0000"), await pic("#00ff00", 100, 900), Buffer.from("nope")])).metadata(); expect(m.format).toBe("jpeg"); expect(m.width).toBeLessThanOrEqual(1400); expect(m.height).toBeGreaterThan(100);
  });
  it("asks for the brand's own visuals, not portraits, logos or light effects, and a style without subjects", () => {
    const p = buildStylePrompt(12, "a broker"); for (const x of ["12", "a broker", "portraits", "logos", "streaks", "materials", "JSON"]) expect(p.system + p.user).toContain(x);
  });
  it("reads the answer: only real numbers, known kinds, short texts", () => {
    const r = parseVisualStyle('Here: {"pictures":[{"n":2,"kind":"element","what":"stacked gold bars"},{"n":99,"kind":"element","what":"x"},{"n":1,"kind":"scene","what":"a mosque at night"},{"n":3,"kind":"logo","what":"y"},{"n":2,"kind":"element","what":"again"}],"element":"Glossy   3D renders","scene":"Dark, cinematic"}', 5);
    expect(r).toEqual({ pictures: [{ n: 2, kind: "element", what: "stacked gold bars" }, { n: 1, kind: "scene", what: "a mosque at night" }], element: "Glossy 3D renders", scene: "Dark, cinematic" });
    expect(parseVisualStyle('{"pictures":[]}', 5)).toEqual({ pictures: [], element: "", scene: "" }); expect(() => parseVisualStyle("sorry", 5)).toThrow(/try again/);
  });
  it("a reference is small, opaque, and on the backdrop asked for", async () => {
    const b = await refPicture(await pic("#00000000", 2000, 1000), [62, 207, 92]), m = await sharp(b).metadata(); expect(Math.max(m.width!, m.height!)).toBeLessThan(512); expect(m.hasAlpha).toBe(false); const d = await sharp(b).raw().toBuffer(); expect(Math.abs(d[1] - 207)).toBeLessThan(6);
  });
});
