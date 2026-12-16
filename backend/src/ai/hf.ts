import { BadGatewayException, BadRequestException, HttpException } from "@nestjs/common";
import sharp from "sharp";
import { sniff } from "./image";

export const HF_DEFAULT_MODEL = "black-forest-labs/FLUX.1-schnell";
export const HF_CURATED = [HF_DEFAULT_MODEL, "black-forest-labs/FLUX.1-dev", "stabilityai/stable-diffusion-3.5-large", "stabilityai/stable-diffusion-3.5-large-turbo"];
const clip = (s: unknown, n: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

/** Provider messages can quote the key that was sent: never let one through */
export const redact = (s: string) => s.replace(/\b((sk|hf)[-_]|AIza|AQ\.)[\w*.\-]{4,}/g, "•••");

/** Vérifie un jeton Hugging Face avant de l'enregistrer */
export async function hfWhoami(token: string) {
  let res: Response;
  try { res = await fetch("https://huggingface.co/api/whoami-v2", { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000) }); }
  catch { throw new BadGatewayException("Could not reach Hugging Face"); }
  if (res.status === 401 || res.status === 403) throw new BadRequestException("Hugging Face rejected the token");
  if (!res.ok) throw new BadGatewayException(`Hugging Face error (${res.status})`);
  const j: any = await res.json().catch(() => ({}));
  return { name: String(j.name ?? "") };
}

/** Modèles text-to-image servis par au moins un Inference Provider (liste courte de secours si le Hub est injoignable) */
export async function hfImageModels(token?: string) {
  try {
    const res = await fetch("https://huggingface.co/api/models?pipeline_tag=text-to-image&inference_provider=all&sort=likes&limit=30", { headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: AbortSignal.timeout(15_000) });
    if (res.ok) {
      const j: any[] = await res.json();
      const models = j.map(x => ({ id: String(x.id ?? x.modelId ?? ""), likes: Number(x.likes ?? 0) })).filter(x => /^[\w.-]+\/[\w.-]+$/.test(x.id));
      if (models.length) return { models, live: true };
    }
  } catch { /* repli ci-dessous */ }
  return { models: HF_CURATED.map(id => ({ id, likes: 0 })), live: false };
}

/* ───────────── Prompt, dimensions, paramètres ───────────── */
/** Sépare le prompt généré par l'IA (sujet + « Aspect ratio » + « Avoid ») */
export function splitCoverPrompt(text: string) {
  const ratio = /^\s*Aspect ratio\s*:\s*(\d{1,2}:\d{1,2})\s*$/im.exec(text)?.[1];
  const avoid = /^\s*Avoid\s*:\s*(.+)$/im.exec(text)?.[1]?.trim();
  const subject = text.replace(/^\s*(Aspect ratio|Avoid)\s*:.*$/gim, "").replace(/\s+/g, " ").trim();
  return { subject, ratio, avoid };
}
const NAMED: [string, number, number, number][] = [["black", 8, 8, 10], ["charcoal grey", 50, 50, 55], ["grey", 130, 130, 135], ["light grey", 200, 200, 205], ["white", 250, 250, 250], ["beige", 225, 210, 185], ["dark crimson", 95, 5, 15], ["crimson red", 200, 10, 30], ["bright red", 250, 20, 40], ["pink", 250, 150, 175], ["brown", 110, 65, 35], ["orange", 245, 130, 30], ["gold", 220, 175, 60], ["yellow", 250, 225, 60], ["dark green", 20, 75, 40], ["green", 40, 170, 80], ["teal", 30, 140, 140], ["sky blue", 90, 180, 240], ["blue", 35, 90, 220], ["navy blue", 15, 25, 65], ["indigo", 70, 50, 160], ["purple", 135, 60, 190]];
/** Image models understand "crimson red", hardly "#C80A1E" */
export const colorName = (h: string) => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  return NAMED.reduce((p, c) => (Math.hypot(c[1] - r, c[2] - g, c[3] - b) < Math.hypot(p[1] - r, p[2] - g, p[3] - b) ? c : p))[0];
};
/** The brand's look and colours first, then the subject: fast models give most weight to the beginning, and cut the end */
export function composePrompt(subject: string, keywords?: string, palette?: string[]) {
  const end = (s: string) => s.trim().replace(/[.\s]+$/, ""), colors = [...new Set((palette ?? []).slice(0, 5).map(colorName))];
  const look = [keywords?.trim() ? `${end(clip(keywords, 600))}.` : "", colors.length ? `Colour palette: ${colors.join(", ")}.` : ""].filter(Boolean).join(" ");
  return `${look ? `${look} ` : ""}${end(clip(subject, 1390 - look.length))}.`;
}
export function dimsFor(ratio: string, model: string) {
  const [a, b] = ratio.split(":").map(Number), r = a / b || 16 / 9;
  const flux = /flux/i.test(model), long = flux ? 1344 : /sd3|stable-diffusion-3|xl/i.test(model) ? 1216 : 1024, step = flux ? 16 : 64;
  const snap = (n: number) => Math.max(256, Math.round(n / step) * step);
  return { width: snap(r >= 1 ? long : long * r), height: snap(r >= 1 ? long / r : long) };
}
export function paramsFor(model: string, o: { width: number; height: number; negative?: string; seed: number }) {
  const m = model.toLowerCase(), p: Record<string, unknown> = { width: o.width, height: o.height, seed: o.seed };
  if (m.includes("flux")) { // FLUX n'a pas de negative prompt
    if (m.includes("schnell")) p.num_inference_steps = 4; else { p.num_inference_steps = 28; p.guidance_scale = 3.5; }
  } else {
    if (o.negative) p.negative_prompt = clip(o.negative, 400);
    if (/turbo|lightning|lcm/.test(m)) { p.num_inference_steps = 4; p.guidance_scale = 1; }
    else if (/sd3|stable-diffusion-3/.test(m)) { p.num_inference_steps = 28; p.guidance_scale = 4.5; }
    else if (/xl/.test(m)) { p.num_inference_steps = 30; p.guidance_scale = 7; }
  }
  return p;
}

/* ───────────── Post-traitement : ratio exact + WebP léger ───────────── */
export async function toCover(raw: Buffer, ratio: string, maxW = 1600) {
  if (!sniff(raw)) throw new BadGatewayException("The provider did not return an image");
  try {
    const [a, b] = ratio.split(":").map(Number), target = a / b || 16 / 9;
    const m = await sharp(raw, { failOn: "none" }).metadata();
    if (!m.width || !m.height) throw new Error("no size");
    let left = 0, top = 0, cw = m.width, ch = m.height;
    if (Math.abs(cw / ch - target) / target > 0.01) {
      if (cw / ch > target) { cw = Math.round(ch * target); left = Math.round((m.width - cw) / 2); }
      else { ch = Math.round(cw / target); top = Math.round((m.height - ch) / 2); }
    }
    let pipe = sharp(raw, { failOn: "none" }).extract({ left, top, width: cw, height: ch });
    if (cw > maxW) pipe = pipe.resize({ width: maxW });
    let q = 84, out = await pipe.clone().webp({ quality: q }).toBuffer();
    while (out.length > 900_000 && q > 55) { q -= 10; out = await pipe.clone().webp({ quality: q }).toBuffer(); }
    const mm = await sharp(out).metadata();
    return { buf: out, width: mm.width ?? cw, height: mm.height ?? ch };
  } catch { throw new BadGatewayException("The provider returned an unreadable image"); }
}
/**
 * A wide cover from a square picture on a dark background, without cutting it: the whole square stands in the middle at
 * full height and its background goes on to both sides (mirrored, softened, fading to black). Null when its edges are
 * not dark enough for that to be invisible.
 */
export async function widen(raw: Buffer, ratio: string, height = 900) {
  const [a, b] = ratio.split(":").map(Number), W = Math.round(height * (a / b)), side = Math.ceil((W - height) / 2);
  if (!(side > 0) || side >= height) return null;
  const sq = await sharp(raw, { failOn: "none" }).resize(height, height, { fit: "cover" }).removeAlpha().toBuffer(), strip = Math.round(height * 0.05);
  for (const left of [0, height - strip]) {
    const { channels: c } = await sharp(await sharp(sq).extract({ left, top: 0, width: strip, height }).toBuffer()).stats();
    if (0.3 * c[0].mean + 0.59 * c[1].mean + 0.11 * c[2].mean > 60) return null;
  }
  const full = height + 2 * side, svg = (body: string, w = full) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${height}">${body}</svg>`);
  const back = await sharp(await sharp(sq).extend({ left: side, right: side, extendWith: "mirror" }).toBuffer()).blur(14).toBuffer();
  const f = 0.09; // the square melts into its own continuation
  const mask = svg(`<defs><linearGradient id="m"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="${f}" stop-color="#fff"/><stop offset="${1 - f}" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#m)"/>`, height);
  const centre = await sharp(sq).ensureAlpha().composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
  const e = side / full, dark = svg(`<defs><linearGradient id="d"><stop offset="0" stop-color="#030102" stop-opacity=".88"/><stop offset="${e}" stop-color="#030102" stop-opacity=".12"/><stop offset="${e + 0.06}" stop-color="#030102" stop-opacity="0"/><stop offset="${1 - e - 0.06}" stop-color="#030102" stop-opacity="0"/><stop offset="${1 - e}" stop-color="#030102" stop-opacity=".12"/><stop offset="1" stop-color="#030102" stop-opacity=".88"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#d)"/>`);
  return sharp(back).composite([{ input: centre, left: side, top: 0 }, { input: dark }]).png().toBuffer();
}
/** Ré-encode une image envoyée par le navigateur (supprime les métadonnées, garantit un vrai WebP) */
export async function reencode(raw: Buffer, maxW = 1600) {
  const t = sniff(raw);
  if (!t || t === "image/gif") throw new BadRequestException("This is not a PNG, JPEG or WebP image");
  try {
    const pipe = sharp(raw, { failOn: "none" }).resize({ width: maxW, withoutEnlargement: true });
    let q = 84, out = await pipe.clone().webp({ quality: q }).toBuffer();
    while (out.length > 1_500_000 && q > 50) { q -= 10; out = await pipe.clone().webp({ quality: q }).toBuffer(); }
    const m = await sharp(out).metadata();
    return { buf: out, width: m.width ?? 0, height: m.height ?? 0 };
  } catch { throw new BadRequestException("This image could not be read — it may be corrupted"); }
}

/* ───────────── Erreurs ───────────── */
const statusOf = (e: any): number | undefined => e?.httpResponse?.status ?? e?.status;
/** Jamais de 401 renvoyé tel quel : le navigateur déconnecterait l'utilisateur */
export function mapHfError(e: any): HttpException {
  if (e instanceof HttpException) return e;
  const st = statusOf(e), body = e?.httpResponse?.body, msg = clip(redact(String(typeof body === "string" ? body : body?.error?.message ?? body?.error ?? body?.message ?? e?.message ?? "")), 200);
  if (e?.name === "AbortError" || e?.name === "TimeoutError") return new BadGatewayException("The image provider took too long to respond");
  if (st === 401) return new BadRequestException("Hugging Face rejected the token — save a new one in Settings → AI images");
  if (st === 402) return new HttpException("Your Hugging Face inference credits are used up — purchase credits or enable Hugging Face PRO, then try again", 402);
  if (st === 403) return new BadRequestException("This token cannot call Inference Providers — create a fine-grained token with the Inference Providers permission");
  if (st === 404 || e?.name === "InferenceClientRoutingError" || /no provider|not (supported|available)/i.test(msg)) return new BadRequestException("This model is not available through Inference Providers — choose another model in Settings → AI images");
  if (st === 429) return new BadGatewayException("Hugging Face rate limit reached — try again shortly");
  if (st === 400 || st === 422) return new BadGatewayException(`The provider refused this request: ${msg}`);
  return new BadGatewayException(`Image generation failed${st ? ` (${st})` : ""}: ${msg || "unknown error"}`);
}

export type HfLike = { textToImage: (args: any, options?: any) => Promise<Blob> };
export type GenOpts = { model: string; provider?: string; prompt: string; negative?: string; ratio: string; seed?: number; signal?: AbortSignal; sleep?: (ms: number) => Promise<void> };

/** Appelle Inference Providers (le client choisit le fournisseur) : jeu complet de paramètres, puis minimal, puis aucun si le modèle les refuse */
export async function generateCover(client: HfLike, o: GenOpts) {
  const { width, height } = dimsFor(o.ratio, o.model), seed = o.seed ?? Math.floor(Math.random() * 2 ** 31);
  const attempts: (Record<string, unknown> | undefined)[] = [paramsFor(o.model, { width, height, negative: o.negative, seed }), { width, height }, undefined];
  const sleep = o.sleep ?? ((ms: number) => new Promise(r => setTimeout(r, ms)));
  let last: unknown, warm = false;
  for (let i = 0; i < attempts.length; i++) {
    try {
      const blob = await client.textToImage({ provider: o.provider ?? "auto", model: o.model, inputs: o.prompt, ...(attempts[i] ? { parameters: attempts[i] } : {}) }, { outputType: "blob", signal: o.signal });
      const out = await toCover(Buffer.from(await blob.arrayBuffer()), o.ratio);
      return { ...out, seed, model: o.model };
    } catch (e) {
      last = e;
      const st = statusOf(e);
      if (st === 503 && !warm) { warm = true; i--; await sleep(8_000); continue; } // modèle en cours de chargement
      if ((st === 400 || st === 422) && i < attempts.length - 1) continue;
      break;
    }
  }
  throw mapHfError(last);
}
