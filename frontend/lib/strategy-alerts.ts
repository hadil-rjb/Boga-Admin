/** Bell alerts for the AI content strategy, built in the browser from GET /social/strategy/pending */
export type PendingBrand = { brandId: string; name: string; pending: number; lastRun?: { week: string; kind?: "weekly" | "manual"; error?: string } };
export type StrategyAlert = { id: string; k: "strategy"; t: string; d: string; href: string };

const HREF = "/social-media#/content/strategy";

export function strategyAlerts(pending: PendingBrand[], prefs: { strategy?: boolean; role?: string }): StrategyAlert[] {
  if (prefs.strategy === false || prefs.role === "viewer" || prefs.role === "link") return [];
  const out: StrategyAlert[] = [];
  for (const b of pending) {
    if (b.pending > 0) out.push({ id: `strategy:${b.brandId}:pending`, k: "strategy", t: `${b.pending} post ${b.pending === 1 ? "idea" : "ideas"} waiting for ${b.name}`, d: "Content strategy", href: HREF });
    const err = b.lastRun?.error;
    if (err && !/no open slots/i.test(err)) out.push({ id: `strategy:${b.brandId}:error:${b.lastRun!.week}`, k: "strategy", t: `${b.lastRun!.kind === "weekly" ? "Weekly strategy" : "Strategy"} run failed for ${b.name}: ${err}`, d: "Content strategy", href: HREF });
  }
  return out;
}
