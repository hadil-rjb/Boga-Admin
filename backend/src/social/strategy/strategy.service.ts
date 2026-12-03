import { BadGatewayException, BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { AiService } from "../../ai/ai.service";
import { SocialBrand, SocialBrandDocument } from "../schemas/brand.schema";
import { SocialContent, SocialContentDocument } from "../schemas/content.schema";
import { SocialProposal, SocialProposalDocument } from "../schemas/proposal.schema";
import { SocialStrategyRun, SocialStrategyRunDocument } from "../schemas/strategy-run.schema";
import { buildPlanPrompt, buildTrendsPrompt, parsePlan, parseTrends, rawTrends, type ProposalDraft, type SignalPack, type Trend } from "./prompts";
import { gatherSignals, loadShared } from "./signals";

export type StrategyActor = { id: string; role: string; name: string };
export const SYSTEM_ACTOR: StrategyActor = { id: "system", role: "admin", name: "Weekly run" };
export type RunKind = "weekly" | "manual";
export type Proposal = {
  id: string; brandId: string; date: string; format: "single" | "carousel"; pillar: string; title: string; angle: string; objective: string; why: string;
  sources: ProposalDraft["sources"]; status: "pending" | "approved" | "rejected" | "expired"; reason?: string;
  run: { id: string; kind: RunKind; at: string }; contentId?: string; decidedBy?: string; decidedAt?: string;
};
export type StrategyRun = { id: string; brandId: string; week: string; kind: RunKind; at: string; proposed: number; skipped: string[]; error?: string };

const DEFAULT_TZ = "Africa/Tunis";
const TRENDS_TTL = 6 * 3600_000;
/** Raw headlines (no AI key) go stale sooner than an AI-ranked list */
const RAW_TTL = 15 * 60_000;
const DAY = 86400000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const STATUSES = ["pending", "approved", "rejected", "expired"];
const EDITABLE = ["date", "format", "pillar", "title", "angle"] as const;
const shift = (d: string, n: number) => new Date(Date.parse(d + "T00:00:00Z") + n * DAY).toISOString().slice(0, 10);
const newId = (prefix: string) => prefix + Array.from({ length: 8 }, () => Math.floor(Math.random() * 36).toString(36)).join("");
const NO_KEY = "No AI key yet — add one in Settings → AI first";
/** A stored document as the API sends it: no Mongo id and no approve nonce (only the tab that sent it may retry with it) */
const clean = <T extends { _id?: unknown }>(d: T | null): Omit<T, "_id"> | null => { if (!d) return null; const { _id, approveNonce, ...rest } = d as any; return rest; };
/** The per-click approve nonce: any string of 6 to 64 characters */
const validNonce = (v: unknown): v is string => typeof v === "string" && v.length >= 6 && v.length <= 64;

@Injectable()
export class StrategyService {
  /** Tests replace these two */
  clock: () => Date = () => new Date();
  signals: typeof gatherSignals = gatherSignals;
  private cache = new Map<string, { at: number; trends: Trend[]; ranked: boolean }>();
  /** One trends computation per brand at a time: requests that arrive meanwhile share it */
  private inflight = new Map<string, Promise<{ trends: Trend[]; at: string; ranked: boolean }>>();

  constructor(
    @InjectModel(SocialBrand.name) private brands: Model<SocialBrandDocument>,
    @InjectModel(SocialContent.name) private contents: Model<SocialContentDocument>,
    @InjectModel(SocialProposal.name) private proposals: Model<SocialProposalDocument>,
    @InjectModel(SocialStrategyRun.name) private runsModel: Model<SocialStrategyRunDocument>,
    private ai: AiService,
  ) {}

  private today(tz = DEFAULT_TZ) {
    try { return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(this.clock()); }
    catch { return this.clock().toISOString().slice(0, 10); }
  }

  private async brand(brandId: string) {
    const b = await this.brands.findOne({ _id: brandId }).lean();
    if (!b) throw new NotFoundException("Brand not found");
    return b as any;
  }

  private async weekKey(date: string) { return (await loadShared()).model.isoWeekKey(date) as string; }

  /** Pending proposals whose day has passed become expired */
  async expire(brandId: string, today: string) {
    await this.proposals.updateMany({ brandId, status: "pending", date: { $lt: today } }, { $set: { status: "expired" } });
  }

  async list(brandId: string, q: { from?: string; to?: string; status?: string }): Promise<Proposal[]> {
    await this.expire(brandId, this.today());
    const f: Record<string, any> = { brandId };
    if (typeof q.status === "string" && STATUSES.includes(q.status)) f.status = q.status;
    const range: Record<string, string> = {};
    if (q.from && DATE.test(q.from)) range.$gte = q.from;
    if (q.to && DATE.test(q.to)) range.$lte = q.to;
    if (Object.keys(range).length) f.date = range;
    const rows = await this.proposals.find(f).sort({ date: 1 }).lean();
    return rows.map((r) => clean(r as any) as Proposal);
  }

  /** The signal pack for a window: the brand's contents, pending proposals and recent rejections feed the memory and the open slots */
  private async pack(brandId: string, from: string, to: string, today: string, tz: string, opts: { exceptId?: string; extraRejected?: { title: string; reason?: string }[] } = {}): Promise<SignalPack> {
    const brand = await this.brand(brandId);
    const since = new Date(this.clock().getTime() - 90 * DAY).toISOString();
    const [contents, pending, rejected] = await Promise.all([
      this.contents.find({ brandId }).select("id title date pillar status").lean(),
      this.proposals.find({ brandId, status: "pending" }).lean(),
      this.proposals.find({ brandId, status: "rejected", decidedAt: { $gte: since } }).lean(),
    ]);
    const p = await this.signals({
      brand, contents: contents as any[],
      proposals: (pending as any[]).filter((x) => x.id !== opts.exceptId),
      rejected: (rejected as any[]).map((r) => ({ title: r.title, reason: r.reason, decidedAt: r.decidedAt })),
      from, to, today, tz,
    });
    if (opts.extraRejected?.length) p.rejected = [...opts.extraRejected, ...p.rejected];
    return p;
  }

  async recordRun(brandId: string, r: { kind: RunKind; week?: string; at?: string; proposed?: number; skipped?: string[]; error?: string; id?: string }): Promise<StrategyRun> {
    const at = r.at ?? this.clock().toISOString();
    const doc: StrategyRun = { id: r.id ?? newId("sr"), brandId, week: r.week ?? (await this.weekKey(at.slice(0, 10))), kind: r.kind, at, proposed: r.proposed ?? 0, skipped: r.skipped ?? [] };
    if (r.error) doc.error = r.error;
    await this.runsModel.create(doc as any);
    return doc;
  }

  private store(brandId: string, d: ProposalDraft, run: Proposal["run"]): Proposal {
    return { id: newId("sp"), brandId, date: d.date, format: d.format, pillar: d.pillar, title: d.title, angle: d.angle, objective: d.objective, why: d.why, sources: d.sources, status: "pending", run };
  }

  /** Proposes posts for the window's open slots (never more than the slots plus a small buffer) and records the run */
  async plan(brandId: string, win: { from: string; to: string }, actor: StrategyActor, kind: RunKind = "manual", tz = DEFAULT_TZ): Promise<{ proposals: Proposal[]; run: StrategyRun | null; alreadyRan?: boolean }> {
    if (!DATE.test(win.from) || !DATE.test(win.to) || win.from > win.to) throw new BadRequestException("Pick a valid date range");
    if (!(await this.ai.hasKey())) throw new BadRequestException(NO_KEY);
    const today = this.today(tz);
    await this.expire(brandId, today);
    const at = this.clock().toISOString();
    const week = await this.weekKey(today);
    // A weekly run claims its (brand, week) slot first, so two runs never both plan
    const runId = newId("sr");
    const claim = (fields: { proposed: number; skipped: string[]; error?: string }): StrategyRun => ({ id: runId, brandId, week, kind, at, ...fields });
    let run = claim({ proposed: 0, skipped: [] });
    if (kind === "weekly") {
      try { await this.runsModel.create(run as any); }
      catch (e: any) { if (e?.code === 11000) return { proposals: [], run: null, alreadyRan: true }; throw e; }
    }
    const finish = async (fields: { proposed: number; skipped: string[]; error?: string }) => {
      run = claim(fields);
      if (kind === "weekly") await this.runsModel.updateOne({ brandId, id: runId }, fields.error ? { $set: fields } : { $set: fields, $unset: { error: 1 } });
      else await this.runsModel.create(run as any);
      return run;
    };
    // Once proposals are stored they are the answer: a failure to record the run afterwards is recorded, not thrown
    let inserted: Proposal[] | null = null, skipped: string[] = [];
    try {
      const pack = await this.pack(brandId, win.from, win.to, today, tz);
      skipped = pack.skipped;
      if (!pack.slots.length) return { proposals: [], run: await finish({ proposed: 0, skipped: [...pack.skipped, "no open slots"] }) };
      const { system, user, maxTokens } = buildPlanPrompt(pack, 2);
      const { text } = await this.ai.strategy("plan", system, user, maxTokens, actor);
      const drafts = parsePlan(text, pack);
      const ref = { id: runId, kind, at };
      const proposals = drafts.map((d) => this.store(brandId, d, ref));
      if (proposals.length) { await this.proposals.insertMany(proposals as any[]); inserted = proposals; }
      return { proposals, run: await finish({ proposed: proposals.length, skipped: pack.skipped, error: proposals.length ? undefined : "The AI answer had no usable ideas" }) };
    } catch (e: any) {
      const error = String(e?.message ?? e).slice(0, 300);
      if (inserted) {
        await finish({ proposed: inserted.length, skipped, error }).catch(() => {});
        return { proposals: inserted, run };
      }
      await finish({ proposed: 0, skipped: [], error }).catch(() => {});
      throw e;
    }
  }

  /** One idea for one day, from a one-slot plan */
  private async oneFor(brandId: string, date: string, actor: StrategyActor, o: { topic?: string; exceptId?: string; avoid?: string } = {}): Promise<ProposalDraft> {
    if (!(await this.ai.hasKey())) throw new BadRequestException(NO_KEY);
    const tz = DEFAULT_TZ, today = this.today(tz);
    const pack = await this.pack(brandId, date, date, today, tz, { exceptId: o.exceptId, extraRejected: o.avoid ? [{ title: o.avoid, reason: "another angle wanted" }] : [] });
    pack.slots = [date];
    const { system, user, maxTokens } = buildPlanPrompt(pack, 0);
    const topic = (o.topic ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
    const { text } = await this.ai.strategy("plan", system, topic ? `${user}\n\nThe post must be about this topic: ${topic}` : user, maxTokens, actor);
    const d = parsePlan(text, pack)[0];
    if (!d) throw new BadGatewayException("The AI gave no usable idea, try again");
    return d;
  }

  async suggest(brandId: string, q: { date: string; topic?: string }, actor: StrategyActor): Promise<Proposal> {
    if (!DATE.test(q.date) || q.date < this.today()) throw new BadRequestException("Pick today or a future day");
    const d = await this.oneFor(brandId, q.date, actor, { topic: q.topic });
    const p = this.store(brandId, d, { id: "manual", kind: "manual", at: this.clock().toISOString() });
    await this.proposals.create(p as any);
    return p;
  }

  async regenerate(brandId: string, id: string, actor: StrategyActor): Promise<Proposal> {
    const cur = clean(await this.proposals.findOne({ brandId, id }).lean() as any) as Proposal | null;
    if (!cur) throw new NotFoundException("Proposal not found");
    if (cur.status !== "pending") throw new ConflictException({ message: "Already decided", decidedBy: cur.decidedBy });
    const d = await this.oneFor(brandId, cur.date, actor, { exceptId: id, avoid: cur.title });
    const set = { format: d.format, pillar: d.pillar, title: d.title, angle: d.angle, objective: d.objective, why: d.why, sources: d.sources };
    const next = await this.proposals.findOneAndUpdate({ brandId, id, status: "pending" }, { $set: set }, { new: true }).lean();
    if (!next) throw new ConflictException({ message: "Already decided" });
    return clean(next as any) as Proposal;
  }

  private cleanEdits(edits: Record<string, unknown> | undefined, today: string): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const k of EDITABLE) {
      const v = edits?.[k];
      if (typeof v !== "string") continue;
      const s = v.trim();
      if (k === "date") { if (!DATE.test(s)) continue; if (s < today) throw new BadRequestException("Pick today or a future day"); }
      if (k === "format" && s !== "single" && s !== "carousel") continue;
      if (k === "title" && !s) continue;
      out[k] = s.slice(0, k === "angle" ? 300 : 100);
    }
    return out;
  }

  private async decide(brandId: string, id: string, set: Record<string, unknown>, unset: Record<string, 1> | undefined, from: string[]) {
    const upd: any = { $set: set };
    if (unset) upd.$unset = unset;
    const hit = await this.proposals.findOneAndUpdate({ brandId, id, status: { $in: from } }, upd, { new: true }).lean();
    return hit ? (clean(hit as any) as Proposal) : null;
  }

  private async current(brandId: string, id: string): Promise<Proposal> {
    const cur = clean(await this.proposals.findOne({ brandId, id }).lean() as any) as Proposal | null;
    if (!cur) throw new NotFoundException("Proposal not found");
    return cur;
  }

  /**
   * Pending to approved, server first: the client saves the content only after this answers. `nonce` is new per click,
   * so the same nonce again is a retry of that click (same answer) while any other approve of a decided proposal
   * (another tab, even with the same content id) is a 409.
   */
  async approve(brandId: string, id: string, body: { contentId: string; nonce: string; edits?: Record<string, unknown> }, actor: StrategyActor): Promise<Proposal> {
    const contentId = String(body?.contentId ?? "").trim();
    if (!contentId) throw new BadRequestException("contentId is required");
    if (!validNonce(body?.nonce)) throw new BadRequestException("nonce must be a string of 6 to 64 characters");
    const nonce = body.nonce;
    const set = { ...this.cleanEdits(body.edits, this.today()), status: "approved", contentId, approveNonce: nonce, decidedBy: actor.name || actor.id, decidedAt: this.clock().toISOString() };
    const hit = await this.decide(brandId, id, set, undefined, ["pending"]);
    if (hit) return hit;
    const raw = (await this.proposals.findOne({ brandId, id }).lean()) as any;
    if (!raw) throw new NotFoundException("Proposal not found");
    if (raw.status === "approved" && raw.approveNonce === nonce) return clean(raw) as Proposal;
    throw new ConflictException({ message: "Already decided", decidedBy: raw.decidedBy });
  }

  async reject(brandId: string, id: string, body: { reason?: string }, actor: StrategyActor): Promise<Proposal> {
    const reason = String(body?.reason ?? "").trim().slice(0, 200);
    const set: Record<string, unknown> = { status: "rejected", decidedBy: actor.name || actor.id, decidedAt: this.clock().toISOString() };
    if (reason) set.reason = reason;
    const hit = await this.decide(brandId, id, set, undefined, ["pending"]);
    if (hit) return hit;
    const cur = await this.current(brandId, id);
    throw new ConflictException({ message: "Already decided", decidedBy: cur.decidedBy });
  }

  /** Undo of approve or reject */
  async reopen(brandId: string, id: string, _actor: StrategyActor): Promise<Proposal> {
    const hit = await this.decide(brandId, id, { status: "pending" }, { contentId: 1, approveNonce: 1, decidedBy: 1, decidedAt: 1, reason: 1 }, ["approved", "rejected"]);
    if (hit) return hit;
    const cur = await this.current(brandId, id);
    if (cur.status === "pending") return cur;
    throw new ConflictException({ message: "Already expired", decidedBy: cur.decidedBy });
  }

  /** Trending topics for the brand: AI-ranked and cached 6 hours, or the raw headlines and events (unranked) without an AI key */
  /**
   * Trending topics. The feeds take seconds and the AI ranking more, so a cached list is always answered at once:
   * fresh, or expired (then one refresh runs in the background and the next visit gets it). Only a brand with
   * nothing cached, or an explicit refresh, waits for the computation; simultaneous requests share one.
   */
  async trends(brandId: string, refresh: boolean, actor: StrategyActor = SYSTEM_ACTOR): Promise<{ trends: Trend[]; at: string; ranked: boolean }> {
    const hit = this.cache.get(brandId);
    if (!refresh && hit) {
      const fresh = this.clock().getTime() - hit.at < (hit.ranked ? TRENDS_TTL : RAW_TTL);
      if (!fresh) this.computeTrends(brandId, actor).catch(() => { /* keep serving the last list */ });
      return { trends: hit.trends, at: new Date(hit.at).toISOString(), ranked: hit.ranked };
    }
    return this.computeTrends(brandId, actor);
  }
  private computeTrends(brandId: string, actor: StrategyActor) {
    const running = this.inflight.get(brandId); if (running) return running;
    const job = (async () => {
      const now = this.clock().getTime(), at = new Date(now).toISOString();
      const tz = DEFAULT_TZ, today = this.today(tz);
      const pack = await this.pack(brandId, today, shift(today, 14), today, tz);
      const raw = () => ({ trends: rawTrends(pack), at, ranked: false });
      if (!(await this.ai.hasKey())) { const r = raw(); this.cache.set(brandId, { at: now, trends: r.trends, ranked: false }); return r; }
      const { system, user, maxTokens } = buildTrendsPrompt(pack);
      let trends: Trend[];
      try { trends = parseTrends((await this.ai.strategy("trends", system, user, maxTokens, actor)).text, pack); } catch { return raw(); } // not cached: the next visit tries the AI again
      if (!trends.length) return raw();
      this.cache.set(brandId, { at: now, trends, ranked: true });
      return { trends, at, ranked: true };
    })().finally(() => this.inflight.delete(brandId));
    this.inflight.set(brandId, job);
    return job;
  }

  async runs(brandId: string, limit = 5): Promise<StrategyRun[]> {
    const rows = await this.runsModel.find({ brandId }).sort({ at: -1 }).limit(Math.max(1, Math.min(50, limit))).lean();
    return rows.map((r) => clean(r as any) as StrategyRun);
  }

  /** Per brand: proposals waiting and the last run, for the bell and the sidebar count. Link users see nothing. */
  async pending(actorRole: string): Promise<{ brandId: string; name: string; pending: number; lastRun?: StrategyRun }[]> {
    if (actorRole === "link") return [];
    const brands = await this.brands.find().select("_id name").sort({ order: 1 }).lean();
    const today = this.today();
    return Promise.all((brands as any[]).map(async (b) => {
      const id = String(b._id);
      await this.expire(id, today);
      const [rows, last] = await Promise.all([this.proposals.find({ brandId: id, status: "pending" }).select("id").lean(), this.runs(id, 1)]);
      return { brandId: id, name: b.name, pending: rows.length, lastRun: last[0] };
    }));
  }
}
