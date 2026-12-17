import { BadRequestException, Injectable, Logger, OnModuleDestroy, ServiceUnavailableException, UnprocessableEntityException } from "@nestjs/common";
import { execFile } from "child_process";
import { randomUUID } from "crypto";
import { existsSync, promises as fs } from "fs";
import { tmpdir } from "os";
import { join, resolve } from "path";
import sharp from "sharp";
import { cutOut, NotPlain } from "./cutout";
import { PyWorker } from "./local-tts.service";

/** Where the object was in the picture, as shares of its width and height */
export type CutBox = { x: number; y: number; w: number; h: number };
type Cut = { buf: Buffer; width: number; height: number; box: CutBox; source: { width: number; height: number } };

class NoObject extends UnprocessableEntityException { constructor() { super("No clear object in this picture: its background can't be removed"); } }

/**
 * Takes the background of any picture away, on this server: free, no key, the picture goes nowhere. The object is found by
 * macOS itself on a Mac (tts/cutout_mac.swift, half a second), by a model elsewhere (tts/cutout_worker.py, which needs about
 * 5 GB of memory); tts/setup.sh prepares either. Without them, only a plain, even backdrop can be removed (cutout.ts).
 */
@Injectable()
export class MattingService implements OnModuleDestroy {
  private log = new Logger("Cutout");
  private root = [process.cwd(), resolve(__dirname, "..", ".."), resolve(__dirname, "..", "..", "..")].find(d => existsSync(join(d, "tts", "cutout_worker.py"))) ?? process.cwd();
  private python = process.env.TTS_PYTHON || join(this.root, ".tts", "venv", "bin", "python");
  private model = join(process.env.TTS_MODELS || join(this.root, ".tts", "models"), "cutout", "birefnet-lite.onnx");
  private mac = join(this.root, ".tts", "bin", "cutout-mac");
  private worker: PyWorker | null = null;

  private onMac() { return process.platform === "darwin" && existsSync(this.mac); }
  installed() { return this.onMac() || existsSync(this.python) && existsSync(this.model); }

  /** The model's answer: a grey picture of the same size, white where the object is. Replaced in tests */
  async mask(png: Buffer): Promise<Buffer> {
    const id = randomUUID(), src = join(tmpdir(), `cut-${id}.png`), out = join(tmpdir(), `cut-${id}-mask.png`);
    if (!this.onMac()) this.worker ??= new PyWorker(this.log, "cut-out", this.python, join(this.root, "tts", "cutout_worker.py"), { CUTOUT_MODEL: this.model }, 60_000, 90_000, 5 * 60_000);
    try { await fs.writeFile(src, png); if (this.worker) await this.worker.ask({ in: src, out }); else if (!(await this.run(src, out))) throw new NoObject(); return await fs.readFile(out); }
    catch (e: any) { if (e instanceof NoObject) throw e; this.log.error(e?.message ?? e); throw new ServiceUnavailableException("The background could not be removed. Try again in a moment"); }
    finally { for (const f of [src, out]) fs.unlink(f).catch(() => {}); }
  }

  /** macOS's cut-out; false: it found no object */
  private run(src: string, out: string) { return new Promise<boolean>((ok, fail) => execFile(this.mac, [src, out], { timeout: 60_000 }, (e: any, _o, err) => (!e ? ok(true) : e.code === 3 ? ok(false) : fail(new Error(String(err || e.message).slice(0, 300)))))); }

  async cut(raw: Buffer, trim = true): Promise<Cut> {
    let png: Buffer, W: number, H: number;
    try { const r = await sharp(raw).rotate().toColourspace("srgb").resize({ width: 1536, height: 1536, fit: "inside", withoutEnlargement: true }).flatten({ background: "#ffffff" }).png().toBuffer({ resolveWithObject: true }); png = r.data; W = r.info.width; H = r.info.height; }
    catch { throw new BadRequestException("This picture could not be read"); }
    const N = W * H, a = await sharp(await this.mask(png)).resize(W, H, { fit: "fill" }).toColourspace("b-w").extractChannel(0).blur(Math.max(1.2, Math.max(W, H) / 800)).raw().toBuffer(), px = await sharp(png).removeAlpha().raw().toBuffer();
    // a mask is often a pixel or two too wide, which shows as a line of the old background: its edge comes in a little
    let sum = 0; for (let i = 0; i < N; i++) { a[i] = Math.max(0, Math.min(255, ((a[i] - 158) / 84) * 255)); sum += a[i]; }
    if (sum < N * 255 * 0.003 || sum > N * 255 * 0.97) throw new NoObject();
    // soft edges still hold the old background's colour: the object's own colour, from just inside, takes its place
    const solid = Buffer.alloc(N), inside = Buffer.alloc(N * 3); for (let i = 0; i < N; i++) if (a[i] > 242) { solid[i] = 255; for (let c = 0; c < 3; c++) inside[i * 3 + c] = px[i * 3 + c]; }
    const around = async (sigma: number) => ({ near: await sharp(solid, { raw: { width: W, height: H, channels: 1 } }).blur(sigma).extractChannel(0).raw().toBuffer(), own: await sharp(inside, { raw: { width: W, height: H, channels: 3 } }).blur(sigma).raw().toBuffer() });
    const sigma = Math.max(2, Math.max(W, H) / 200), close = await around(sigma), far = await around(sigma * 4); // far: wide soft edges (fur, blur)
    const out = Buffer.alloc(N * 4); let x0 = W, y0 = H, x1 = 0, y1 = 0;
    for (let i = 0; i < N; i++) {
      const t = a[i] / 255, { near, own } = close.near[i] > 15 ? close : far, k = t > 0 && t < 1 && near[i] > 7 ? 1 - t * t : 0; for (let c = 0; c < 3; c++) out[i * 4 + c] = a[i] ? Math.min(255, px[i * 3 + c] * (1 - k) + (k ? (own[i * 3 + c] * 255) / near[i] : 0) * k) : 128; out[i * 4 + 3] = a[i];
      if (a[i] > 12) { const x = i % W, y = (i / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    const l = trim ? Math.max(0, x0 - 4) : 0, t = trim ? Math.max(0, y0 - 4) : 0, w = trim ? Math.min(W, x1 + 5) - l : W, h = trim ? Math.min(H, y1 + 5) - t : H;
    const buf = await sharp(out, { raw: { width: W, height: H, channels: 4 } }).extract({ left: l, top: t, width: w, height: h }).webp({ quality: 92, alphaQuality: 100, smartSubsample: true }).toBuffer();
    return { buf, width: w, height: h, box: { x: l / W, y: t / H, w: w / W, h: h / H }, source: { width: W, height: H } };
  }

  /** "Remove background": a picture as a data URL → the object alone */
  async remove(dataUrl: string, trim = true) {
    const raw = Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64"); let r: Cut;
    if (this.installed()) r = await this.cut(raw, trim);
    else {
      try { r = await cutOut(raw, null, trim); }
      catch (e) { if (e instanceof NotPlain) throw new UnprocessableEntityException("Only a plain, even background can be removed on this server. For any picture, run backend/tts/setup.sh once"); throw new BadRequestException("This picture could not be read"); }
    }
    return { image: `data:image/webp;base64,${r.buf.toString("base64")}`, width: r.width, height: r.height, box: r.box, source: r.source };
  }

  onModuleDestroy() { this.worker?.stop(); }
}
