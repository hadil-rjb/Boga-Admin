import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MattingService } from "./matting.service";

const S = 240, url = (b: Buffer) => `data:image/png;base64,${b.toString("base64")}`;
const draw = (inner: string, bg = "#0b2a6b") => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}"><rect width="${S}" height="${S}" fill="${bg}"/>${inner}</svg>`)).png().toBuffer();
/** What the model answers: a mask, white where the object is */
const mask = (inner: string) => draw(inner, "#000");
let dir: string, svc: MattingService;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "mat-")); svc = new MattingService(); });
afterEach(() => { svc.onModuleDestroy(); rmSync(dir, { recursive: true, force: true }); });
/** Installed, with a worker that answers this mask */
const answers = (m: Buffer) => { svc.installed = () => true; svc.mask = async () => m; };

describe("removing a picture's background", () => {
  it("keeps the object the model found, trimmed, and says where it was", async () => {
    answers(await mask(`<rect x="60" y="30" width="120" height="180" fill="#fff"/>`));
    const r = await svc.remove(url(await draw(`<rect x="60" y="30" width="120" height="180" fill="#c8202c"/>`)), true);
    expect(r.width).toBeGreaterThanOrEqual(120); expect(r.width).toBeLessThan(134); expect(r.box.x).toBeCloseTo(0.24, 1); expect(r.box.h).toBeCloseTo(0.76, 1); expect(r.source).toEqual({ width: S, height: S });
    const { data, info } = await sharp(Buffer.from(r.image.split(",")[1], "base64")).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); expect(data[3]).toBe(0); expect(data[((info.height >> 1) * info.width + (info.width >> 1)) * 4 + 3]).toBe(255);
  });
  it("keeps the whole frame when asked not to trim", async () => {
    answers(await mask(`<circle cx="120" cy="120" r="50" fill="#fff"/>`)); const r = await svc.remove(url(await draw(`<circle cx="120" cy="120" r="50" fill="#c8202c"/>`)), false);
    expect([r.width, r.height, r.box]).toEqual([S, S, { x: 0, y: 0, w: 1, h: 1 }]);
  });
  it("takes the old background's colour out of soft edges", async () => {
    answers(await sharp(await mask(`<circle cx="120" cy="120" r="60" fill="#fff"/>`)).blur(4).png().toBuffer());
    const r = await svc.remove(url(await sharp(await draw(`<circle cx="120" cy="120" r="60" fill="#e02020"/>`)).blur(4).png().toBuffer()), false), { data } = await sharp(Buffer.from(r.image.split(",")[1], "base64")).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let edge = 0, blue = 0; for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 40 && data[i + 3] < 200) { edge++; if (data[i + 2] > data[i] * 0.45) blue++; } expect(edge).toBeGreaterThan(50); expect(blue / edge).toBeLessThan(0.1);
  });
  it("a mask that is a little too wide leaves no line of the old background", async () => {
    answers(await mask(`<circle cx="120" cy="120" r="61.5" fill="#fff"/>`)); const r = await svc.remove(url(await draw(`<circle cx="120" cy="120" r="60" fill="#e02020"/>`, "#d6d6d6")), false), { data } = await sharp(Buffer.from(r.image.split(",")[1], "base64")).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let line = 0, kept = 0; for (let i = 0; i < data.length; i += 4) { if (data[i + 3] > 110 && data[i + 1] > 110) line++; if (data[i + 3] > 200) kept++; } expect(line).toBeLessThan(12); expect(kept).toBeGreaterThan(Math.PI * 57 * 57);
  });
  it("says so when there is no object, or nothing but the object", async () => {
    const pic = url(await draw("")); answers(await mask("")); await expect(svc.remove(pic, true)).rejects.toThrow(/No clear object/); answers(await mask(`<rect width="${S}" height="${S}" fill="#fff"/>`)); await expect(svc.remove(pic, true)).rejects.toThrow(/No clear object/);
  });
  it("without the model: a plain backdrop of any colour still goes, a scene is refused with what to install", async () => {
    svc.installed = () => false;
    const r = await svc.remove(url(await draw(`<circle cx="120" cy="120" r="50" fill="#e8b923"/>`)), true); expect(r.width).toBeLessThan(115); expect(r.box.w).toBeCloseTo(0.45, 1);
    const scene = Array.from({ length: 60 }, (_, i) => `<rect x="${(i * 97) % S}" y="${(i * 61) % S}" width="50" height="50" fill="hsl(${i * 37} 60% 50%)"/>`).join(""); await expect(svc.remove(url(await draw(scene)), true)).rejects.toThrow(/setup\.sh/);
  });
  it("a file that isn't a picture is refused", async () => { answers(await mask("")); await expect(svc.remove("data:image/png;base64,AAAA", true)).rejects.toThrow(/could not be read/); });
  it("is installed once the Python and the model are there", () => {
    const at = (p: string) => { mkdirSync(join(dir, p, ".."), { recursive: true }); writeFileSync(join(dir, p), "x"); }, s = new MattingService(); Object.assign(s, { python: join(dir, "py"), model: join(dir, "m/b.onnx"), mac: join(dir, "no") }); expect(s.installed()).toBe(false); at("py"); expect(s.installed()).toBe(false); at("m/b.onnx"); expect(s.installed()).toBe(true);
  });
});
