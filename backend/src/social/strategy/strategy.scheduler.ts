import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { SocialBrand, SocialBrandDocument } from "../schemas/brand.schema";
import { SocialStrategyRun, SocialStrategyRunDocument } from "../schemas/strategy-run.schema";
import { SocialWorkspace, SocialWorkspaceDocument, WORKSPACE_ID } from "../schemas/workspace.schema";
import { AiService } from "../../ai/ai.service";
import { dueWeek, validTz } from "./schedule";
import { loadShared } from "./signals";
import { StrategyService, SYSTEM_ACTOR } from "./strategy.service";

const TICK_MS = 3600_000;
const DEFAULT_TZ = "Africa/Tunis";

export type BrandRunSummary = { brandId: string; week?: string; status: "skipped" | "ran" | "already-ran" | "no-key" | "failed"; proposed?: number; error?: string };

/** Hourly: brands with the weekly run on get next week's proposals once it is Monday 07:00 (workspace time), or later that week after downtime */
@Injectable()
export class StrategyScheduler implements OnModuleInit, OnModuleDestroy {
  private log = new Logger("StrategyScheduler");
  private timer?: NodeJS.Timeout;
  private busy = false;

  constructor(
    private strategy: StrategyService,
    private ai: AiService,
    @InjectModel(SocialBrand.name) private brands: Model<SocialBrandDocument>,
    @InjectModel(SocialStrategyRun.name) private runs: Model<SocialStrategyRunDocument>,
    @InjectModel(SocialWorkspace.name) private workspace: Model<SocialWorkspaceDocument>,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV === "test") return;
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    setTimeout(() => void this.tick(), 60_000);
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  private async tz(): Promise<string> {
    const w = await this.workspace.findOne({ _id: WORKSPACE_ID }).lean();
    const tz = (w as any)?.set?.tz;
    return validTz(tz) ? tz : DEFAULT_TZ;
  }

  async tick(): Promise<BrandRunSummary[]> {
    if (this.busy) return [];
    this.busy = true;
    const out: BrandRunSummary[] = [];
    try {
      const { model } = await loadShared();
      const tz = await this.tz();
      const now = this.strategy.clock();
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
      const brands = await this.brands.find().lean();
      for (const b of brands as any[]) {
        const brandId = String(b._id);
        try {
          if (!model.normalizeStrategy(b.strategy, b).auto) continue;
          const last = await this.runs.findOne({ brandId, kind: "weekly" }).sort({ at: -1 }).lean();
          const week = dueWeek(now, tz, (last as any)?.week);
          if (!week) { out.push({ brandId, status: "skipped" }); continue; }
          out.push(await this.runBrand(brandId, week, today, tz, model.followingWeek(today)));
        } catch (e: any) {
          this.log.warn(`Weekly strategy run for ${b._id}: ${e?.message || e}`);
          out.push({ brandId, status: "failed", error: String(e?.message ?? e) });
        }
      }
    } catch (e: any) { this.log.warn(`Weekly strategy run: ${e?.message || e}`); }
    finally { this.busy = false; }
    return out;
  }

  private async runBrand(brandId: string, week: string, today: string, tz: string, win: { from: string; to: string }): Promise<BrandRunSummary> {
    const actor = { ...SYSTEM_ACTOR, id: "system:" + brandId };
    if (!(await this.ai.hasKey())) {
      this.log.warn(`Weekly strategy run for ${brandId} skipped: No AI key`);
      try { await this.strategy.recordRun(brandId, { kind: "weekly", week, error: "No AI key" }); }
      catch (e: any) { if (e?.code !== 11000) throw e; return { brandId, week, status: "already-ran" }; }
      return { brandId, week, status: "no-key" };
    }
    await this.strategy.expire(brandId, today);
    await this.strategy.trends(brandId, true, actor).catch(() => {});
    try {
      const r = await this.strategy.plan(brandId, win, actor, "weekly", tz);
      if (r.alreadyRan) return { brandId, week, status: "already-ran" };
      return { brandId, week, status: "ran", proposed: r.proposals.length };
    } catch (e: any) {
      // plan() keeps a failed weekly run's claim: no retry this week
      this.log.warn(`Weekly strategy run for ${brandId}: ${e?.message || e}`);
      return { brandId, week, status: "failed", error: String(e?.message ?? e) };
    }
  }
}
