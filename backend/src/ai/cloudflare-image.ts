import { BadGatewayException, BadRequestException, HttpException } from "@nestjs/common";
import { redact, toCover, widen } from "./hf";
import type { FetchLike } from "./openai-image";

/**
 * The free image provider: FLUX.1-schnell on Cloudflare Workers AI (10,000 "neurons" a day at no charge, then it stops on
 * the free plan). It only makes 1024 px squares: widened when
 * the background is dark (see widen), cropped to the shape asked for otherwise. Needs a token and the
 * account's ID, which is not a secret.
 */
export const CLOUDFLARE_MODEL = "@cf/black-forest-labs/flux-1-schnell";
/** The one that can look at pictures (up to four, each under 512 px): the brand's earlier visuals. About 120 neurons an image, so some 80 a day are free */
export const CLOUDFLARE_REF_MODEL = "@cf/black-forest-labs/flux-2-klein-4b";
const BASE = "https://api.cloudflare.com/client/v4/accounts";

/** Never a 401: the browser would sign the person out */
export function mapCloudflareError(status: number, body: any): HttpException {
  const e = body?.errors?.[0] ?? {}, code = Number(e.code) || 0, msg = redact(String(e.message ?? "")).replace(/\s+/g, " ").trim().slice(0, 200);
  if (code === 3036 || /daily free allocation|neurons/i.test(msg)) return new HttpException("Today's free images are used up. They come back at midnight UTC. Until then, pick another model", 429);
  if (code === 3040) return new BadGatewayException("Cloudflare is busy right now. Try again in a minute");
  if (/nsfw|safety|flagged/i.test(msg)) return new BadRequestException("Cloudflare blocked this prompt. Reword it and try again");
  if (status === 401 || status === 403 || code === 10000) return new BadRequestException("Cloudflare rejected the token for this account. Check the Account ID, and that the token has the Workers AI Read and Edit permissions");
  if (status === 404 || code === 7003) return new BadRequestException("Cloudflare doesn't know this Account ID. Copy it again from the Workers AI page");
  if (status === 429) return new BadGatewayException(`Cloudflare is receiving too many requests. Try again in a minute${msg ? ` (${code || status}: ${msg})` : ""}`);
  if (status === 400) return new BadGatewayException(`Cloudflare refused this request: ${msg || "unknown reason"}`);
  return new BadGatewayException(`Cloudflare could not make the image (${status})`);
}

async function call(f: FetchLike, path: string, token: string, init: RequestInit) {
  let res: Response;
  const go = () => f(BASE + path, { ...init, headers: { Authorization: `Bearer ${token}`, ...(init.body instanceof FormData ? {} : { "Content-Type": "application/json" }) } }), late = (e: any) => /Abort|Timeout/.test(e?.name);
  try { res = await go().catch(async e => { if (late(e)) throw e; await new Promise(r => setTimeout(r, 400)); return go(); }); } // a dropped connection: once more
  catch (e: any) { throw new BadGatewayException(late(e) ? "Cloudflare took too long to respond" : "Could not reach Cloudflare"); }
  const text = (await res.text().catch(() => "")).split(token).join("•••");
  let body: any = {}; try { body = JSON.parse(text); } catch { /* not JSON */ }
  if (!res.ok || body.success === false) throw mapCloudflareError(res.ok ? 400 : res.status, body);
  return body;
}

/** Checks the token and the account together, without using any of the free allowance */
export const checkCloudflare = async (account: string, token: string, f: FetchLike = fetch) => { await call(f, `/${account}/ai/models/search?per_page=1`, token, { signal: AbortSignal.timeout(15_000) }); };

/** wide: the picture may be widened by continuing its dark background (blog covers in the brand look), rather than cut */
export async function generateCloudflare(token: string, o: { account: string; prompt: string; ratio: string; wide?: boolean; refs?: Buffer[]; signal?: AbortSignal }, f: FetchLike = fetch): Promise<{ buf: Buffer; width: number; height: number; model: string }> {
  if (o.refs?.length) {
    try { return await withRefs(token, { ...o, refs: o.refs }, f); }
    catch (e: any) { if (e?.getStatus?.() === 429 || /blocked this prompt|rejected the token|Account ID/.test(e?.message ?? "")) throw e; } // anything else: the first model, from the words alone
  }
  const [a, b] = o.ratio.split(":").map(Number), square = Math.abs(a / b - 1) < 0.02, extend = !!o.wide && a / b > 1.2 && a / b < 2.9;
  // first words weigh most: where the subject must stand for what happens next
  const prompt = square ? o.prompt : extend ? `The whole subject is in the middle of the frame, complete, with a margin all around; the left and right edges are empty darkness. ${o.prompt}`
    : a / b > 0.74 && a / b < 1.35 ? `The whole subject is in the middle of the frame, with a small margin around it. ${o.prompt}` // a post: hardly cut
    : `Wide shot from a distance, the whole subject is small in the middle of the frame, with large empty space ${a > b ? "above and below" : "on the left and right"}. ${o.prompt}`;
  // only fields of its schema: the live API refuses any other ("seed", although its docs show one). 4 steps, what this model is made for: 8 look
  // hardly better and halve the number of free images a day
  const j = await call(f, `/${o.account}/ai/run/${CLOUDFLARE_MODEL}`, token, { method: "POST", signal: o.signal, body: JSON.stringify({ prompt, steps: 4 }) });
  const data = j.result?.image;
  if (!data) throw new BadGatewayException("Cloudflare did not return an image");
  const raw = Buffer.from(data, "base64"), wide = extend ? await widen(raw, o.ratio).catch(() => null) : null;
  return { ...(await toCover(wide ?? raw, o.ratio)), model: CLOUDFLARE_MODEL };
}

/** A picture in the style of others. This model makes the shape that is asked for */
async function withRefs(token: string, o: { account: string; prompt: string; ratio: string; refs: Buffer[]; signal?: AbortSignal }, f: FetchLike) {
  const [a, b] = o.ratio.split(":").map(Number), r = Math.min(3, Math.max(1 / 3, a / b || 1)), side = (v: number) => String(Math.min(1920, Math.max(256, Math.round((1024 * v) / 16) * 16))), form = new FormData();
  form.set("prompt", `${o.prompt}\n\nThe reference pictures are earlier visuals of the same brand. The new picture belongs to the same set: same kind of rendering, materials, finish, reflections, light, contrast and level of detail. Take only their look: show the new subject, never the objects, words or logos of the references.`);
  o.refs.slice(0, 4).forEach((p, i) => form.set(`input_image_${i}`, new Blob([new Uint8Array(p)], { type: "image/jpeg" }), `ref${i}.jpg`));
  form.set("width", side(Math.sqrt(r))); form.set("height", side(1 / Math.sqrt(r)));
  const j = await call(f, `/${o.account}/ai/run/${CLOUDFLARE_REF_MODEL}`, token, { method: "POST", signal: o.signal, body: form }), data = j.result?.image ?? j.image;
  if (!data) throw new BadGatewayException("Cloudflare did not return an image");
  return { ...(await toCover(Buffer.from(String(data).replace(/^data:[^,]*,/, ""), "base64"), o.ratio)), model: CLOUDFLARE_REF_MODEL };
}
