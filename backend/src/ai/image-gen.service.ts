import { BadGatewayException, BadRequestException, HttpException, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { InjectModel } from "@nestjs/mongoose";
import { InferenceClient } from "@huggingface/inference";
import { Model } from "mongoose";
import sharp from "sharp";
import { Article, ArticleDocument } from "../articles/article.schema";
import { decrypt } from "../common/crypto";
import { Actor } from "../share/activity.service";
import { AiSettings, AiSettingsDocument } from "./ai-settings.schema";
import { coverRefs } from "./cover-refs";
import { paletteMatch } from "./cover-profile";
import { backdropFor, cutOut, cutoutPrompt, NotPlain, objectLook } from "./cutout";
import { ImageDto } from "./dto/ai.dto";
import { CLOUDFLARE_MODEL, generateCloudflare } from "./cloudflare-image";
import { GEMINI_IMAGE_DEFAULT, generateGemini } from "./gemini-image";
import { composePrompt, generateCover, HF_DEFAULT_MODEL, HfLike, splitCoverPrompt } from "./hf";
import { MattingService } from "./matting.service";
import { Media, MediaDocument } from "../media/media.schema";
import { contactSheet, refPicture } from "./visual-style";
import { FetchLike, generateOpenAi, OPENAI_IMAGE_DEFAULT } from "./openai-image";

/** The picture to edit, checked and as PNG, 1536 px at most, within the shapes the providers take (cropped in the middle) */
async function editSource(dataUrl: string) {
  const raw = Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
  try {
    const m = await sharp(raw).metadata(), r = m.width! / m.height!, w = r > 3 ? m.height! * 3 : m.width!, h = r < 1 / 3 ? m.width! * 3 : m.height!;
    const { data, info } = await sharp(raw).resize({ width: Math.floor(w), height: Math.floor(h), fit: "cover" }).resize({ width: 1536, height: 1536, fit: "inside", withoutEnlargement: true }).png().toBuffer({ resolveWithObject: true });
    return { buf: data, width: info.width, height: info.height };
  } catch { throw new BadRequestException("This picture could not be read"); }
}

export const HOURLY_LIMIT = 20;
export const MAX_AT_ONCE = 4;
const HOUR = 3_600_000;

/**
 * One image per call, for Blog Admin covers and Social Media designs. The window asks for several variations with
 * parallel calls, so each appears as soon as it is ready and one failure never costs the others.
 */
@Injectable()
export class ImageGenService {
  /** Replaced in tests */
  makeClient = (token: string): HfLike => new InferenceClient(token) as unknown as HfLike;
  fetch: FetchLike = (u, i) => fetch(u, i);
  sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
  private hits = new Map<string, number[]>();
  private running = new Map<string, number>();
  private secret: string;

  constructor(@InjectModel(AiSettings.name) private settings: Model<AiSettingsDocument>, cfg: ConfigService, @InjectModel(Article.name) private articles: Model<ArticleDocument>, private matting: MattingService, @InjectModel(Media.name) private media: Model<MediaDocument>) { this.secret = cfg.getOrThrow<string>("JWT_SECRET"); }

  private recent(uid: string) { const now = Date.now(), h = (this.hits.get(uid) ?? []).filter(t => now - t < HOUR); this.hits.set(uid, h); return h; }
  private open(v?: string) { if (!v) return null; try { return decrypt(v, this.secret); } catch { return null; } }

  /** Hosted pictures by id, a few at a time (they can be large); null for one that is gone */
  private async hosted<T>(ids: string[], use: (b: Buffer) => Promise<T>): Promise<(T | null)[]> {
    const out: (T | null)[] = []; for (let i = 0; i < ids.length; i += 4) out.push(...(await Promise.all(ids.slice(i, i + 4).map(async id => { try { const d: any = (await this.media.findById(id).select("+data").lean())?.data; return d ? await use(Buffer.isBuffer(d) ? d : Buffer.from(d.buffer)) : null; } catch { return null; } })))); return out;
  }
  /** A brand's pictures on one numbered sheet (a missing one leaves its place empty) */
  async sheet(ids: string[]) { const small = await this.hosted(ids, b => sharp(b, { failOn: "none" }).resize(200, 200, { fit: "inside" }).png().toBuffer()); if (!small.some(Boolean)) throw new BadRequestException("These pictures could not be read"); return contactSheet(small.map(b => b ?? Buffer.alloc(0))); }

  /** What the generator window needs to draw itself. No key, not even its last characters. */
  async options(actor: Actor) {
    const s = await this.settings.findOne().select("+hfKey +openaiImageKey +geminiImageKey +cloudflareImageKey");
    return {
      providers: [
        { id: "flux", ready: !!this.open(s?.hfKey), model: s?.hfModel || HF_DEFAULT_MODEL },
        { id: "cloudflare", ready: !!this.open(s?.cloudflareImageKey), model: CLOUDFLARE_MODEL },
        { id: "gemini", ready: !!this.open(s?.geminiImageKey), model: s?.geminiImageModel || GEMINI_IMAGE_DEFAULT },
        { id: "openai", ready: !!this.open(s?.openaiImageKey), model: s?.openaiImageModel || OPENAI_IMAGE_DEFAULT },
      ],
      blog: { ratio: s?.coverProfile?.ratio ?? "16:9", palette: s?.coverProfile?.palette ?? [], hasStyle: !!(s?.imageKeywords || s?.coverProfile?.palette?.length) },
      left: HOURLY_LIMIT - this.recent(actor.id ?? "x").length, limit: HOURLY_LIMIT,
    };
  }

  async generate(dto: ImageDto, actor: Actor): Promise<{ image: string; width: number; height: number; bytes: number; model: string; ratio: string; match: number | null; left: number; cut?: boolean }> {
    const uid = actor.id ?? "x", h = this.recent(uid), now = Date.now();
    if (h.length >= HOURLY_LIMIT) throw new HttpException(`You reached the limit of ${HOURLY_LIMIT} images an hour. Try again in ${Math.max(1, Math.ceil((h[0] + HOUR - now) / 60_000))} min`, 429);
    if ((this.running.get(uid) ?? 0) >= MAX_AT_ONCE) throw new HttpException(`${MAX_AT_ONCE} images are already being made. Wait for one to finish`, 429);
    // both counters move before any await: parallel calls can't slip past the limits
    h.push(now); this.running.set(uid, (this.running.get(uid) ?? 0) + 1);
    let sent = false;
    try {
      const s = await this.settings.findOne().select("+hfKey +openaiImageKey +geminiImageKey +cloudflareImageKey"), p = dto.provider ?? "flux";
      const key = this.open(p === "openai" ? s?.openaiImageKey : p === "gemini" ? s?.geminiImageKey : p === "cloudflare" ? s?.cloudflareImageKey : s?.hfKey);
      if (!s || !key) throw new BadRequestException(`${{ flux: "FLUX", openai: "OpenAI", gemini: "Google Gemini", cloudflare: "Cloudflare" }[p]} isn't set up yet. Add its key in Settings → AI images`);
      const parts = splitCoverPrompt(dto.prompt), blog = dto.use !== "social", styled = dto.style !== false;
      if (parts.subject.length < 3) throw new BadRequestException("Describe the image first");
      if (dto.image) { // a change to an existing picture: its own look is kept, so no brand style is added
        if (p !== "gemini" && p !== "openai") throw new BadRequestException("Editing a picture needs Google Gemini or OpenAI. The free models can only make new ones");
        const source = await editSource(dto.image), ratio = `${source.width}:${source.height}`, o = { prompt: dto.prompt, ratio, source: source.buf, signal: AbortSignal.timeout(240_000) };
        sent = true;
        const out = p === "gemini" ? await generateGemini(key, { ...o, model: s.geminiImageModel || GEMINI_IMAGE_DEFAULT }, this.fetch) : await generateOpenAi(key, { ...o, model: s.openaiImageModel || OPENAI_IMAGE_DEFAULT }, this.fetch);
        return await this.answer(out, ratio, [], false, uid);
      }
      if (dto.cutout) { // an object alone, its background taken away. A palette would colour the backdrop: the look (materials, finish) goes with the object, its references stand on the same backdrop
        const on = backdropFor(parts.subject), refs = (await this.hosted(dto.refs ?? [], b => refPicture(b, on.rgb))).flatMap(b => (b ? [b] : [])), prompt = cutoutPrompt([parts.subject.slice(0, 900), objectLook(dto.look)].filter(Boolean).map(x => x!.trim().replace(/[.\s]+$/, "")).join(". "), on), ratio = dto.ratio ?? "1:1", free = p === "cloudflare" || p === "flux";
        const draw = () => p === "cloudflare" ? generateCloudflare(key, { account: s.cloudflareAccountId, prompt, ratio, refs, signal: AbortSignal.timeout(120_000) }, this.fetch)
          : p === "gemini" ? generateGemini(key, { prompt, ratio, refs: refs.map(b => b.toString("base64")), visuals: true, model: s.geminiImageModel || GEMINI_IMAGE_DEFAULT, signal: AbortSignal.timeout(240_000) }, this.fetch)
          : p === "openai" ? generateOpenAi(key, { prompt, ratio, model: s.openaiImageModel || OPENAI_IMAGE_DEFAULT, signal: AbortSignal.timeout(240_000) }, this.fetch)
          : generateCover(this.makeClient(key), { model: s.hfModel, prompt, ratio, sleep: this.sleep, signal: AbortSignal.timeout(150_000) });
        sent = true;
        for (let again = free; ; again = false) { // free models draw a scene now and then: once more, at no cost to the person
          const raw = await draw();
          const done = async (cut: { buf: Buffer; width: number; height: number }) => ({ ...(await this.answer({ ...raw, ...cut }, ratio, [], false, uid)), cut: true });
          // finding the object leaves cleaner edges than taking a colour away (a glow, a shadow on the backdrop); the colour is for servers without it, and for what it doesn't see
          if (this.matting.installed()) try { return await done(await this.matting.cut(raw.buf)); } catch { /* below */ }
          try { return await done(await cutOut(raw.buf, on)); }
          catch (e) {
            if (!(e instanceof NotPlain)) throw e;
            if (!again) throw new BadGatewayException(e.message);
          }
        }
      }
      const profile = blog ? s.coverProfile : null, ratio = dto.ratio ?? parts.ratio ?? profile?.ratio ?? "16:9";
      const palette = !styled ? [] : blog ? profile?.palette ?? [] : dto.palette ?? [];
      const avoid = [parts.avoid, styled && blog ? s.imageNegative : ""].filter(Boolean).join(", ");
      let prompt = composePrompt(parts.subject, !styled ? "" : blog ? s.imageKeywords : dto.look, palette);
      const visuals = !blog && styled && (p === "cloudflare" || p === "gemini") ? (await this.hosted(dto.refs ?? [], b => refPicture(b))).flatMap(b => (b ? [b] : [])) : [];
      sent = true; // from here the provider may charge for it
      if (p === "cloudflare") { // FLUX: no "avoid" list
        const out = await generateCloudflare(key, { account: s.cloudflareAccountId, prompt, ratio, wide: blog && styled, refs: visuals, signal: AbortSignal.timeout(120_000) }, this.fetch);
        return await this.answer(out, ratio, palette, blog, uid);
      }
      if (p !== "flux") {
        if (avoid) prompt += ` Avoid: ${avoid}.`;
        const o = { prompt, ratio, signal: AbortSignal.timeout(240_000) };
        const refs = p === "gemini" && blog && styled ? await this.refs(dto.slug) : visuals.map(b => b.toString("base64"));
        const out = p === "gemini" ? await generateGemini(key, { ...o, refs, visuals: !!visuals.length, model: s.geminiImageModel || GEMINI_IMAGE_DEFAULT }, this.fetch) : await generateOpenAi(key, { ...o, model: s.openaiImageModel || OPENAI_IMAGE_DEFAULT }, this.fetch);
        return await this.answer(out, ratio, palette, blog, uid);
      }
      const out = await generateCover(this.makeClient(key), { model: s.hfModel, prompt, negative: avoid, ratio, sleep: this.sleep, signal: AbortSignal.timeout(150_000) });
      return await this.answer(out, ratio, palette, blog, uid);
    } catch (e: any) {
      if (/free images are used up/.test(e?.message ?? "")) sent = false; // the provider made nothing: not counted either
      throw e;
    } finally {
      if (!sent) { const i = h.indexOf(now); if (i >= 0) h.splice(i, 1); } // nothing was asked of the provider: not counted
      this.running.set(uid, Math.max(0, (this.running.get(uid) ?? 1) - 1));
    }
  }

  /** Gemini can look at pictures: it gets the latest published covers. Without them the written style still applies. */
  private async refs(slug?: string) {
    try { return await coverRefs(await this.articles.find({ status: "Live", img: { $nin: ["", null] } }).sort({ date: -1 }).limit(8).select("img slug").lean(), slug); } catch { return []; }
  }

  private async answer(out: { buf: Buffer; width: number; height: number; model: string }, ratio: string, palette: string[], blog: boolean, uid: string) {
    const match = blog && palette.length ? await paletteMatch(palette, out.buf).catch(() => null) : null;
    return { image: `data:image/webp;base64,${out.buf.toString("base64")}`, width: out.width, height: out.height, bytes: out.buf.length, model: out.model, ratio, match, left: Math.max(0, HOURLY_LIMIT - this.recent(uid).length) };
  }
}
