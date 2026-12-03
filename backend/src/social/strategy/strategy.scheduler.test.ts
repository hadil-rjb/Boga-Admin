import { Logger } from "@nestjs/common";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../schemas/brand.schema", () => ({ SocialBrand: class {} }));
vi.mock("../schemas/strategy-run.schema", () => ({ SocialStrategyRun: class {} }));
vi.mock("../schemas/workspace.schema", () => ({ SocialWorkspace: class {}, WORKSPACE_ID: "ws" }));
vi.mock("../../ai/ai.service", () => ({ AiService: class {} }));
vi.mock("./strategy.service", () => ({ StrategyService: class {}, SYSTEM_ACTOR: { id: "system", role: "admin", name: "Weekly run" } }));

import { StrategyScheduler } from "./strategy.scheduler";

const MONDAY = new Date("2026-12-07T06:30:00Z"); // Monday 07:30 in Africa/Tunis (UTC+1), ISO week 2026-W50
const auto = { _id: "b1", strategy: { auto: true } };

function setup(opts: { brands?: any[]; lastWeek?: Record<string, string>; key?: boolean; plan?: any; recordRun?: any } = {}) {
  const lastWeek = opts.lastWeek ?? {};
  const brands = { find: () => ({ lean: async () => opts.brands ?? [auto] }) };
  const runs = { findOne: (q: any) => ({ sort: () => ({ lean: async () => (lastWeek[q.brandId] ? { week: lastWeek[q.brandId] } : null) }) }) };
  const workspace = { findOne: () => ({ lean: async () => ({ set: { tz: "Africa/Tunis" } }) }) };
  const strategy: any = {
    clock: () => MONDAY,
    expire: vi.fn(async () => {}),
    trends: vi.fn(async () => ({})),
    plan: opts.plan ?? vi.fn(async () => ({ proposals: [{}, {}, {}], run: null })),
    recordRun: opts.recordRun ?? vi.fn(async () => ({})),
  };
  const ai: any = { hasKey: vi.fn(async () => opts.key !== false) };
  const sched = new StrategyScheduler(strategy, ai, brands as any, runs as any, workspace as any);
  return { sched, strategy, ai };
}

describe("StrategyScheduler.tick", () => {
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => { warn = vi.spyOn(Logger.prototype, "warn").mockImplementation(() => {}); });
  afterEach(() => warn.mockRestore());

  it("runs expire, trends(refresh) and plan for next week once when due", async () => {
    const { sched, strategy } = setup();
    const out = await sched.tick();
    expect(out).toEqual([{ brandId: "b1", week: "2026-W50", status: "ran", proposed: 3 }]);
    expect(strategy.expire).toHaveBeenCalledWith("b1", "2026-12-07");
    expect(strategy.trends).toHaveBeenCalledWith("b1", true, expect.objectContaining({ id: "system:b1" }));
    expect(strategy.plan).toHaveBeenCalledTimes(1);
    expect(strategy.plan).toHaveBeenCalledWith("b1", { from: "2026-12-14", to: "2026-12-20" }, expect.objectContaining({ id: "system:b1" }), "weekly", "Africa/Tunis");
  });

  it("does nothing on a second tick of the same ISO week", async () => {
    const { sched, strategy } = setup({ lastWeek: { b1: "2026-W50" } });
    expect(await sched.tick()).toEqual([{ brandId: "b1", status: "skipped" }]);
    expect(strategy.plan).not.toHaveBeenCalled();
    expect(strategy.expire).not.toHaveBeenCalled();
  });

  it("skips a brand without strategy or with auto off", async () => {
    const { sched, strategy } = setup({ brands: [{ _id: "x" }, { _id: "y", strategy: { auto: false } }] });
    expect(await sched.tick()).toEqual([]);
    expect(strategy.plan).not.toHaveBeenCalled();
  });

  it("records a 'No AI key' weekly run without planning", async () => {
    const { sched, strategy } = setup({ key: false });
    expect(await sched.tick()).toEqual([{ brandId: "b1", week: "2026-W50", status: "no-key" }]);
    expect(strategy.recordRun).toHaveBeenCalledWith("b1", { kind: "weekly", week: "2026-W50", error: "No AI key" });
    expect(strategy.plan).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain("No AI key");
  });

  it("ignores a duplicate-key error on the no-key record", async () => {
    const recordRun = vi.fn(async () => { throw Object.assign(new Error("dup"), { code: 11000 }); });
    const { sched } = setup({ key: false, recordRun });
    expect(await sched.tick()).toEqual([{ brandId: "b1", week: "2026-W50", status: "already-ran" }]);
  });

  it("one brand throwing does not stop the next", async () => {
    const plan = vi.fn()
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce({ proposals: [{}], run: null });
    const { sched } = setup({ brands: [auto, { _id: "b2", strategy: { auto: true } }], plan });
    const out = await sched.tick();
    expect(out).toEqual([
      { brandId: "b1", week: "2026-W50", status: "failed", error: "boom" },
      { brandId: "b2", week: "2026-W50", status: "ran", proposed: 1 },
    ]);
  });

  it("a concurrent tick returns early", async () => {
    const { sched, strategy } = setup();
    const [a, b] = await Promise.all([sched.tick(), sched.tick()]);
    expect([a.length, b.length].sort()).toEqual([0, 1]);
    expect(strategy.plan).toHaveBeenCalledTimes(1);
  });
});
