import { BadRequestException, Body, Controller, Get, HttpCode, Param, Post, Query, Req } from "@nestjs/common";
import { Roles } from "../../common/roles.decorator";
import { validTz } from "../../framer/time";
import { StrategyActor, StrategyService } from "./strategy.service";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_WINDOW_DAYS = 62;
const DAY = 86400000;
/** The per-click approve nonce, as the service checks it (kept here too so the controller loads without the schemas) */
const validNonce = (v: unknown): v is string => typeof v === "string" && v.length >= 6 && v.length <= 64;
const actor = (r: any): StrategyActor => ({ id: r.user.sub as string, role: r.user.role as string, name: r.user.name as string });

function date(v: unknown, field: string): string {
  if (typeof v !== "string" || !DATE.test(v) || Number.isNaN(Date.parse(v + "T00:00:00Z"))) throw new BadRequestException(`${field} must be YYYY-MM-DD`);
  return v;
}
function text(v: unknown, field: string, max: number): string | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  if (typeof v !== "string" || v.length > max) throw new BadRequestException(`${field} must be a string of at most ${max} characters`);
  return v;
}

/** AI content strategy: monthly proposals per brand, approved or rejected by the team */
@Controller("social/strategy")
export class StrategyController {
  constructor(private svc: StrategyService) {}

  /** Declared before the :brandId routes so "pending" is never taken for a brand id */
  @Get("pending")
  pending(@Req() r: any) {
    return this.svc.pending(r.user.role);
  }

  @Get(":brandId/proposals")
  proposals(@Param("brandId") brandId: string, @Query("from") from?: string, @Query("to") to?: string, @Query("status") status?: string) {
    return this.svc.list(brandId, { from: from ? date(from, "from") : undefined, to: to ? date(to, "to") : undefined, status });
  }

  @Roles("admin", "editor") @Post(":brandId/plan") @HttpCode(200)
  plan(@Req() r: any, @Param("brandId") brandId: string, @Body() b: { from?: string; to?: string; tz?: string }) {
    const from = date(b?.from, "from"), to = date(b?.to, "to");
    const days = (Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / DAY;
    if (days < 0) throw new BadRequestException("to must not be before from");
    if (days > MAX_WINDOW_DAYS) throw new BadRequestException(`The window can be at most ${MAX_WINDOW_DAYS} days`);
    return this.svc.plan(brandId, { from, to }, actor(r), "manual", b?.tz && validTz(b.tz) ? b.tz : undefined);
  }

  @Roles("admin", "editor") @Post(":brandId/proposals/:id/approve") @HttpCode(200)
  approve(@Req() r: any, @Param("brandId") brandId: string, @Param("id") id: string, @Body() b: { contentId?: string; nonce?: string; edits?: Record<string, unknown> }) {
    const contentId = text(b?.contentId, "contentId", 100);
    if (!contentId) throw new BadRequestException("contentId is required");
    if (!validNonce(b.nonce)) throw new BadRequestException("nonce must be a string of 6 to 64 characters");
    if (b.edits !== undefined && (typeof b.edits !== "object" || b.edits === null || Array.isArray(b.edits))) throw new BadRequestException("edits must be an object");
    return this.svc.approve(brandId, id, { contentId, nonce: b.nonce, edits: b.edits }, actor(r));
  }

  @Roles("admin", "editor") @Post(":brandId/proposals/:id/reject") @HttpCode(200)
  reject(@Req() r: any, @Param("brandId") brandId: string, @Param("id") id: string, @Body() b: { reason?: string }) {
    return this.svc.reject(brandId, id, { reason: text(b?.reason, "reason", 300) }, actor(r));
  }

  @Roles("admin", "editor") @Post(":brandId/proposals/:id/reopen") @HttpCode(200)
  reopen(@Req() r: any, @Param("brandId") brandId: string, @Param("id") id: string) {
    return this.svc.reopen(brandId, id, actor(r));
  }

  @Roles("admin", "editor") @Post(":brandId/proposals/:id/regenerate") @HttpCode(200)
  regenerate(@Req() r: any, @Param("brandId") brandId: string, @Param("id") id: string) {
    return this.svc.regenerate(brandId, id, actor(r));
  }

  @Roles("admin", "editor") @Post(":brandId/suggest") @HttpCode(200)
  suggest(@Req() r: any, @Param("brandId") brandId: string, @Body() b: { date?: string; topic?: string }) {
    return this.svc.suggest(brandId, { date: date(b?.date, "date"), topic: text(b?.topic, "topic", 200) }, actor(r));
  }

  /** ?refresh=1 skips the 6 h cache; only admin and editor can force it, viewers read the cache */
  @Get(":brandId/trends")
  trends(@Req() r: any, @Param("brandId") brandId: string, @Query("refresh") refresh?: string) {
    const canRefresh = r.user.role === "admin" || r.user.role === "editor";
    return this.svc.trends(brandId, canRefresh && (refresh === "1" || refresh === "true"), actor(r));
  }

  @Get(":brandId/runs")
  runs(@Param("brandId") brandId: string, @Query("limit") limit?: string) {
    return this.svc.runs(brandId, Math.max(1, Math.min(20, Math.round(Number(limit)) || 5)));
  }
}
