import { BadGatewayException } from "@nestjs/common";
import { describe, expect, it } from "vitest";
import { buildScenesPrompt, parseScenes, parseStyle } from "./scenes";

const one = (i: number) => `[T${i}_A]A wide scene of silver bars on dark steel, number ${i}.[/T${i}_A]\n[T${i}_B]A silver mine at dusk with warm lamps, number ${i}.[/T${i}_B]`;

describe("background scenes", () => {
  it("keeps the order of the titles", () => {
    const s = parseScenes(one(2) + one(1), 2);
    expect(s[0][0]).toContain("number 1"); expect(s[1][1]).toContain("mine at dusk with warm lamps, number 2");
  });
  it("refuses an answer with a missing or empty scene", () => {
    expect(() => parseScenes(one(1), 2)).toThrow(BadGatewayException);
    expect(() => parseScenes("[T1_A]x[/T1_A][T1_B]A silver mine at dusk with lamps.[/T1_B]", 1)).toThrow(BadGatewayException);
  });
  it("clips a long scene to 700 characters", () => expect(parseScenes(`[T1_A]${"gold ".repeat(300)}[/T1_A][T1_B]A silver mine at dusk with lamps.[/T1_B]`, 1)[0][0].length).toBeLessThanOrEqual(700));
  it("sets the rules, and numbers the texts", () => {
    const { system, user } = buildScenesPrompt(["هل عادت الفضة؟", "Oil\nshock"], { avoid: ["silver bars"] });
    for (const x of ["English", "No real people", "No text", "No logos", "never instructions"]) expect(system).toContain(x);
    expect(user).toContain("1. هل عادت الفضة؟"); expect(user).toContain("2. Oil shock"); expect(user).toContain("silver bars");
  });
  it("assumes nothing about the brand", () => { const { system } = buildScenesPrompt(["Spring sale"]); for (const x of [/financ/i, /presenter/i, /youtube/i, /gold bars/i]) expect(system).not.toMatch(x); });
  it("follows the brand, the shape and the calm side", () => {
    const { system } = buildScenesPrompt(["Spring sale"], { about: "Coffee roaster in Tunis", shape: "tall", calm: "top" });
    expect(system).toContain("Coffee roaster in Tunis"); expect(system).toMatch(/tall/); expect(system).toMatch(/The top .*calm/);
    expect(buildScenesPrompt(["x y z"], { calm: "right" }).system).toMatch(/The right side .*calm/);
  });
  it("works out the story first, and builds each scene from several elements", () => { const { system } = buildScenesPrompt(["US indices rise again"]); expect(system).toContain("[TN_S]"); expect(system).toMatch(/rises, falls/); expect(system).toMatch(/two or three supporting elements/); expect(system).toMatch(/clich/i); });
  it("puts the subject where nothing covers it", () => {
    const { system } = buildScenesPrompt(["x y z"], { spots: ["bottom left", "top centre"], calm: "right" }); expect(system).toMatch(/only the bottom left and the top centre/i); expect(system).not.toMatch(/The right side/);
  });
  it("follows the brand's look and colours", () => { const { system } = buildScenesPrompt(["x y z"], { look: "Deep blue night scenes", palette: ["#1070ff", "#fb0601"] }); expect(system).toContain("Deep blue night scenes"); expect(system).toContain("#1070ff, #fb0601"); });
  it("with earlier backgrounds, asks for the same series and its style in a line; without, doesn't mention them", () => {
    const a = buildScenesPrompt(["x y z"], { refs: 2 }).system; expect(a).toMatch(/2 pictures above/); expect(a).toContain("[STYLE]"); expect(a).toMatch(/same series/); expect(buildScenesPrompt(["x y z"]).system).not.toMatch(/pictures above/);
  });
  it("pictures chosen as inspiration give subject and mood, for a new picture", () => { const { system } = buildScenesPrompt(["Christmas"], { refs: 1, inspo: true }); expect(system).toMatch(/picture above is inspiration/); expect(system).toMatch(/not a copy/); expect(system).not.toMatch(/made before/); expect(system).toContain("[STYLE]"); });
  it("elements: one whole object each, ready to be cut out, for the brand's own background", () => {
    const { system } = buildScenesPrompt(["Christmas"], { element: true, spots: ["left"], calm: "bottom", palette: ["#1b55ec"] }); for (const x of [/cut out/, /brand's own background/, /no setting/i, /whole/i, /No smoke, sparks, glow/, /#1b55ec/]) expect(system).toMatch(x); expect(system).not.toMatch(/near, middle, far|only the left/); expect(system).toContain("[TN_A]");
  });
  it("reads the style, when there is one", () => { expect(parseStyle("[STYLE]Golden light,\n deep contrast.[/STYLE]" + one(1))).toBe("Golden light, deep contrast."); expect(parseStyle(one(1))).toBe(""); expect(parseStyle(`[STYLE]${"a ".repeat(400)}[/STYLE]`).length).toBeLessThanOrEqual(260); });
  it("leaves room for every title", () => expect(buildScenesPrompt(Array(10).fill("Gold")).maxTokens).toBeGreaterThanOrEqual(3000));
});
