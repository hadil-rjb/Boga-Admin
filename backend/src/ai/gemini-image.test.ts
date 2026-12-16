import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { geminiImageModels, geminiRatio, generateGemini, mapGeminiError } from "./gemini-image";

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
const pic = async (c: string) => (await sharp({ create: { width: 1344, height: 756, channels: 3, background: c } }).jpeg().toBuffer()).toString("base64");
const o = { model: "gemini-nano-banana-3", prompt: "a boat", ratio: "16:9" };

describe("Gemini images", () => {
  it("asks for the nearest shape Gemini makes", () => {
    expect(geminiRatio("1.91:1")).toBe("16:9"); expect(geminiRatio("1080:1350")).toBe("4:5"); expect(geminiRatio("1:3")).toBe("9:16"); expect(geminiRatio("3:1")).toBe("21:9");
  });
  it("sends the key in a header, asks Google not to store, and takes the final image, not a draft", async () => {
    const red = await pic("#ff0000"), blue = await pic("#0000ff"); let url = "", init: any;
    const r = await generateGemini("AQ.key", o, async (u, i) => { url = u; init = i; return json({ status: "completed", steps: [{ type: "thought", summary: [{ type: "image", data: red }] }, { type: "model_output", content: [{ type: "text", text: "Here" }, { type: "image", data: blue }] }] }); });
    expect(url).not.toContain("AQ.key"); expect(init.headers["x-goog-api-key"]).toBe("AQ.key");
    expect(JSON.parse(init.body)).toMatchObject({ store: false, response_format: { type: "image", aspect_ratio: "16:9", image_size: "1K" } });
    const { channels } = await sharp(r.buf).stats(); expect(channels[2].mean).toBeGreaterThan(200); expect(channels[0].mean).toBeLessThan(60);
  });
  it("says so when Gemini answers with words only", async () => {
    await expect(generateGemini("k-123456", o, async () => json({ steps: [{ type: "model_output", content: [{ type: "text", text: "No" }] }] }))).rejects.toThrow(/didn't make an image/);
  });
  it("lists image models only, the default first", async () => {
    const r = await geminiImageModels("k-123456", async () => json({ models: ["gemini-4-neon", "gemini-3-pro-image", "gemini-nano-banana-3", "imagen-4"].map(n => ({ name: "models/" + n })) }));
    expect(r.map(m => m.id)).toEqual(["gemini-nano-banana-3", "gemini-3-pro-image"]);
  });
  it("explains errors, never answers 401 and never repeats the key", async () => {
    expect(mapGeminiError(401, { error: { code: "authentication" } }).getStatus()).toBe(400);
    expect(mapGeminiError(400, { error: { code: 400, status: "INVALID_ARGUMENT", details: [{ reason: "API_KEY_INVALID" }] } }).message).toMatch(/rejected the key/);
    expect(mapGeminiError(400, { error: { code: "safety" } }).message).toMatch(/Reword/);
    expect(mapGeminiError(400, { error: { code: "failed_precondition" } }).getStatus()).toBe(402);
    await expect(geminiImageModels("weird/key+1", async () => json({ error: { code: "invalid_request", message: "bad weird/key+1" } }, 400))).rejects.toThrow("bad •••");
  });
});
