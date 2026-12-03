import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { AnyBulkWriteOperation, Model } from "mongoose";
import { BrandUpsert, WorkspaceDeltaDto, WorkspaceDto } from "./dto/workspace.dto";
import { SocialBrand } from "./schemas/brand.schema";
import { SocialDesign } from "./schemas/design.schema";
import { SocialContent } from "./schemas/content.schema";
import { SocialPost } from "./schemas/post.schema";
import { SocialTemplate } from "./schemas/template.schema";
import { SocialWorkspace, WORKSPACE_ID } from "./schemas/workspace.schema";
import { dropAt, hashOf, keepStrategyAuto, strip, withAt } from "./social.util";
import { mergePost } from "./publishing/post-state";
import { ConnectionsService } from "./publishing/connections.service";
import { NotionService } from "./notion/notion.service";
import { PublisherService } from "./publishing/publisher.service";
import { VersionsService } from "./versions.service";
import { CommentsService } from "./comments.service";
import { keepDesignSystem } from "./design-system/keep";

type Item = Record<string, any> & { id: string };

/** The parts of a content item an Owner approves */
const TEXT = ["brief", "copy", "slides"] as const;
/** JSON with object keys sorted (stored documents may list keys in another order); missing reads as null */
const canon = (v: unknown): string => JSON.stringify(v ?? null, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));

/**
 * Maps the studio's in-memory snapshot ({ brands, data, active, set }) onto
 * normalized collections: brands, designs, posts and workspaces.
 */
@Injectable()
export class WorkspaceService {
  constructor(
    @InjectModel(SocialBrand.name) private readonly brands: Model<SocialBrand>,
    @InjectModel(SocialDesign.name) private readonly designs: Model<SocialDesign>,
    @InjectModel(SocialPost.name) private readonly posts: Model<SocialPost>,
    @InjectModel(SocialTemplate.name) private readonly templates: Model<SocialTemplate>,
    @InjectModel(SocialWorkspace.name) private readonly workspaces: Model<SocialWorkspace>,
    private readonly conns: ConnectionsService,
    private readonly publisher: PublisherService,
    private readonly notion: NotionService,
    private readonly versions: VersionsService,
    private readonly comments: CommentsService,
    @InjectModel(SocialContent.name) private readonly contents: Model<SocialContent>,
  ) {}

  /** Rebuilds the snapshot the client expects, or null when nothing was saved yet. */
  async get(): Promise<WorkspaceDto | null> {
    const ws = await this.workspaces.findById(WORKSPACE_ID).lean();
    const [brands, designs, posts, templates, contents] = await Promise.all([
      this.brands.find().sort({ order: 1 }).lean(),
      this.designs.find().sort({ order: 1 }).lean(),
      this.posts.find().sort({ order: 1 }).lean(),
      this.templates.find().sort({ order: 1 }).lean(),
      this.contents.find().sort({ order: 1 }).lean(),
    ]);
    if (!brands.length) return null;

    const data: WorkspaceDto["data"] = {};
    const kits = brands.map((b) => {
      const { platforms, ideas, articles, extraData, ...kit } = b as Record<string, any>;
      data[b._id] = { designs: [], posts: [], contents: [], platforms: platforms || {}, ideas: ideas || [], articles: articles || [], ...(extraData || {}) };
      // Brand templates have their own collection (see BrandsService)
      return { id: b._id, ...strip(kit), templates: templates.filter((t) => t.brandId === b._id).map(strip) };
    });
    designs.forEach((d) => data[d.brandId]?.designs.push(withAt(d)));
    posts.forEach((p) => data[p.brandId]?.posts.push(strip(p)));
    contents.forEach((c) => data[c.brandId]?.contents?.push(strip(c)));

    const active = ws && kits.some((b) => b.id === ws.active) ? ws.active : kits[0].id;
    return { brands: kits, data, active, ...(ws?.set ? { set: ws.set } : {}) };
  }

  private brandDoc({ id, kit, content }: BrandUpsert, order: number) {
    // templates are written through /social/brands/:id/templates only, never by the kit sync
    const { id: _id, templates: _templates, ...fields } = kit;
    const { designs, posts, contents, platforms = {}, ideas = [], articles = [], ...extraData } = content || {};
    return { ...fields, _id: String(id), order, platforms, ideas, articles, extraData } as any;
  }

  /**
   * Replaces the whole workspace with a snapshot (e.g. restoring an "Export JSON" backup).
   * Unchanged designs/posts are skipped using a content hash.
   */
  async replace(dto: WorkspaceDto, actor: { role?: string } = {}) {
    const brandIds = dto.brands.map((b) => String(b.id));
    const owner = actor.role === "admin";
    // approveContent and strategy.auto are Owner-only: anyone else keeps the stored values (off for a new brand)
    const flags = owner ? new Map<string, boolean>() : await this.approveFlags(brandIds);
    const autos = owner ? new Map<string, boolean>() : await this.strategyAutos(brandIds);
    const lock = (doc: Record<string, any>, id: string) => (owner ? doc : this.lockBrand(doc, flags.get(id) ?? false, autos.get(id) ?? false));
    const refused: { brandId: string; id: string }[] = [];
    if (!owner) {
      for (const b of dto.brands) {
        const id = String(b.id), d = dto.data[id];
        if (!d?.contents?.length) continue;
        const list = d.contents.filter((c: Item) => c && c.id).map((item: Item) => ({ brandId: id, item }));
        refused.push(...(await this.guardContents(list, actor, flags)));
        d.contents = list.map((u: { item: Item }) => u.item);
      }
    }

    await this.brands.bulkWrite(
      dto.brands.map(
        (b, order): AnyBulkWriteOperation => ({
          replaceOne: { filter: { _id: String(b.id) }, replacement: lock(this.brandDoc({ id: b.id, kit: b, content: dto.data[b.id] }, order), String(b.id)), upsert: true },
        }),
      ),
      { ordered: false },
    );
    const gone = (await this.brands.find({ _id: { $nin: brandIds } }, { _id: 1 }).lean()).map((b) => String(b._id));
    await Promise.all([
      this.brands.deleteMany({ _id: { $nin: brandIds } }),
      this.designs.deleteMany({ brandId: { $nin: brandIds } }),
      this.posts.deleteMany({ brandId: { $nin: brandIds } }),
      this.contents.deleteMany({ brandId: { $nin: brandIds } }),
      this.templates.deleteMany({ brandId: { $nin: brandIds } }),
      this.conns.removeBrand(gone),
      this.publisher.removeBrand(gone),
    ]);

    for (const b of dto.brands) {
      const id = String(b.id), d = dto.data[id] || {};
      await Promise.all([
        this.syncItems(this.designs, id, d.designs || []),
        this.syncItems(this.posts, id, d.posts || []),
        this.syncItems(this.contents, id, d.contents || []),
        this.syncItems(this.templates, id, Array.isArray(b.templates) ? b.templates : []),
      ]);
    }

    const ws = await this.workspaces.findByIdAndUpdate(
      WORKSPACE_ID,
      { $set: { active: dto.active || brandIds[0], set: dto.set ?? {} } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
    return { ok: true, updatedAt: (ws as any)?.updatedAt, ...(refused.length ? { refused } : {}) };
  }

  /**
   * Applies the studio's incremental sync. Only items listed are written; only items the
   * client explicitly deleted are removed, so concurrent tabs / API clients don't clobber
   * each other (last write wins per brand, design or post).
   */
  async applyDelta(dto: WorkspaceDeltaDto, actor: { role?: string } = {}) {
    const del = dto.deleted || {};
    if (del.brands?.length) {
      const ids = del.brands;
      await Promise.all([
        this.brands.deleteMany({ _id: { $in: ids } }),
        this.designs.deleteMany({ brandId: { $in: ids } }),
        this.posts.deleteMany({ brandId: { $in: ids } }),
        this.contents.deleteMany({ brandId: { $in: ids } }),
        this.templates.deleteMany({ brandId: { $in: ids } }),
        this.conns.removeBrand(ids),
        this.publisher.removeBrand(ids),
        this.versions.removeBrands(ids),
        this.comments.removeBrands(ids),
      ]);
    }

    // The flag as stored before this request: the guard uses it, and non-Owners can't change it
    const flags = actor.role === "admin" ? new Map<string, boolean>() : await this.approveFlags([...(dto.brands || []).map((b) => b.id), ...(dto.contents || []).map((c) => c.brandId)]);
    // strategy.auto (weekly planning) is Owner-only too
    const autos = actor.role === "admin" || !dto.brands?.length ? new Map<string, boolean>() : await this.strategyAutos(dto.brands.map((b) => b.id));
    const lock = (doc: Record<string, any>, id: string) => (actor.role === "admin" ? doc : this.lockBrand(doc, flags.get(id) ?? false, autos.get(id) ?? false));
    if (dto.brands?.length) {
      const existing = new Map((await this.brands.find({}, { order: 1 }).lean()).map((b) => [b._id, b.order]));
      let next = existing.size;
      const orderOf = (id: string) => {
        const i = dto.brandOrder?.indexOf(id) ?? -1;
        return i >= 0 ? i : existing.get(id) ?? next++;
      };
      // A kit sent without designSystem (a tab loaded before the analysis) keeps the stored one
      const bare = dto.brands.filter((b) => b.kit && b.kit.designSystem === undefined).map((b) => b.id);
      const systems = new Map<string, unknown>(
        bare.length
          ? (await this.brands.find({ _id: { $in: bare } }, { designSystem: 1 }).lean<{ _id: string; designSystem?: unknown }[]>()).map((b) => [b._id, b.designSystem])
          : [],
      );
      await this.brands.bulkWrite(
        dto.brands.map((b): AnyBulkWriteOperation => ({
          replaceOne: { filter: { _id: b.id }, replacement: lock(this.brandDoc({ ...b, kit: keepDesignSystem(b.kit, systems.get(b.id)) }, orderOf(b.id)), b.id), upsert: true },
        })),
        { ordered: false },
      );
    }
    if (dto.brandOrder?.length) {
      await this.brands.bulkWrite(dto.brandOrder.map((id, order) => ({ updateOne: { filter: { _id: id }, update: { $set: { order } } } })));
    }

    const designs = await this.applyDesigns(dto.designs);
    await this.applyItems(this.designs, [], dto.designOrder, del.designs);
    await this.versions.removeFor(del.designs || []); // a deleted design's history and comments go with it
    await this.comments.removeFor(del.designs || []);
    await this.applyItems(this.posts, dto.posts, dto.postOrder, del.posts);
    if (dto.posts?.length || del.posts?.length) this.notion.reconcileSoon(); // Notion Calendar, when it shows every post

    const refused = await this.guardContents(dto.contents, actor, flags);
    await this.applyItems(this.contents, dto.contents, dto.contentOrder, del.contents);

    const $set: Record<string, unknown> = {};
    if (dto.active !== undefined) $set.active = dto.active;
    if (dto.set !== undefined) $set.set = dto.set;
    if (Object.keys($set).length) await this.workspaces.updateOne({ _id: WORKSPACE_ID }, { $set }, { upsert: true });
    return { ok: true, ...designs, ...(refused.length ? { refused } : {}) };
  }

  private async strategyAutos(ids: string[]) {
    const rows = await this.brands.find({ _id: { $in: [...new Set(ids.map(String))] } }, { "strategy.auto": 1 }).lean<{ _id: string; strategy?: { auto?: unknown } }[]>();
    return new Map(rows.map((r) => [String(r._id), r.strategy?.auto === true]));
  }

  /** A brand document as a non-Owner may write it: approveContent and strategy.auto as stored */
  private lockBrand(doc: Record<string, any>, approveContent: boolean, auto: boolean) {
    const out: Record<string, any> = { ...doc, approveContent };
    const strategy = keepStrategyAuto(doc.strategy, auto);
    if (strategy) out.strategy = strategy;
    return out;
  }

  /**
   * Owner-only approval. Only for brands with `approveContent`: a caller who isn't the Owner ('admin') can't
   * set Approved (unless it already is) or In design (unless Approved or already In design). The item is still
   * saved, but keeps its stored status and review (a brand-new item becomes Writing); it's listed in the result.
   * Approved or In design content whose brief, copy or slides change is saved as Writing (it needs approval again;
   * review kept as stored) and listed in the result too, so the client refetches it.
   */
  private async approveFlags(ids: string[]) {
    const rows = await this.brands.find({ _id: { $in: [...new Set(ids.map(String))] } }, { approveContent: 1 }).lean<{ _id: string; approveContent?: boolean }[]>();
    return new Map(rows.map((r) => [String(r._id), r.approveContent === true]));
  }

  private async guardContents(upserts: { brandId: string; item: Item }[] | undefined, actor: { role?: string }, flags: Map<string, boolean>) {
    const refused: { brandId: string; id: string }[] = [];
    if (!upserts?.length || actor.role === "admin") return refused;
    const list = upserts.filter((u) => u.item?.id && flags.get(u.brandId) === true);
    if (!list.length) return refused;
    const rows = await this.contents.find({ $or: list.map(({ brandId, item }) => ({ brandId, id: item.id })) }).select("brandId id status review brief copy slides").lean<Record<string, any>[]>();
    const stored = new Map(rows.map((r) => [`${r.brandId}|${r.id}`, r]));
    for (const u of list) {
      const prev = stored.get(`${u.brandId}|${u.item.id}`), was = prev?.status, now = u.item.status;
      const bad = (now === "Approved" && was !== "Approved") || (now === "In design" && was !== "Approved" && was !== "In design");
      const item: Item = { ...u.item };
      // only Owners write review
      if (prev?.review === undefined) delete item.review; else item.review = prev.review;
      if (bad) {
        refused.push({ brandId: u.brandId, id: u.item.id });
        if (prev) item.status = prev.status; else item.status = "Writing";
      }
      if ((was === "Approved" || was === "In design") && TEXT.some((k) => canon(item[k]) !== canon(prev?.[k]))) {
        if (!bad && item.status !== "Writing") refused.push({ brandId: u.brandId, id: u.item.id });
        item.status = "Writing";
      }
      u.item = item;
    }
    return refused;
  }

  /**
   * Design upserts with optimistic concurrency. Each one carries `rev`, the revision the client's copy is based on:
   * - same content as stored (hash): nothing is written;
   * - `rev` is the stored revision: the design is replaced and its revision goes up by one;
   * - `rev` is older (another tab or user saved meanwhile): refused, the stored design comes back in `conflicts`;
   * - `rev` is older but the stored revision was written by this client (its `wid` is in `mine`, the client's
   *   writes it never heard back about: keepalive on page exit, reload or closed tab mid-request): replaced.
   *   Every revision after `rev` is then the client's own, so its newer copy already includes them.
   * Upserts without `rev` (older clients) are written as before. Returns the revision of every design listed.
   * The stored `wid` names the last studio write; a server-side render ($set) keeps it, other writers clear it.
   */
  private async applyDesigns(upserts: { brandId: string; item: Item; rev?: number; wid?: string; mine?: string[] }[] = []) {
    const revs: Record<string, number> = {};
    const conflicts: { brandId: string; item: Item; rev: number }[] = [];
    const list = upserts.filter((u) => u.item && u.item.id).map((u) => ({ ...u, item: dropAt(u.item) as Item }));
    if (!list.length) return { revs, conflicts };
    type Row = { brandId: string; id: string; order: number; hash?: string; rev?: number; wid?: string };
    const ROW = { brandId: 1, id: 1, order: 1, hash: 1, rev: 1, wid: 1 };
    const stored = new Map(
      (await this.designs.find({ $or: list.map(({ brandId, item }) => ({ brandId, id: item.id })) }, ROW).lean<Row[]>())
        .map((r) => [`${r.brandId}|${r.id}`, r]),
    );
    /** Refused save; when the stored design already has this content (the same save delivered twice), it's not a conflict */
    const conflict = async (brandId: string, id: string, hash?: string) => {
      const d = await this.designs.findOne({ brandId, id }).lean<Record<string, any>>();
      if (!d) return;
      if (hash && d.hash === hash) return void (revs[`${brandId}|${id}`] = d.rev ?? 0);
      const { rev = 0, ...item } = withAt(d);
      conflicts.push({ brandId, item: item as Item, rev });
    };

    await Promise.all(list.map(async ({ brandId, item: raw, rev, wid, mine }) => {
      const { rev: _ignored, wid: _stored, ...item } = raw as Item & { rev?: number; wid?: string };
      const key = `${brandId}|${item.id}`, hash = hashOf(item);
      const own = (r?: Row) => !!r?.wid && Array.isArray(mine) && mine.includes(r.wid);
      let prev = stored.get(key);
      // a save racing this one (e.g. this client's own keepalive still landing) is read again once
      for (let attempt = 0; ; attempt++) {
        const cur = prev?.rev ?? 0;
        if (prev && prev.hash === hash) return void (revs[key] = cur);
        if (prev && rev !== undefined && rev !== cur && !own(prev)) return conflict(brandId, item.id, hash);
        const replacement = { ...item, brandId, order: prev?.order ?? Number.MAX_SAFE_INTEGER, hash, rev: cur + 1, ...(wid ? { wid } : {}) };
        // The filter repeats the revision just read, so a save that lands in between matches nothing: a conflict, not an overwrite
        const filter = prev ? { brandId, id: item.id, rev: prev.rev ?? { $exists: false } } : { brandId, id: item.id };
        try {
          const r = await this.designs.replaceOne(filter, replacement, { upsert: !prev });
          if (prev && !r.matchedCount) {
            if (attempt) return conflict(brandId, item.id, hash);
            prev = (await this.designs.findOne({ brandId, id: item.id }, ROW).lean<Row>()) ?? undefined;
            continue;
          }
        } catch (e: any) {
          if (e?.code === 11000) return conflict(brandId, item.id, hash); // created by another client at the same moment
          throw e;
        }
        return void (revs[key] = cur + 1);
      }
    }));
    return { revs, conflicts };
  }

  private async applyItems(
    model: Model<any>,
    upserts: { brandId: string; item: Item }[] = [],
    order: Record<string, string[]> = {},
    deleted: { brandId: string; id: string }[] = [],
  ) {
    const pos = (brandId: string, id: string) => order[brandId]?.indexOf(id) ?? -1;
    const list = upserts.filter((u) => u.item && u.item.id).map((u) => ({ ...u, item: dropAt(u.item) as Item }));
    const owned = await this.serverOwned(model, list);
    // An edit without a new order (rename, status…) keeps the item where it was
    const unplaced = list.filter(({ brandId, item }) => pos(brandId, item.id) < 0);
    const prev = unplaced.length
      ? new Map((await model.find({ $or: unplaced.map(({ brandId, item }) => ({ brandId, id: item.id })) }, { brandId: 1, id: 1, order: 1 }).lean<{ brandId: string; id: string; order: number }[]>()).map((r) => [`${r.brandId}|${r.id}`, r.order]))
      : new Map<string, number>();
    const ops: AnyBulkWriteOperation[] = list.map(({ brandId, item }) => {
      const i = pos(brandId, item.id), doc = owned ? mergePost(owned.get(`${brandId}|${item.id}`), item) : item;
      return {
        replaceOne: {
          filter: { brandId, id: item.id },
          replacement: { ...doc, brandId, order: i >= 0 ? i : prev.get(`${brandId}|${item.id}`) ?? Number.MAX_SAFE_INTEGER, hash: hashOf(item) },
          upsert: true,
        },
      };
    });
    Object.entries(order).forEach(([brandId, ids]) =>
      ids.forEach((id, i) => ops.push({ updateOne: { filter: { brandId, id }, update: { $set: { order: i } } } })),
    );
    if (ops.length) await model.bulkWrite(ops, { ordered: true });
    if (deleted.length) await model.deleteMany({ $or: deleted.map(({ brandId, id }) => ({ brandId, id })) });
  }

  /** Posts carry fields only the publisher writes (publish, media): load them so upserts keep them. */
  private async serverOwned(model: Model<any>, list: { brandId: string; item: Item }[]) {
    if (model !== (this.posts as Model<any>) || !list.length) return null;
    const rows = await model.find({ $or: list.map(({ brandId, item }) => ({ brandId, id: item.id })) }).select("brandId id status date time publish media review").lean<Record<string, any>[]>();
    return new Map(rows.map((r) => [`${r.brandId}|${r.id}`, r]));
  }

  private async syncItems(model: Model<any>, brandId: string, items: Item[]) {
    // `wid` names a studio write (applyDesigns): never taken from a snapshot
    const list = items.filter((i) => i && i.id).map((i) => { const { wid: _wid, ...item } = dropAt(i) as Item; return item as Item; });
    const existing = new Map(
      (await model.find({ brandId }, { id: 1, hash: 1, order: 1, rev: 1 }).lean<{ id: string; hash?: string; order: number; rev?: number }[]>()).map((e) => [e.id, e]),
    );
    const ops: AnyBulkWriteOperation[] = [];
    const owned = await this.serverOwned(model, list.map((item) => ({ brandId, item })));
    list.forEach((item, order) => {
      const hash = hashOf(item);
      const prev = existing.get(item.id);
      if (prev && prev.hash === hash && prev.order === order) return;
      const doc = owned ? mergePost(owned.get(`${brandId}|${item.id}`), item) : item;
      const rev = model === (this.designs as Model<any>) ? { rev: (prev?.rev ?? 0) + 1 } : {};
      ops.push({ replaceOne: { filter: { brandId, id: item.id }, replacement: { ...doc, brandId, order, hash, ...rev }, upsert: true } });
    });
    if (ops.length) await model.bulkWrite(ops, { ordered: false });
    await model.deleteMany({ brandId, id: { $nin: list.map((i) => i.id) } });
  }

  /** Wipes everything; the client seeds the demo workspace again on next load. */
  async reset() {
    await Promise.all([this.brands.deleteMany({}), this.designs.deleteMany({}), this.posts.deleteMany({}), this.contents.deleteMany({}), this.templates.deleteMany({}), this.workspaces.deleteMany({})]);
    return { ok: true };
  }

  async getSettings() {
    const ws = await this.workspaces.findById(WORKSPACE_ID).lean();
    return { active: ws?.active ?? null, set: ws?.set ?? {} };
  }

  async patchSettings(body: { active?: string; set?: Record<string, unknown> }) {
    const $set: Record<string, unknown> = {};
    if (typeof body.active === "string") $set.active = body.active;
    Object.entries(body.set || {}).forEach(([k, v]) => ($set["set." + k] = v));
    await this.workspaces.updateOne({ _id: WORKSPACE_ID }, { $set }, { upsert: true });
    return this.getSettings();
  }
}
