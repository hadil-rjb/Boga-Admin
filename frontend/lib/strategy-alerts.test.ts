import { describe, expect, it } from "vitest";
import { strategyAlerts, type PendingBrand } from "./strategy-alerts";

const run = (error?: string) => ({ week: "2026-W50", error });
const P = (o: Partial<PendingBrand> = {}): PendingBrand => ({ brandId: "b1", name: "Boğa", pending: 6, ...o });

describe("strategyAlerts", () => {
  it("raises one alert per brand with pending ideas", () => {
    const a = strategyAlerts([P(), P({ brandId: "b2", name: "Acme", pending: 1 })], {});
    expect(a).toEqual([
      { id: "strategy:b1:pending", k: "strategy", t: "6 post ideas waiting for Boğa", d: "Content strategy", href: "/social-media#/content/strategy" },
      { id: "strategy:b2:pending", k: "strategy", t: "1 post idea waiting for Acme", d: "Content strategy", href: "/social-media#/content/strategy" },
    ]);
  });
  it("skips brands with nothing pending", () => expect(strategyAlerts([P({ pending: 0 })], {})).toEqual([]));
  it("is silent when the preference is off or the role is viewer/link", () => {
    expect(strategyAlerts([P()], { strategy: false })).toEqual([]);
    expect(strategyAlerts([P()], { role: "viewer" })).toEqual([]);
    expect(strategyAlerts([P()], { role: "link" })).toEqual([]);
    expect(strategyAlerts([P()], { strategy: true, role: "editor" })).toHaveLength(1);
  });
  it("raises an error alert for a failed last run, keyed by week", () => {
    const a = strategyAlerts([P({ pending: 0, lastRun: run("No AI key configured") })], {});
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ id: "strategy:b1:error:2026-W50", k: "strategy", t: "Weekly strategy run failed for Boğa: No AI key configured" });
  });
  it("ignores the 'no open slots' error in any case, and runs without error", () => {
    expect(strategyAlerts([P({ pending: 0, lastRun: run("No open slots this week") })], {})).toEqual([]);
    expect(strategyAlerts([P({ pending: 0, lastRun: run("no OPEN slots") })], {})).toEqual([]);
    expect(strategyAlerts([P({ pending: 0, lastRun: run() })], {})).toEqual([]);
  });
});
