import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleInit } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { CreateBrandDto, CreateDesignDto, CreatePostDto, CreateTemplateDto, TemplateVersionDto, UpdateTemplateDto } from "./dto/resource.dto";
import { SocialBrand } from "./schemas/brand.schema";
import { SocialDesign } from "./schemas/design.schema";
import { SocialPost } from "./schemas/post.schema";
import { SocialTemplate } from "./schemas/template.schema";
import { SocialContent } from "./schemas/content.schema";
import { SocialWorkspace, WORKSPACE_ID } from "./schemas/workspace.schema";
import { dropAt, hashOf, keepStrategyAuto, newId, strip, withAt } from "./social.util";
import { ConnectionsService } from "./publishing/connections.service";
import { PublisherService } from "./publishing/publisher.service";
import { VersionsService } from "./versions.service";
import { CommentsService } from "./comments.service";

/** Versions one brand template can hold (they share its MongoDB document) */
const MAX_VERSIONS = 24;
/** Fields a client may not overwrite through PATCH */
const LOCKED = ["_id", "id", "brandId", "order", "hash", "rev", "wid", "createdAt", "updatedAt", "publish", "media"];
/** Darken/lighten a hex color, same as the studio's shade() */
const shade = (h: string, k: number) => {
  const n = parseInt(h.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * (1 + k))));
  return "#" + [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(f).map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase();
};
/** Top-level fields only: a dotted path ("strategy.auto", "publish.x") or a $ operator would slip past LOCKED and the Owner-only checks */
const plainKey = (k: string) => !k.includes(".") && !k.startsWith("$");
const editable = (body: Record<string, unknown>, actor: { role?: string } = {}) =>
  Object.fromEntries(Object.entries(body).filter(([k]) => plainKey(k) && !LOCKED.includes(k) && (k !== "approveContent" || actor.role === "admin"))); // approveContent is Owner-only

/** REST access to brands, designs and posts (for integrations, scripts and future clients). */
@Injectable()
export class BrandsService implements OnModuleInit {
  private readonly log = new Logger("BrandsService");

  constructor(
    @InjectModel(SocialBrand.name) private readonly brands: Model<SocialBrand>,
    @InjectModel(SocialDesign.name) private readonly designs: Model<SocialDesign>,
    @InjectModel(SocialPost.name) private readonly posts: Model<SocialPost>,
    @InjectModel(SocialTemplate.name) private readonly templates: Model<SocialTemplate>,
    @InjectModel(SocialWorkspace.name) private readonly workspaces: Model<SocialWorkspace>,
    private readonly conns: ConnectionsService,
    private readonly publisher: PublisherService,
    private readonly versions: VersionsService,
    private readonly comments: CommentsService,
    @InjectModel(SocialContent.name) private readonly contents: Model<SocialContent>,
  ) {}

  /**
   * Templates used to be stored inside the brand document (brand.templates). Move them to
   * their own collection once, so a brand with many image-heavy templates can still be saved.
   */
  async onModuleInit() {
    const legacy = await this.brands.find({ "templates.0": { $exists: true } }, { templates: 1 }).lean<{ _id: string; templates: Record<string, any>[] }[]>();
    for (const b of legacy) {
      const list = b.templates.filter((t) => t && t.id);
      const ops = list.map((t, order) => ({
        updateOne: { filter: { brandId: b._id, id: String(t.id) }, update: { $setOnInsert: { ...t, name: t.name || "Untitled template", brandId: b._id, order, hash: hashOf(t) } }, upsert: true },
      }));
      if (ops.length) await this.templates.bulkWrite(ops, { ordered: false });
      await this.brands.updateOne({ _id: b._id }, { $unset: { templates: 1 } });
      this.log.log(`Moved ${list.length} template(s) of brand "${b._id}" to social_templates`);
    }
  }

  private brandOut(b: Record<string, any>) {
    return { id: b._id, ...strip(b) };
  }

  private async mustBrand(id: string) {
    const b = await this.brands.findById(id).lean();
    if (!b) throw new NotFoundException(`Brand "${id}" not found`);
    return b;
  }

  /* ---------- brands ---------- */
  async listBrands() {
    const [list, designs, posts] = await Promise.all([
      this.brands.find().sort({ order: 1 }).lean(),
      this.designs.aggregate<{ _id: string; n: number }>([{ $group: { _id: "$brandId", n: { $sum: 1 } } }]),
      this.posts.aggregate<{ _id: string; n: number }>([{ $group: { _id: "$brandId", n: { $sum: 1 } } }]),
    ]);
    const count = (a: { _id: string; n: number }[], id: string) => a.find((x) => x._id === id)?.n ?? 0;
    return list.map((b) => ({ ...this.brandOut(b), counts: { designs: count(designs, b._id), posts: count(posts, b._id) } }));
  }

  async getBrand(id: string) {
    return this.brandOut(await this.mustBrand(id));
  }

  async createBrand(dto: CreateBrandDto, actor: { role?: string } = {}) {
    const { id, color, ...rest } = dto;
    const _id = id || "b" + newId();
    const col = color || "#6366f1";
    const order = await this.brands.countDocuments();
    const name = String(rest.name);
    const words = name.trim().split(/\s+/).filter(Boolean);
    const initials = (words.length > 1 ? words[0][0] + words[1][0] : (words[0] || "?").slice(0, 2)).toUpperCase();
    // Same defaults as "Add brand" in the studio
    const doc = await this.brands.create({
      initials,
      handle: "", website: "", industry: "", tagline: "", about: "", audience: "", voice: "", dos: "", donts: "", hashtags: "", cta: "",
      lang: "English",
      defaultRatio: "4:5",
      colors: [["Primary", col], ["Dark", "#0B1220"], ["Light", "#F8FAFC"], ["Neutral", "#94A3B8"], ["Accent", shade(col, -0.28)]].map(([n, hex]) => ({ id: "c" + newId(), name: n, hex })),
      fonts: { heading: "Plus Jakarta Sans", body: "Inter", arabic: "Cairo" },
      ideas: [
        { t: "Announce " + name + " with a launch post", cat: "Announcement", p: 80, tpl: "launch" },
        { t: "Share a customer quote as a social proof post", cat: "Proof", p: 60, tpl: "testimonial" },
      ],
      ...editable(rest, actor),
      // weekly planning starts off unless the Owner creates the brand with it on
      ...(actor.role !== "admin" && "strategy" in rest ? { strategy: keepStrategyAuto((rest as Record<string, unknown>).strategy, false) ?? (rest as Record<string, unknown>).strategy } : {}),
      _id,
      order,
    });
    return this.brandOut(doc.toObject());
  }

  async updateBrand(id: string, body: Record<string, unknown>, actor: { role?: string } = {}) {
    const $set = editable(body, actor);
    // Weekly planning (strategy.auto) is Owner-only too: anyone else keeps the stored value
    if ("strategy" in $set && actor.role !== "admin") {
      const cur = await this.brands.findById(id, { "strategy.auto": 1 }).lean<{ strategy?: { auto?: unknown } }>();
      if (!cur) throw new NotFoundException(`Brand "${id}" not found`);
      const s = keepStrategyAuto($set.strategy, cur.strategy?.auto === true);
      if (s) $set.strategy = s;
    }
    const b = await this.brands.findByIdAndUpdate(id, { $set }, { new: true }).lean();
    if (!b) throw new NotFoundException(`Brand "${id}" not found`);
    return this.brandOut(b);
  }

  async deleteBrand(id: string) {
    await this.mustBrand(id);
    await Promise.all([
      this.brands.deleteOne({ _id: id }), this.designs.deleteMany({ brandId: id }), this.posts.deleteMany({ brandId: id }), this.templates.deleteMany({ brandId: id }), this.contents.deleteMany({ brandId: id }),
      this.conns.removeBrand([id]), this.publisher.removeBrand([id]),
    ]);
    const ws = await this.workspaces.findById(WORKSPACE_ID).lean();
    if (ws?.active === id) {
      const first = await this.brands.findOne().sort({ order: 1 }).lean();
      await this.workspaces.updateOne({ _id: WORKSPACE_ID }, { $set: { active: first?._id ?? "" } });
    }
    return { ok: true };
  }

  /* ---------- designs ---------- */
  async listDesigns(brandId: string, q?: string) {
    await this.mustBrand(brandId);
    const filter: Record<string, unknown> = { brandId };
    if (q) filter.name = { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
    return (await this.designs.find(filter).sort({ order: 1 }).lean()).map(withAt);
  }

  async getDesign(brandId: string, id: string) {
    const d = await this.designs.findOne({ brandId, id }).lean();
    if (!d) throw new NotFoundException(`Design "${id}" not found`);
    return withAt(d);
  }

  async createDesign(brandId: string, dto: CreateDesignDto) {
    await this.mustBrand(brandId);
    const item = { status: "Draft", source: "Template", upd: "Just now", ratio: "4:5", tpl: "blank", ...dto, id: dto.id || "d" + newId() };
    // New designs go first in the library, like in the studio
    await this.designs.updateMany({ brandId }, { $inc: { order: 1 } });
    const doc = await this.designs.create({ ...item, brandId, order: 0, hash: hashOf(item), rev: 1 });
    return withAt(doc.toObject());
  }

  async updateDesign(brandId: string, id: string, body: Record<string, unknown>) {
    const d = await this.designs.findOneAndUpdate({ brandId, id }, { $set: { ...dropAt(editable(body)), hash: "" }, $inc: { rev: 1 }, $unset: { wid: 1 } }, { new: true }).lean();
    if (!d) throw new NotFoundException(`Design "${id}" not found`);
    return withAt(d);
  }

  async deleteDesign(brandId: string, id: string) {
    const r = await this.designs.deleteOne({ brandId, id });
    if (!r.deletedCount) throw new NotFoundException(`Design "${id}" not found`);
    await this.posts.deleteMany({ brandId, d: id });
    await this.versions.removeFor([{ brandId, id }]);
    await this.comments.removeFor([{ brandId, id }]);
    return { ok: true };
  }

  /* ---------- brand templates ---------- */
  async listTemplates(brandId: string) {
    await this.mustBrand(brandId);
    return (await this.templates.find({ brandId }).sort({ order: 1 }).lean()).map(strip);
  }

  async createTemplate(brandId: string, dto: CreateTemplateDto) {
    await this.mustBrand(brandId);
    const item = { ...dto, name: dto.name.trim(), id: dto.id || "t" + newId() };
    // Newest first, like the studio's list
    await this.templates.updateMany({ brandId }, { $inc: { order: 1 } });
    const doc = await this.templates.findOneAndUpdate(
      { brandId, id: item.id },
      { $set: { ...item, brandId, order: 0, hash: hashOf(item) } },
      { upsert: true, new: true },
    ).lean();
    return strip(doc);
  }

  async updateTemplate(brandId: string, id: string, dto: UpdateTemplateDto) {
    const $set: Record<string, unknown> = { ...editable(dto as Record<string, unknown>), hash: "" };
    if (typeof dto.name === "string") $set.name = dto.name.trim();
    const t = await this.templates.findOneAndUpdate({ brandId, id }, { $set }, { new: true }).lean();
    if (!t) throw new NotFoundException(`Template "${id}" not found`);
    return strip(t);
  }

  /** Adds a version (oldest first). Versions live in the template's document, so a template keeps at most MAX_VERSIONS. */
  async addTemplateVersion(brandId: string, id: string, dto: TemplateVersionDto) {
    const v = { ...dto, name: dto.name.trim(), id: dto.id || "v" + newId(), at: new Date().toISOString() };
    const t = await this.templates.findOneAndUpdate(
      { brandId, id, [`versions.${MAX_VERSIONS - 1}`]: { $exists: false } },
      { $push: { versions: v }, $set: { hash: "" } },
      { new: true },
    ).lean();
    if (t) return strip(t);
    if (await this.templates.exists({ brandId, id })) throw new BadRequestException(`A template keeps at most ${MAX_VERSIONS} versions: delete one first`);
    throw new NotFoundException(`Template "${id}" not found`);
  }

  async deleteTemplateVersion(brandId: string, id: string, vid: string) {
    const t = await this.templates.findOneAndUpdate({ brandId, id }, { $pull: { versions: { id: vid } }, $set: { hash: "" } }, { new: true }).lean();
    if (!t) throw new NotFoundException(`Template "${id}" not found`);
    return strip(t);
  }

  async deleteTemplate(brandId: string, id: string) {
    const r = await this.templates.deleteOne({ brandId, id });
    if (!r.deletedCount) throw new NotFoundException(`Template "${id}" not found`);
    return { ok: true };
  }

  /* ---------- posts ---------- */
  async listPosts(brandId: string, from?: string, to?: string, status?: string) {
    await this.mustBrand(brandId);
    const filter: Record<string, any> = { brandId };
    if (from || to) filter.date = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
    if (status) filter.status = status;
    return (await this.posts.find(filter).sort({ date: 1, time: 1 }).lean()).map(strip);
  }

  async createPost(brandId: string, dto: CreatePostDto) {
    await this.mustBrand(brandId);
    if (!(await this.designs.exists({ brandId, id: dto.d }))) throw new NotFoundException(`Design "${dto.d}" not found`);
    const item = { status: "Scheduled", ...dto, id: dto.id || "p" + newId() };
    const order = await this.posts.countDocuments({ brandId });
    const doc = await this.posts.create({ ...item, brandId, order, hash: hashOf(item) });
    return strip(doc.toObject());
  }

  async updatePost(brandId: string, id: string, body: Record<string, unknown>) {
    const p = await this.posts.findOneAndUpdate({ brandId, id }, { $set: { ...editable(body), hash: "" } }, { new: true }).lean();
    if (!p) throw new NotFoundException(`Post "${id}" not found`);
    return strip(p);
  }

  async deletePost(brandId: string, id: string) {
    const r = await this.posts.deleteOne({ brandId, id });
    if (!r.deletedCount) throw new NotFoundException(`Post "${id}" not found`);
    return { ok: true };
  }
}
