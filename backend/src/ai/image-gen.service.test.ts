import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { encrypt } from "../common/crypto";
import { HOURLY_LIMIT, ImageGenService } from "./image-gen.service";

// Mongoose decorators need type metadata that vitest (esbuild) does not emit
vi.mock("../articles/article.schema", () => ({ Article: class Article {} }));
vi.mock("../media/media.schema", () => ({ Media: class Media {} }));
vi.mock("./ai-settings.schema", () => ({ AiSettings: class AiSettings {} }));

const REF = "a".repeat(24);
const SECRET = "test-secret-for-images", me = { id: "u1", name: "U" };
let covers: any[], doc: any, svc: ImageGenService, prompts: string[], png: Buffer;
beforeEach(async () => {
  png ??= await sharp({ create: { width: 1344, height: 768, channels: 3, background: "#112233" } }).png().toBuffer();
  prompts = [];
  covers = await Promise.all(["own", "a", "b"].map(async (slug, i) => ({ slug, img: `data:image/png;base64,${(await sharp({ create: { width: 64, height: 36, channels: 3, background: { r: 40 * i, g: 0, b: 0 } } }).png().toBuffer()).toString("base64")}` })));
  doc = { hfKey: encrypt("hf_secretkey", SECRET), hfModel: "black-forest-labs/FLUX.1-schnell", openaiImageKey: encrypt("sk-secretkey", SECRET), openaiImageModel: "gpt-image-2", geminiImageKey: encrypt("AQ.secretkey", SECRET), geminiImageModel: "gemini-nano-banana-3", cloudflareImageKey: encrypt("cf-secretkey", SECRET), cloudflareAccountId: "a".repeat(32), imageKeywords: "soft glass", imageNegative: "", coverProfile: { ratio: "16:9", palette: ["#112233"] } };
  svc = new ImageGenService({ findOne: () => ({ select: async () => doc }) } as any, { getOrThrow: () => SECRET } as any, { find: () => ({ sort: () => ({ limit: () => ({ select: () => ({ lean: async () => covers }) }) }) }) } as any, { installed: () => false } as any, { findById: (id: string) => ({ select: () => ({ lean: async () => (id === REF ? { data: png, mime: "image/png" } : null) }) }) } as any);
  svc.makeClient = () => ({ textToImage: async (a: any) => { prompts.push(a.inputs); return new Blob([new Uint8Array(png)]); } });
  svc.fetch = async (_u, i) => { prompts.push(JSON.parse(String(i!.body)).prompt); return new Response(JSON.stringify({ data: [{ b64_json: png.toString("base64") }] })); };
});

describe("ImageGenService", () => {
  it("uses FLUX by default, the others only when asked", async () => {
    expect((await svc.generate({ prompt: "a red boat" }, me)).model).toMatch(/FLUX/);
    expect((await svc.generate({ prompt: "a red boat", provider: "openai" }, me)).model).toBe("gpt-image-2");
    svc.fetch = async () => new Response(JSON.stringify({ steps: [{ type: "model_output", content: [{ type: "image", data: png.toString("base64") }] }] }));
    expect((await svc.generate({ prompt: "a red boat", provider: "gemini" }, me)).model).toBe("gemini-nano-banana-3");
    svc.fetch = async () => new Response(JSON.stringify({ success: true, result: { image: png.toString("base64") } }));
    expect((await svc.generate({ prompt: "a red boat", provider: "cloudflare" }, me)).model).toMatch(/^@cf/);
  });
  it("blog images follow the cover style, social images the brand's palette, and the look can be turned off", async () => {
    await svc.generate({ prompt: "a red boat" }, me);
    await svc.generate({ prompt: "a red boat", use: "social", palette: ["#FF0000"] }, me);
    await svc.generate({ prompt: "a red boat", style: false }, me);
    expect(prompts[0]).toContain("soft glass"); expect(prompts[0]).toContain("palette");
    expect(prompts[1]).toContain("bright red"); expect(prompts[1]).not.toContain("soft glass");
    expect(prompts[2]).toBe("a red boat.");
  });
  it("shows Gemini the latest covers, except the article's own, and only when the look is on", async () => {
    const sent: any[] = [];
    svc.fetch = async (_u, i) => { sent.push(JSON.parse(String(i!.body)).input); return new Response(JSON.stringify({ steps: [{ type: "model_output", content: [{ type: "image", data: png.toString("base64") }] }] })); };
    await svc.generate({ prompt: "a red boat", provider: "gemini", slug: "own" }, me);
    await svc.generate({ prompt: "a red boat", provider: "gemini", style: false }, me);
    expect(sent[0].filter((x: any) => x.type === "image")).toHaveLength(2); expect(sent[0][0].text).toContain("a red boat");
    expect(sent[1]).toBe("a red boat.");
  });
  it("social images follow the brand's look in words", async () => {
    await svc.generate({ prompt: "a gold coin", use: "social", palette: ["#0000FF"], look: "Glossy 3D objects on royal blue" }, me);
    expect(prompts[0]).toMatch(/^Glossy 3D objects on royal blue\. Colour palette: .*a gold coin\.$/);
  });
  it("edits a picture with Gemini or OpenAI, as it was asked, and refuses with a free model at no cost", async () => {
    const image = `data:image/png;base64,${(await sharp({ create: { width: 400, height: 500, channels: 3, background: "#ff0000" } }).png().toBuffer()).toString("base64")}`, sent: any[] = [];
    svc.fetch = async (u, i) => { sent.push({ u, b: i!.body, h: i!.headers }); return new Response(JSON.stringify(/openai/.test(u) ? { data: [{ b64_json: png.toString("base64") }] } : { steps: [{ type: "model_output", content: [{ type: "image", data: png.toString("base64") }] }] })); };
    await expect(svc.generate({ prompt: "make it night", image, provider: "cloudflare", use: "social" }, me)).rejects.toThrow(/Gemini or OpenAI/); expect((await svc.options(me)).left).toBe(HOURLY_LIMIT);
    const g = await svc.generate({ prompt: "make it night", image, provider: "gemini", use: "social" }, me); expect(g.width / g.height).toBeCloseTo(0.8, 1);
    expect(JSON.parse(sent[0].b)).toMatchObject({ input: [{ text: expect.stringContaining("make it night") }, { type: "image" }], response_format: { aspect_ratio: "4:5" } });
    await svc.generate({ prompt: "make it night", image, provider: "openai", use: "social" }, me);
    expect(sent[1].u).toMatch(/images\/edits$/); expect(sent[1].b.get("prompt")).toBe("make it night"); expect(sent[1].b.get("image[]").size).toBeGreaterThan(100); expect(sent[1].h["Content-Type"]).toBeUndefined();
  });
  const onPlain = (bg: string, obj = true) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="${bg}"/>${obj ? '<circle cx="200" cy="200" r="90" fill="#c8202c"/>' : ""}</svg>`)).png().toBuffer();
  it("an element comes without its background, trimmed, and its prompt asks for a plain backdrop instead of the brand's look", async () => {
    const pic = await onPlain("#d6d6d6"); svc.makeClient = () => ({ textToImage: async (a: any) => { prompts.push(a.inputs); return new Blob([new Uint8Array(pic)]); } });
    const r = await svc.generate({ prompt: "A red bauble", cutout: true, use: "social", palette: ["#0000ff"] }, me); expect(r.width).toBeLessThan(200); expect(r.cut).toBe(true); const { data } = await sharp(Buffer.from(r.image.split(",")[1], "base64")).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); expect(data[3]).toBe(0);
    expect(prompts[0]).toMatch(/plain, seamless/); expect(prompts[0]).not.toMatch(/palette/);
  });
  it("a free model that drew a scene is asked once more, a paid one isn't; it counts as one image", async () => {
    const [scene, plain] = [await onPlain("#c8202c", false), await onPlain("#d6d6d6")]; let n = 0; svc.makeClient = () => ({ textToImage: async () => new Blob([new Uint8Array(n++ ? plain : scene)]) });
    const r = await svc.generate({ prompt: "A red bauble", cutout: true }, me); expect(n).toBe(2); expect(r.left).toBe(HOURLY_LIMIT - 1);
    let m = 0; svc.fetch = async () => { m++; return new Response(JSON.stringify({ data: [{ b64_json: scene.toString("base64") }] })); }; await expect(svc.generate({ prompt: "A red bauble", cutout: true, provider: "openai" }, me)).rejects.toThrow(/plain background/); expect(m).toBe(1);
  });
  it("an element the plain-backdrop way can't free is freed by the model, without drawing again", async () => {
    const scene = await onPlain("#c8202c", false); let n = 0; svc.makeClient = () => ({ textToImage: async () => { n++; return new Blob([new Uint8Array(scene)]); } });
    (svc as any).matting = { installed: () => true, cut: async () => ({ buf: png, width: 50, height: 60 }) }; const r = await svc.generate({ prompt: "A red bauble", cutout: true }, me); expect(n).toBe(1); expect([r.width, r.cut]).toEqual([50, true]);
  });
  it("the brand's earlier visuals go with the request, on the same backdrop, and its style in words", async () => {
    const pic = await onPlain("#d6d6d6"), sent: any[] = []; svc.fetch = async (u, i) => { sent.push({ u, f: i!.body }); return new Response(JSON.stringify({ success: true, result: { image: pic.toString("base64") } })); };
    await svc.generate({ prompt: "A red bauble", cutout: true, use: "social", provider: "cloudflare", refs: [REF, "b".repeat(24)], look: "Glossy 3D renders" } as any, me);
    expect(sent[0].u).toMatch(/klein/); expect(sent[0].f.get("prompt")).toMatch(/A red bauble\. Glossy 3D renders\. Shown whole/); expect(sent[0].f.get("input_image_0")).toBeTruthy(); expect(sent[0].f.get("input_image_1")).toBeNull();
  });
  it("parallel calls never pass the hourly limit", async () => {
    for (let i = 0; i < HOURLY_LIMIT - 2; i++) await svc.generate({ prompt: "a red boat" }, me);
    const r = await Promise.allSettled([1, 2, 3, 4].map(() => svc.generate({ prompt: "a red boat" }, me)));
    expect(r.filter(x => x.status === "fulfilled")).toHaveLength(2);
    expect((await svc.options(me)).left).toBe(0);
    expect((await svc.options({ id: "u2", name: "V" })).left).toBe(HOURLY_LIMIT);
  });
  it("a fifth image at once is refused, and a missing key costs nothing", async () => {
    const r = await Promise.allSettled([1, 2, 3, 4, 5].map(() => svc.generate({ prompt: "a red boat" }, me)));
    expect(r.filter(x => x.status === "rejected")).toHaveLength(1);
    doc.hfKey = undefined;
    await expect(svc.generate({ prompt: "a red boat" }, me)).rejects.toThrow(/Settings → AI images/);
    expect((await svc.options(me)).left).toBe(HOURLY_LIMIT - 4);
  });
  it("an image refused because the free ones are used up is not counted", async () => {
    svc.fetch = async () => new Response(JSON.stringify({ success: false, errors: [{ code: 3036, message: "x" }] }), { status: 429 });
    await expect(svc.generate({ prompt: "a red boat", provider: "cloudflare" }, me)).rejects.toThrow(/midnight UTC/); expect((await svc.options(me)).left).toBe(HOURLY_LIMIT);
  });
  it("options never carry a key", async () => { expect(JSON.stringify(await svc.options(me))).not.toMatch(/secretkey|hf_|sk-|AQ\.|last4/i); });
});
