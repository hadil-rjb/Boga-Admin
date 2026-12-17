import { Type } from "class-transformer";
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength, ValidateNested, ValidateBy } from "class-validator";
import { CALM, SHAPES, SPOTS } from "../scenes";

const MODEL = /^[\w.\-:\/]+$/;
/** Image providers of Settings → AI images, the default first */
export const IMAGE_PROVIDERS = ["flux", "cloudflare", "gemini", "openai"] as const;
export type ImageProvider = (typeof IMAGE_PROVIDERS)[number];

export const validRatio = (v: unknown) => {
  const m = /^(\d{1,4}(?:\.\d{1,3})?):(\d{1,4}(?:\.\d{1,3})?)$/.exec(String(v)), r = m ? Number(m[1]) / Number(m[2]) : NaN;
  return r >= 0.333 && r <= 3.001;
};
const IsImageRatio = () => ValidateBy({ name: "imageRatio", validator: { validate: validRatio, defaultMessage: () => "The shape must be between 1:3 and 3:1" } });

export class UpdateAiSettingsDto {
  @IsOptional() @IsIn(["anthropic", "groq"]) provider?: "anthropic" | "groq";
  @IsOptional() @IsString() @MaxLength(120) @Matches(MODEL) anthropicModel?: string;
  @IsOptional() @IsString() @MaxLength(120) @Matches(MODEL) groqModel?: string;
  @IsOptional() @IsString() @MinLength(10) @MaxLength(400) anthropicKey?: string;
  @IsOptional() @IsString() @MinLength(10) @MaxLength(400) groqKey?: string;
  @IsOptional() @IsArray() @IsIn(["anthropic", "groq", "hf", "openaiImage", "geminiImage", "cloudflareImage"], { each: true }) clearKeys?: ("anthropic" | "groq" | "hf" | "openaiImage" | "geminiImage" | "cloudflareImage")[];
  @IsOptional() @IsString() @MinLength(10) @MaxLength(400) hfKey?: string;
  @IsOptional() @IsString() @MaxLength(120) @Matches(/^[\w.-]+\/[\w.-]+$/) hfModel?: string;
  @IsOptional() @IsString() @MinLength(10) @MaxLength(400) openaiImageKey?: string;
  @IsOptional() @IsString() @MaxLength(120) @Matches(/^(gpt-image-|chatgpt-image)[\w.-]+$/) openaiImageModel?: string;
  @IsOptional() @IsString() @MinLength(10) @MaxLength(400) geminiImageKey?: string;
  @IsOptional() @IsString() @MaxLength(120) @Matches(/^gemini-[\w.-]+$/) geminiImageModel?: string;
  @IsOptional() @IsString() @MinLength(10) @MaxLength(400) cloudflareImageKey?: string;
  @IsOptional() @Matches(/^[0-9a-f]{32}$/i, { message: "The Cloudflare Account ID is 32 letters and digits. Copy it from the Workers AI page" }) cloudflareAccountId?: string;
  @IsOptional() @IsString() @MaxLength(600) imageKeywords?: string;
  @IsOptional() @IsString() @MaxLength(400) imageNegative?: string;
  @IsOptional() @IsString() @MaxLength(2000) brief?: string;
  @IsOptional() @IsString() @MaxLength(40) language?: string;
  @IsOptional() @IsString() @MaxLength(2500) coverStyle?: string;
}
export class FixArticleDto {
  @IsString() @MinLength(1) @MaxLength(200) title: string;
  @IsString() @MaxLength(200) slug: string;
  @IsOptional() @IsString() @MaxLength(400) meta?: string;
  @IsOptional() @IsString() @MaxLength(400) sub?: string;
  @IsOptional() @IsString() @MaxLength(300) alt?: string;
  @IsOptional() @IsString() @MaxLength(3_000_000) img?: string;
  @IsOptional() @IsString() @MaxLength(80) cat?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(5) @IsString({ each: true }) t?: string[];
  @IsOptional() @IsString() @MaxLength(60_000) html?: string;
  @IsOptional() @IsString() @MaxLength(20) status?: string;
  @IsOptional() @IsBoolean() proofread?: boolean;
  /** "fix" (default): the failing checks; "refresh": rework title, meta and content around the page's real queries; "snippet": title and meta only, for more clicks */
  @IsOptional() @IsIn(["fix", "refresh", "snippet"]) mode?: "fix" | "refresh" | "snippet";
  @IsOptional() @IsString() @MaxLength(120) focus?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => SearchQueryDto) queries?: SearchQueryDto[];
}
export class ReviewArticleDto {
  @IsString() @MinLength(1) @MaxLength(200) title: string;
  @IsString() @MinLength(1) @MaxLength(60_000) html: string;
}
/** One real Search Console query of the page being refreshed */
export class SearchQueryDto {
  @IsString() @MinLength(1) @MaxLength(120) query: string;
  @IsNumber() @Min(0) clicks: number;
  @IsNumber() @Min(0) impressions: number;
  @IsNumber() @Min(0) position: number;
}
export class CoverPromptDto {
  @IsString() @MinLength(1) @MaxLength(200) title: string;
  @IsOptional() @IsString() @MaxLength(80) cat?: string;
  @IsOptional() @IsString() @MaxLength(400) meta?: string;
  @IsOptional() @IsString() @MaxLength(400) sub?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(5) @IsString({ each: true }) t?: string[];
  @IsOptional() @IsString() @MaxLength(8000) text?: string;
  /** Section headings of the article */
  @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @MaxLength(300, { each: true }) heads?: string[];
  /** Covers already proposed for this article */
  @IsOptional() @IsArray() @ArrayMaxSize(5) @IsString({ each: true }) @MaxLength(1000, { each: true }) avoid?: string[];
}
export class GenerateIdeasDto {
  @IsOptional() @IsInt() @Min(1) @Max(10) count?: number;
  @IsOptional() @IsString() @MaxLength(200) focus?: string;
}
export class GenerateArticleDto {
  @IsOptional() @Matches(/^(\d{4}-\d{2}-\d{2})?$/, { message: "date au format YYYY-MM-DD" }) date?: string;
}
export class SocialCaptionDto {
  @IsString() @MinLength(1) @MaxLength(120) brand: string;
  @IsOptional() @IsString() @MaxLength(2000) voice?: string;
  @IsOptional() @IsString() @MaxLength(1000) dos?: string;
  @IsOptional() @IsString() @MaxLength(1000) donts?: string;
  @IsOptional() @IsString() @MaxLength(400) hashtags?: string;
  @IsOptional() @IsString() @MaxLength(200) cta?: string;
  @IsOptional() @IsString() @MaxLength(40) language?: string;
  @IsOptional() @IsString() @MaxLength(40) tone?: string;
  @IsString() @MaxLength(120) design: string;
  /** Texts on the slides, top to bottom */
  @IsOptional() @IsArray() @ArrayMaxSize(80) @IsString({ each: true }) @MaxLength(400, { each: true }) texts?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(7) @IsIn(["ig", "li", "x", "fb", "tt", "tg", "yt"], { each: true }) networks?: string[];
  /** First slide as a JPEG/PNG data URL, so the model sees the visual */
  @IsOptional() @IsString() @Matches(/^data:image\/(png|jpeg|webp);base64,/) @MaxLength(4_000_000) image?: string;
}
export class SocialContentDto {
  @IsIn(["hooks", "body", "cta", "caption", "slides", "improve", "check", "draft", "pillars", "gems", "questions", "translate"]) action: "hooks" | "body" | "cta" | "caption" | "slides" | "improve" | "check" | "draft" | "pillars" | "gems" | "questions" | "translate";
  @IsString() @MinLength(1) @MaxLength(120) brand: string;
  @IsOptional() @IsString() @MaxLength(2000) voice?: string;
  @IsOptional() @IsString() @MaxLength(1000) dos?: string;
  @IsOptional() @IsString() @MaxLength(1000) donts?: string;
  @IsOptional() @IsString() @MaxLength(40) lang?: string;
  @IsOptional() @IsString() @MaxLength(300) audience?: string;
  @IsOptional() @IsString() @MaxLength(200) cta?: string;
  @IsOptional() @IsString() @MaxLength(400) hashtags?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(7) @IsIn(["ig", "li", "x", "fb", "tt", "tg", "yt"], { each: true }) networks?: string[];
  /** The post's brief: idea, objective, audience, message, format (single | carousel) */
  @IsOptional() @IsObject() brief?: { idea?: string; objective?: string; audience?: string; message?: string; format?: string; type?: string; inspo?: string; risk?: string };
  /** The copy written so far */
  @IsOptional() @IsObject() copy?: { hook?: string; body?: string; cta?: string; caption?: string; coverQ?: string; closeQ?: string };
  @IsOptional() @IsArray() @ArrayMaxSize(30) slides?: { type?: string; title?: string; body?: string }[];
  /** Strategy draft: angle, why this post, and the sources behind it */
  @IsOptional() @IsString() @MaxLength(400) angle?: string;
  @IsOptional() @IsString() @MaxLength(400) why?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(8) @IsString({ each: true }) @MaxLength(200, { each: true }) sources?: string[];
  /** improve: the copy field; questions: cover | close */
  @IsOptional() @IsIn(["hook", "body", "cta", "caption", "cover", "close"]) field?: "hook" | "body" | "cta" | "caption" | "cover" | "close";
  /** questions: the hook type (guess | personal | side) */
  @IsOptional() @IsIn(["guess", "personal", "side"]) qtype?: "guess" | "personal" | "side";
  @IsOptional() @IsString() @MaxLength(2200) text?: string;
  @IsOptional() @IsIn(["improve", "shorter", "punchier", "voice"]) style?: "improve" | "shorter" | "punchier" | "voice";
}
/** Texts to illustrate (Studio → Layouts). avoid: scenes already used; about: the brand in a few words; calm: the side left free */
export class ScenesDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) @IsString({ each: true }) @MinLength(1, { each: true }) @MaxLength(300, { each: true }) texts: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @MaxLength(700, { each: true }) avoid?: string[];
  @IsOptional() @IsString() @MaxLength(200) about?: string;
  @IsOptional() @IsIn(SHAPES) shape?: (typeof SHAPES)[number];
  @IsOptional() @IsIn(CALM) calm?: (typeof CALM)[number];
  /** The parts of the picture nothing covers: the subject goes there */
  @IsOptional() @IsArray() @ArrayMaxSize(3) @IsIn(SPOTS, { each: true }) spots?: (typeof SPOTS)[number][];
  /** The brand's picture style in words, and its colours */
  @IsOptional() @IsString() @MaxLength(420) look?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(6) @Matches(/^#[0-9a-f]{6}$/i, { each: true }) palette?: string[];
  /** The brand's earlier backgrounds, small: the new ones follow their style */
  @IsOptional() @IsArray() @ArrayMaxSize(3) @IsString({ each: true }) @MaxLength(600_000, { each: true }) @Matches(/^data:image\/(png|jpeg|webp);base64,/, { each: true }) refs?: string[];
  /** refs are pictures chosen as inspiration, not the brand's earlier ones */
  @IsOptional() @IsBoolean() inspo?: boolean;
  /** Objects to cut out, instead of whole scenes */
  @IsOptional() @IsBoolean() element?: boolean;
}
/** One generated image. ratio: between 1:3 and 3:1, decimals allowed (a design's own shape) */
export class ImageDto {
  @IsString() @MinLength(3) @MaxLength(3000) prompt: string;
  @IsOptional() @IsIn(IMAGE_PROVIDERS) provider?: ImageProvider;
  @IsOptional() @IsString() @IsImageRatio() ratio?: string;
  /** Where it will be used: blog covers follow the cover style, social images the palette sent with them */
  @IsOptional() @IsIn(["blog", "social"]) use?: "blog" | "social";
  /** The article the cover is for (its own current cover is not used as a reference) */
  @IsOptional() @IsString() @MaxLength(200) slug?: string;
  /** false: the prompt alone, without the brand look */
  @IsOptional() @IsBoolean() style?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(6) @Matches(/^#[0-9a-f]{6}$/i, { each: true }) palette?: string[];
  /** Social images: the brand's look in words (its design system), put before the prompt */
  @IsOptional() @IsString() @MaxLength(600) look?: string;
  /** The brand's earlier visuals to follow: ids of hosted pictures */
  @IsOptional() @IsArray() @ArrayMaxSize(4) @Matches(/^[0-9a-f]{24}$/, { each: true }) refs?: string[];
  /** One object without a background (transparent, trimmed) instead of a scene */
  @IsOptional() @IsBoolean() cutout?: boolean;
  /** A picture to change: the prompt is then the edit. Gemini and OpenAI only */
  @IsOptional() @IsString() @MaxLength(9_000_000) @Matches(/^data:image\/(png|jpeg|webp);base64,/) image?: string;
}
export class TestImagesDto {
  @IsIn(IMAGE_PROVIDERS) provider: ImageProvider;
}

/** One turn of the Studio Agent (see agent.ts): the conversation so far and the editor's state */
export class AgentStepDto {
  @IsOptional() @IsIn(["anthropic", "groq"]) provider?: "anthropic" | "groq";
  @IsOptional() @IsString() @Matches(/^[\w.:\/-]{1,120}$/, { message: "invalid model id" }) model?: string;
  /** The agent's mode (see agent.ts): which tools and prompt this turn gets. Missing: design */
  @IsOptional() @IsIn(["design", "animate", "video"]) mode?: "design" | "animate" | "video";
  /** The design, the selection and the brand kit as JSON, built by the studio */
  @IsString() @MaxLength(120_000) context: string;
  /** Provider-neutral messages: user / assistant (text, tool calls) / tool (results); checked in agent.ts */
  @IsArray() @ArrayMaxSize(80) messages: unknown[];
}

export class SceneBriefDto {
  @IsIn(["intro", "body", "outro"]) kind: string;
  /** Length of the scene, in seconds */
  @IsNumber() @Min(0.5) @Max(120) seconds: number;
  @IsOptional() @IsArray() @ArrayMaxSize(40) @IsString({ each: true }) @MaxLength(400, { each: true }) texts?: string[];
}
/** Voice-over script: one spoken line per scene, sized to the scene's length */
export class VoiceScriptDto {
  @IsString() @MinLength(1) @MaxLength(120) brand: string;
  @IsOptional() @IsString() @MaxLength(2000) voice?: string;
  @IsOptional() @IsString() @MaxLength(40) language?: string;
  @IsOptional() @IsString() @MaxLength(40) tone?: string;
  @IsOptional() @IsString() @MaxLength(200) topic?: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => SceneBriefDto) scenes: SceneBriefDto[];
}
export class VoiceoverDto {
  @IsString() @MinLength(1) @MaxLength(1500) text: string;
  /** A local voice: a Kokoro id (af_heart, ff_siwis…), "piper:<file>", or an Arabic F5 voice "f5:<model>:<sample>"
      (f5:habibi-EGY:silma; "custom" with refMedia and refText for a brand's own recording) */
  @IsOptional() @IsString() @MaxLength(80) @Matches(/^((piper|f5):)?[\w.:-]+$/) voice?: string;
  /** A brand's own voice sample (an audio file hosted by the API) and what is said in it, for "f5:<model>:custom" */
  @IsOptional() @IsString() @Matches(/^[0-9a-f]{24}$/) refMedia?: string;
  @IsOptional() @IsString() @MaxLength(400) refText?: string;
  /** Speaking speed (1 = normal) and, for Kokoro, the language code (en-us, fr-fr…; defaults to the voice's) */
  @IsOptional() @IsNumber() @Min(0.6) @Max(1.5) speed?: number;
  @IsOptional() @IsString() @MaxLength(10) lang?: string;
}
export class MusicDto {
  @IsString() @MinLength(3) @MaxLength(300) prompt: string;
  @IsOptional() @IsNumber() @Min(3) @Max(30) seconds?: number;
}
export class CutoutDto {
  /** The picture whose background goes */
  @IsString() @MaxLength(12_000_000) @Matches(/^data:image\/(png|jpeg|webp);base64,/) image: string;
  /** false: the picture keeps its frame instead of being trimmed to the object */
  @IsOptional() @IsBoolean() trim?: boolean;
}
/** A brand's pictures (ids of hosted ones), to learn the style of its visuals */
export class VisualStyleDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(48) @Matches(/^[0-9a-f]{24}$/, { each: true }) ids: string[];
  @IsOptional() @IsString() @MaxLength(200) about?: string;
}
