import { BadGatewayException, BadRequestException, HttpException } from "@nestjs/common";
import { redact, toCover } from "./hf";

/** OpenAI image generation (the premium option of Settings → AI images). The key stays on the server. */
export const OPENAI_IMAGE_DEFAULT = "gpt-image-2.5-sunburst";
const BASE = "https://api.openai.com/v1";
const IMAGE_MODEL = /^(gpt-image-|chatgpt-image)/;
export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

const clip = (s: unknown, n: number) => redact(String(s ?? "")).replace(/\s+/g, " ").trim().slice(0, n);

/** Never a 401: the browser would sign the person out */
export function mapOpenAiError(status: number, body: any): HttpException {
  const e = body?.error ?? {}, code = String(e.code ?? e.type ?? ""), msg = clip(e.message, 200);
  if (status === 401) return new BadRequestException("OpenAI rejected the key. Save a new one in Settings → AI images");
  if (/insufficient_quota|billing/i.test(code)) return new HttpException("Your OpenAI account has no credit left. Add credit on platform.openai.com, then try again", 402);
  if (/moderation_blocked|content_policy/i.test(code)) return new BadRequestException("OpenAI blocked this prompt for safety reasons. Reword it and try again");
  if (status === 403) return new BadRequestException(/verif/i.test(msg) ? "OpenAI asks you to verify your organization before using image models (platform.openai.com → Settings → Organization)" : "This OpenAI key is not allowed to generate images");
  if (status === 404 || code === "model_not_found") return new BadRequestException("This OpenAI model is not available with your key. Choose another one in Settings → AI images");
  if (status === 429) return new BadGatewayException("OpenAI is receiving too many requests. Try again in a minute");
  if (status === 400) return new BadGatewayException(`OpenAI refused this request: ${msg || "unknown reason"}`);
  return new BadGatewayException(`OpenAI could not make the image (${status})`);
}

async function call(f: FetchLike, path: string, key: string, init: RequestInit) {
  const form = init.body instanceof FormData; // fetch writes the multipart header itself
  let res: Response;
  try { res = await f(BASE + path, { ...init, headers: { Authorization: `Bearer ${key}`, ...(form ? {} : { "Content-Type": "application/json" }) } }); }
  catch (e: any) { throw new BadGatewayException(/Abort|Timeout/.test(e?.name) ? "OpenAI took too long to respond" : "Could not reach OpenAI"); }
  const body: any = await res.json().catch(() => ({}));
  if (!res.ok) throw mapOpenAiError(res.status, body);
  return body;
}

/** Image models this key can use, the default first. Also how a key is checked before it is saved. */
export async function openAiImageModels(key: string, f: FetchLike = fetch): Promise<{ id: string }[]> {
  const j = await call(f, "/models", key, { signal: AbortSignal.timeout(15_000) });
  const ids: string[] = (j.data ?? []).map((m: any) => String(m?.id ?? "")).filter((id: string) => IMAGE_MODEL.test(id));
  return ids.sort((a, b) => Number(b === OPENAI_IMAGE_DEFAULT) - Number(a === OPENAI_IMAGE_DEFAULT) || b.localeCompare(a)).map(id => ({ id }));
}

/** gpt-image-2 and 2.5 take any size in steps of 16 px; the others only three (the result is then cropped to the shape) */
export function openAiSize(ratio: string, model: string) {
  const [a, b] = ratio.split(":").map(Number), r = Math.min(3, Math.max(1 / 3, a / b || 16 / 9));
  if (/^gpt-image-2(\.5-(sunburst|flare))?(-\d{4}-\d{2}-\d{2})?$/.test(model)) {
    const snap = (n: number) => Math.ceil(n / 16) * 16;
    return `${snap(r >= 1 ? 1536 : 1536 * r)}x${snap(r >= 1 ? 1536 / r : 1536)}`;
  }
  return r > 1.2 ? "1536x1024" : r < 0.83 ? "1024x1536" : "1024x1024";
}

export async function generateOpenAi(key: string, o: { model: string; prompt: string; ratio: string; source?: Buffer; signal?: AbortSignal }, f: FetchLike = fetch) {
  const size = openAiSize(o.ratio, o.model); let body: string | FormData = JSON.stringify({ model: o.model, prompt: o.prompt, size, quality: "medium", n: 1 });
  if (o.source) { // an edit: the picture travels as a file
    body = new FormData(); for (const [k, v] of Object.entries({ model: o.model, prompt: o.prompt, size, quality: "medium" })) body.append(k, v);
    body.append("image[]", new Blob([new Uint8Array(o.source)], { type: "image/png" }), "image.png");
  }
  const j = await call(f, o.source ? "/images/edits" : "/images/generations", key, { method: "POST", signal: o.signal, body });
  const b64 = j.data?.[0]?.b64_json;
  if (!b64) throw new BadGatewayException("OpenAI did not return an image");
  return { ...(await toCover(Buffer.from(b64, "base64"), o.ratio)), model: o.model };
}
