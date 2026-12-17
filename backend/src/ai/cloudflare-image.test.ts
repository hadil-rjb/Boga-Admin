import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { checkCloudflare, generateCloudflare, mapCloudflareError } from "./cloudflare-image";

const ACC = "0123456789abcdef0123456789abcdef", json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
const err = (code: number, message = "x") => ({ success: false, errors: [{ code, message }], result: null });

describe("free images (Cloudflare)", () => {
  it("crops the square to the shape, keeps the subject central, and sends no field its API refuses", async () => {
    const image = (await sharp({ create: { width: 1024, height: 1024, channels: 3, background: "#336699" } }).jpeg().toBuffer()).toString("base64"), sent: any[] = [];
    const f = async (u: string, i?: RequestInit) => { sent.push({ u, body: JSON.parse(String(i!.body)) }); return json({ success: true, result: { image } }); };
    const r = await generateCloudflare("tok-123456", { account: ACC, prompt: "A boat.", ratio: "16:9" }, f);
    await generateCloudflare("tok-123456", { account: ACC, prompt: "A boat.", ratio: "1:1" }, f);
    expect([r.width, r.height]).toEqual([1024, 576]);
    expect(sent[0].u).toBe(`https://api.cloudflare.com/client/v4/accounts/${ACC}/ai/run/@cf/black-forest-labs/flux-1-schnell`);
    expect(sent[0].body.prompt).toMatch(/^Wide shot.*above and below\. A boat\.$/); expect(sent[1].body).toEqual({ prompt: "A boat.", steps: 4 });
    await generateCloudflare("tok-123456", { account: ACC, prompt: "A boat.", ratio: "4:5" }, f); expect(sent[2].body.prompt).toMatch(/small margin around it\. A boat/); expect(sent[2].body.prompt).not.toMatch(/distance/); expect(Object.keys(sent[0].body)).toEqual(["prompt", "steps"]);
  });
  it("widens a dark square without cutting it, and falls back to a crop when the edges are light", async () => {
    const make = async (bg: string) => (await sharp({ create: { width: 1024, height: 1024, channels: 3, background: bg } }).composite([{ input: await sharp({ create: { width: 100, height: 1000, channels: 3, background: "#ff2030" } }).png().toBuffer(), left: 462, top: 12 }]).png().toBuffer()).toString("base64");
    const run = async (bg: string) => { const image = await make(bg); return generateCloudflare("tok-123456", { account: ACC, prompt: "A.", ratio: "16:9", wide: true }, async () => json({ success: true, result: { image } })); };
    const dark = await run("#080304"), light = await run("#e8e0d0");
    expect([dark.width, dark.height]).toEqual([1600, 900]); expect([light.width, light.height]).toEqual([1024, 576]);
    const at = async (x: number, y: number) => (await sharp(dark.buf).extract({ left: x, top: y, width: 1, height: 1 }).removeAlpha().raw().toBuffer())[0];
    expect(await at(800, 25)).toBeGreaterThan(180); expect(await at(800, 870)).toBeGreaterThan(180); // both ends of the tall bar are there
    expect(await at(20, 450)).toBeLessThan(20);
  });
  it("with reference pictures, uses the model that can look at them, in the shape asked for", async () => {
    const image = (await sharp({ create: { width: 896, height: 1120, channels: 3, background: "#336699" } }).jpeg().toBuffer()).toString("base64"), sent: any[] = [];
    const r = await generateCloudflare("tok-123456", { account: ACC, prompt: "A boat.", ratio: "4:5", refs: [Buffer.from("a"), Buffer.from("b")] }, async (u, i) => { sent.push({ u, i }); return json({ success: true, result: { image } }); });
    const f = sent[0].i.body as FormData; expect(sent[0].u).toMatch(/flux-2-klein-4b$/); expect(f.get("prompt")).toMatch(/A boat\..*earlier visuals of the same brand/s); expect(f.get("input_image_1")).toBeTruthy(); expect(f.get("input_image_2")).toBeNull();
    expect(Number(f.get("width")) / Number(f.get("height"))).toBeCloseTo(0.8, 1); expect(Number(f.get("width")) % 16).toBe(0); expect(sent[0].i.headers["Content-Type"]).toBeUndefined(); expect(r.model).toMatch(/klein/);
  });
  it("goes back to the first model when that one refuses, but not when the day's images are used up", async () => {
    const image = (await sharp({ create: { width: 1024, height: 1024, channels: 3, background: "#336699" } }).jpeg().toBuffer()).toString("base64"), o = { account: ACC, prompt: "A boat.", ratio: "1:1", refs: [Buffer.from("a")] };
    const r = await generateCloudflare("tok-123456", o, async (u) => (/klein/.test(u) ? json(err(5006, "bad input"), 400) : json({ success: true, result: { image } }))); expect(r.model).toMatch(/schnell/);
    let n = 0; await expect(generateCloudflare("tok-123456", o, async () => { n++; return json(err(3036), 429); })).rejects.toThrow(/used up/); expect(n).toBe(1);
  });
  it("tries a dropped connection once more, then says so", async () => {
    let n = 0; await checkCloudflare(ACC, "tok-123456", async () => { if (!n++) throw new TypeError("fetch failed"); return json({ success: true, result: [] }); });
    expect(n).toBe(2); n = 0;
    await expect(checkCloudflare(ACC, "tok-123456", async () => { n++; throw new TypeError("fetch failed"); })).rejects.toThrow(/Could not reach/); expect(n).toBe(2);
  });
  it("explains the daily limit, a bad token and a wrong account, never with a 401", () => {
    expect(mapCloudflareError(429, err(3036)).message).toMatch(/midnight UTC/);
    expect(mapCloudflareError(429, err(4006, "you have used up your daily free allocation of 10,000 neurons")).message).toMatch(/midnight UTC/);
    expect(mapCloudflareError(429, err(3040)).message).toMatch(/busy/);
    expect(mapCloudflareError(401, err(10000)).getStatus()).toBe(400);
    expect(mapCloudflareError(404, err(7003)).message).toMatch(/Account ID/);
  });
  it("checking a token makes no image and never repeats the token", async () => {
    let url = ""; await checkCloudflare(ACC, "tok-123456", async u => { url = u; return json({ success: true, result: [] }); });
    expect(url).toMatch(/models\/search/);
    await expect(checkCloudflare(ACC, "tok-123456", async () => json(err(1, "bad tok-123456"), 400))).rejects.toThrow("bad •••");
  });
});
