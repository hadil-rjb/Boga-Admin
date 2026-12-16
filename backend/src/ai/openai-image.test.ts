import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { colorName, composePrompt, mapHfError, redact } from "./hf";
import { validRatio } from "./dto/ai.dto";
import { generateOpenAi, mapOpenAiError, openAiImageModels, openAiSize } from "./openai-image";

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
const png = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: "#3366cc" } }).png().toBuffer();

describe("OpenAI images", () => {
  it("asks flexible models for the exact shape, the others for the nearest standard size", () => {
    expect(openAiSize("16:9", "gpt-image-2.5-sunburst")).toBe("1536x864");
    expect(openAiSize("9:16", "gpt-image-2")).toBe("864x1536");
    expect(openAiSize("4:5", "gpt-image-1.5")).toBe("1024x1536");
    expect(openAiSize("1:1", "gpt-image-2.6-flare")).toBe("1024x1024");
  });
  it("crops the answer to the requested shape", async () => {
    let sent: any;
    const b64 = (await png(1536, 1024)).toString("base64");
    const r = await generateOpenAi("sk-x", { model: "gpt-image-1.5", prompt: "a", ratio: "16:9" }, async (_u, i) => { sent = JSON.parse(String(i!.body)); return json({ data: [{ b64_json: b64 }] }); });
    expect(sent).toMatchObject({ model: "gpt-image-1.5", size: "1536x1024", n: 1 });
    expect(r.width / r.height).toBeCloseTo(16 / 9, 1);
  });
  it("lists image models only, the default first", async () => {
    const r = await openAiImageModels("sk-x", async () => json({ data: [{ id: "gpt-5" }, { id: "gpt-image-2" }, { id: "gpt-image-2.5-sunburst" }] }));
    expect(r.map(m => m.id)).toEqual(["gpt-image-2.5-sunburst", "gpt-image-2"]);
  });
  it("never answers 401 and never repeats a key", () => {
    expect(mapOpenAiError(401, { error: { message: "Incorrect API key provided: sk-proj-abcd1234" } }).getStatus()).toBe(400);
    expect(mapOpenAiError(400, { error: { message: "bad key sk-proj-abcd1234 here" } }).message).not.toContain("abcd1234");
    expect(mapHfError({ status: 500, message: "token hf_ABCDEFGH failed" }).message).not.toContain("ABCDEFGH");
    expect(redact("token hf_ABCDEFGH no")).toBe("token ••• no");
  });
  it("explains no credit and blocked prompts", () => {
    expect(mapOpenAiError(429, { error: { code: "insufficient_quota" } }).getStatus()).toBe(402);
    expect(mapOpenAiError(400, { error: { code: "moderation_blocked" } }).message).toMatch(/Reword/);
  });
});
describe("image requests", () => {
  it("accepts shapes between 1:3 and 3:1 only", () => {
    for (const r of ["16:9", "1.91:1", "0.56:1", "1080:1350"]) expect(validRatio(r), r).toBe(true);
    for (const r of ["0:0", "1:0", "99:1", "1:9", "x", ""]) expect(validRatio(r), r).toBe(false);
  });
  it("keeps the brand style when the prompt is very long", () => {
    const p = composePrompt("word ".repeat(600), "soft glass", ["#FD0E35"]);
    expect(p.length).toBeLessThanOrEqual(1400); expect(p).toMatch(/^soft glass\. Colour palette: bright red\. word word/);
  });
  it("names colours, which image models understand better than codes", () => {
    expect(["#0B0B0D", "#C80A1E", "#FFFFFF", "#1A1F40"].map(colorName)).toEqual(["black", "crimson red", "white", "navy blue"]);
  });
});
