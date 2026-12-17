import { BadGatewayException, BadRequestException, HttpException } from "@nestjs/common";
import { redact, toCover } from "./hf";
import type { FetchLike } from "./openai-image";

/** Google Gemini image generation (Interactions API), one of the providers of Settings → AI images. The key stays on the server. */
export const GEMINI_IMAGE_DEFAULT = "gemini-nano-banana-3";
const BASE = "https://generativelanguage.googleapis.com/v1beta";
const IMAGE_MODEL = /^gemini-[\w.-]*(nano-banana|image)/;
/** Shapes every Gemini image model takes; the result is then cropped to the exact one */
const RATIOS = ["1:1", "2:3", "3:2", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9"];
const val = (r: string) => { const [a, b] = r.split(":").map(Number); return a / b || 16 / 9; };
export const geminiRatio = (ratio: string) => RATIOS.reduce((p, c) => (Math.abs(Math.log(val(c) / val(ratio))) < Math.abs(Math.log(val(p) / val(ratio))) ? c : p));

/** Never a 401: the browser would sign the person out. Codes are words (Interactions) or Google's older status + reason. */
export function mapGeminiError(status: number, body: any): HttpException {
  const e = body?.error ?? {}, code = [e.code, e.status, ...(Array.isArray(e.details) ? e.details.map((d: any) => d?.reason) : [])].join(" ").toLowerCase();
  const msg = redact(String(e.message ?? "")).replace(/\s+/g, " ").trim().slice(0, 200);
  if (status === 401 || /authentication|api_key_invalid|unauthenticated/.test(code)) return new BadRequestException("Google rejected the key. If you just created it, wait a minute and try again. Otherwise save a new one in Settings → AI images");
  if (status === 402 || /payment_required|failed_precondition/.test(code)) return new HttpException("Gemini images need a Google project with billing and credit. Set it up in Google AI Studio, then try again", 402);
  if (status === 403) return new BadRequestException("This Google key isn't allowed to use Gemini. In Google AI Studio, check that the key is restricted to the Gemini API and that its project is active");
  if (/safety|prohibited|recitation|blocklist|content_blocked|spii/.test(code)) return new BadRequestException("Google blocked this prompt or its image. Reword it and try again");
  if (/no_image|image_other/.test(code)) return new BadGatewayException("Gemini didn't make an image from this prompt. Describe the picture more directly and try again");
  if (status === 404) return new BadRequestException("This Gemini model is not available with your key. Choose another one in Settings → AI images");
  if (status === 429) return new BadGatewayException(/quota_exceeded/.test(code) ? "Your Gemini quota is used up for now. Check it in Google AI Studio" : "Gemini is receiving too many requests. Try again in a minute");
  if (status === 400) return new BadGatewayException(`Gemini refused this request: ${msg || "unknown reason"}`);
  return new BadGatewayException(`Gemini could not make the image (${status})`);
}

async function call(f: FetchLike, path: string, key: string, init: RequestInit) {
  let res: Response;
  try { res = await f(BASE + path, { ...init, headers: { "x-goog-api-key": key, "Content-Type": "application/json" } }); } // a header, not ?key=: addresses end up in logs
  catch (e: any) { throw new BadGatewayException(/Abort|Timeout/.test(e?.name) ? "Gemini took too long to respond" : "Could not reach Gemini"); }
  const text = (await res.text().catch(() => "")).split(key).join("•••"); // whatever its format, the key never comes back
  let body: any = {}; try { body = JSON.parse(text); } catch { /* not JSON */ }
  if (!res.ok) throw mapGeminiError(res.status, body);
  return body;
}

/** Image models this key can use, the default first. Also how a key is checked before it is saved. */
export async function geminiImageModels(key: string, f: FetchLike = fetch): Promise<{ id: string }[]> {
  const j = await call(f, "/models?pageSize=1000", key, { signal: AbortSignal.timeout(15_000) });
  const ids: string[] = (j.models ?? []).map((m: any) => String(m?.name ?? "").replace(/^models\//, "")).filter((id: string) => IMAGE_MODEL.test(id));
  return ids.sort((a, b) => Number(b === GEMINI_IMAGE_DEFAULT) - Number(a === GEMINI_IMAGE_DEFAULT) || b.localeCompare(a)).map(id => ({ id }));
}

export async function generateGemini(key: string, o: { model: string; prompt: string; ratio: string; refs?: string[]; visuals?: boolean; source?: Buffer; signal?: AbortSignal }, f: FetchLike = fetch) {
  const refs = o.refs ?? [];
  const input = o.source ? [{ type: "text", text: `Edit the attached picture: ${o.prompt}\nChange only what is asked; keep everything else, its framing and its style.` }, { type: "image", mime_type: "image/png", data: o.source.toString("base64") }] : !refs.length ? o.prompt : [
    { type: "text", text: o.visuals ? `The ${refs.length} attached pictures are earlier visuals of the same brand. The new picture belongs to the same set: same kind of rendering, materials, finish, reflections, light and contrast. Take only their look: never their subjects, words or logos.\n\nNEW PICTURE: ${o.prompt}` : `The ${refs.length} attached images are earlier covers of the same blog. Make a new cover that belongs to this series: same lighting, colours, materials, depth and framing. Take only their look: do not copy their subjects, texts or logos.\n\nNEW COVER: ${o.prompt}\n\nNo words, letters or logos in the image.` },
    ...refs.map(data => ({ type: "image", mime_type: "image/jpeg", data })),
  ];
  const j = await call(f, "/interactions", key, { method: "POST", signal: o.signal, body: JSON.stringify({
    model: o.model, input, store: false, // otherwise Google keeps the prompt and the image for weeks
    response_format: { type: "image", mime_type: "image/jpeg", aspect_ratio: geminiRatio(o.ratio), ...(/^gemini-2\.5/.test(o.model) ? {} : { image_size: "1K" }) },
  }) });
  // "thought" steps can hold draft images: only the model's output counts, its last image is the final one
  const images = (j.steps ?? []).filter((s: any) => s?.type === "model_output").flatMap((s: any) => s.content ?? []).filter((c: any) => c?.type === "image" && c.data);
  const data = images.at(-1)?.data;
  if (!data) throw mapGeminiError(502, { error: j.errors?.[0] ?? { code: "no_image" } });
  return { ...(await toCover(Buffer.from(data, "base64"), o.ratio)), model: o.model };
}
