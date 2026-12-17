import { BadGatewayException } from "@nestjs/common";
import { describe, expect, it } from "vitest";
import { buildScenesPrompt, parseScenes } from "./scenes";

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
  it("clips a long scene to 600 characters", () => expect(parseScenes(`[T1_A]${"gold ".repeat(300)}[/T1_A][T1_B]A silver mine at dusk with lamps.[/T1_B]`, 1)[0][0].length).toBeLessThanOrEqual(600));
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
  it("leaves room for every title", () => expect(buildScenesPrompt(Array(10).fill("Gold")).maxTokens).toBeGreaterThanOrEqual(3000));
});
