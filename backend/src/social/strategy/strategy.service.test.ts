import { describe, expect, it, vi } from "vitest";
import { BadRequestException, ConflictException } from "@nestjs/common";

vi.mock("../schemas/brand.schema", () => ({ SocialBrand: class {} }));
vi.mock("../schemas/content.schema", () => ({ SocialContent: class {} }));
vi.mock("../schemas/proposal.schema", () => ({ SocialProposal: class {} }));
vi.mock("../schemas/strategy-run.schema", () => ({ SocialStrategyRun: class {} }));
vi.mock("../../ai/ai.service", () => ({ AiService: class {} }));

import { StrategyService } from "./strategy.service";

const cmp = (a: any, op: string, b: any) => (op === "$lt" ? a < b : op === "$lte" ? a <= b : op === "$gt" ? a > b : op === "$gte" ? a >= b : op === "$ne" ? a !== b : op === "$in" ? b.includes(a) : false);
const matches = (doc: any, f: Record<string, any>): boolean =>
  Object.entries(f).every(([k, v]) => (v && typeof v === "object" && !Array.isArray(v) ? Object.entries(v).every(([op, x]) => cmp(doc[k], op, x)) : doc[k] === v));

/** In-memory collection with the few Mongoose calls the service uses */
function collection(docs: any[] = [], unique?: (a: any, b: any) => boolean) {
  const q = (rows: any[]) => {
    const o: any = {
      select: () => o,
      sort: (s: Record<string, 1 | -1>) => { const [k, d] = Object.entries(s)[0]; rows = [...rows].sort((a, b) => (a[k] < b[k] ? -d : a[k] > b[k] ? d : 0)); return o; },
      limit: (n: number) => { rows = rows.slice(0, n); return o; },
      lean: async () => structuredClone(rows),
    };
    return o;
  };
  const one = (rows: any[]) => ({ select: () => one(rows), sort: () => one(rows), lean: async () => (rows[0] ? structuredClone(rows[0]) : null) });
  const apply = (d: any, u: any) => { Object.assign(d, u.$set ?? {}); for (const k of Object.keys(u.$unset ?? {})) delete d[k]; };
  return {
    docs,
    find: (f: any = {}) => q(docs.filter((d) => matches(d, f))),
    findOne: (f: any = {}) => one(docs.filter((d) => matches(d, f))),
    create: async (d: any) => { if (unique && docs.some((x) => unique(x, d))) throw Object.assign(new Error("E11000 duplicate key"), { code: 11000 }); docs.push(structuredClone(d)); return d; },
    updateOne: async (f: any, u: any) => { const d = docs.find((x) => matches(x, f)); if (d) apply(d, u); return {}; },
    insertMany: async (list: any[]) => { docs.push(...structuredClone(list)); return list; },
    findOneAndUpdate: (f: any, u: any) => { const d = docs.find((x) => matches(x, f)); if (d) apply(d, u); return one(d ? [d] : []); },
    updateMany: async (f: any, u: any) => { docs.filter((d) => matches(d, f)).forEach((d) => apply(d, u)); return {}; },
  };
}

const brand = { _id: "b1", order: 0, name: "Boğa", lang: "English", strategy: { pillars: [{ id: "p1", name: "Education", share: 50 }, { id: "p2", name: "Market", share: 30 }, { id: "p3", name: "Product", share: 20 }], rhythm: { perWeek: 3, days: [1, 3, 5] } } };
const actor = { id: "u1", role: "editor", name: "Sam" };
const NOW = new Date("2026-12-03T10:00:00Z");

const plan = (items: number) => JSON.stringify(Array.from({ length: items }, (_, i) => ({ date: ["2026-12-07", "2026-12-09", "2026-12-11"][i % 3], format: "single", pillar: "Education", title: `Idea ${i}`, angle: "a", objective: "o", why: "pillar behind", sources: [{ kind: "pillar", label: "Education" }] })));

function setup(o: { key?: boolean; text?: string; proposals?: any[] } = {}) {
  const brands = collection([brand]), contents = collection([]), proposals = collection(o.proposals ?? []), runs = collection([], (a, b) => b.kind === "weekly" && a.kind === "weekly" && a.brandId === b.brandId && a.week === b.week);
  const ai = { hasKey: vi.fn(async () => o.key ?? true), strategy: vi.fn(async () => ({ text: o.text ?? plan(3), model: "m" })) };
  const svc = new StrategyService(brands as any, contents as any, proposals as any, runs as any, ai as any);
  svc.clock = () => NOW;
  svc.signals = vi.fn(async (input: any) => ({
    brand: { name: "Boğa", industry: "", about: "", audience: "", voice: "", dos: "", donts: "", lang: "English" },
    strategy: brand.strategy, headlines: [{ title: "Fed holds", source: "CNBC", url: "https://x/1", date: "2026-12-02" }], events: [], occasions: [], recent: [], rejected: [],
    slots: ["2026-12-07", "2026-12-09", "2026-12-11"], deficits: [{ name: "Education" }], skipped: [], _input: input,
  })) as any;
  return { svc, ai, proposals, runs };
}

const pend = (over: any = {}) => ({ brandId: "b1", id: "sp1", date: "2026-12-10", format: "single", pillar: "Education", title: "T", angle: "", objective: "", why: "", sources: [], status: "pending", run: { id: "r", kind: "manual", at: "x" }, ...over });

describe("approve / reject / reopen", () => {
  const ap = (over: any = {}) => ({ contentId: "p_sp1", nonce: "n1abcdef", ...over });

  it("approving twice with the same nonce yields one approved doc and the same answer (a retry)", async () => {
    const { svc, proposals } = setup({ proposals: [pend()] });
    const a = await svc.approve("b1", "sp1", ap(), actor);
    const b = await svc.approve("b1", "sp1", ap(), actor);
    expect(a.status).toBe("approved");
    expect(a.contentId).toBe("p_sp1");
    expect(a.decidedBy).toBe("Sam");
    expect(b).toEqual(a);
    expect(proposals.docs.filter((d) => d.status === "approved")).toHaveLength(1);
    expect(proposals.docs[0].approveNonce).toBe("n1abcdef");
  });

  it("never sends the nonce back, so another tab can't replay it", async () => {
    const { svc } = setup({ proposals: [pend()] });
    const a = await svc.approve("b1", "sp1", ap(), actor);
    expect(a).not.toHaveProperty("approveNonce");
    expect((await svc.list("b1", {}))[0]).not.toHaveProperty("approveNonce");
  });

  it("a second approve with another nonce (another tab, same content id) conflicts and carries decidedBy", async () => {
    const { svc, proposals } = setup({ proposals: [pend()] });
    await svc.approve("b1", "sp1", ap(), actor);
    await expect(svc.approve("b1", "sp1", ap({ nonce: "n2zzzzzz" }), { id: "u2", role: "editor", name: "Lea" })).rejects.toMatchObject({ response: { message: "Already decided", decidedBy: "Sam" } });
    await expect(svc.approve("b1", "sp1", ap({ nonce: "n2zzzzzz" }), actor)).rejects.toBeInstanceOf(ConflictException);
    expect(proposals.docs[0]).toMatchObject({ status: "approved", approveNonce: "n1abcdef", decidedBy: "Sam" });
  });

  it("refuses an approve without a valid nonce", async () => {
    const { svc } = setup({ proposals: [pend()] });
    await expect(svc.approve("b1", "sp1", ap({ nonce: undefined }), actor)).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.approve("b1", "sp1", ap({ nonce: "short" }), actor)).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.approve("b1", "sp1", ap({ nonce: "x".repeat(65) }), actor)).rejects.toBeInstanceOf(BadRequestException);
  });

  it("applies only the allowed edits when approving", async () => {
    const { svc } = setup({ proposals: [pend()] });
    const a = await svc.approve("b1", "sp1", ap({ edits: { title: "New", format: "carousel", status: "rejected", brandId: "zz", approveNonce: "zzzzzzzz" } as any }), actor);
    expect(a.title).toBe("New");
    expect(a.format).toBe("carousel");
    expect(a.status).toBe("approved");
    expect(a.brandId).toBe("b1");
  });

  it("rejects an edited date before today", async () => {
    const { svc } = setup({ proposals: [pend()] });
    await expect(svc.approve("b1", "sp1", ap({ edits: { date: "2026-12-02" } }), actor)).rejects.toBeInstanceOf(BadRequestException);
    const ok = await svc.approve("b1", "sp1", ap({ edits: { date: "2026-12-03" } }), actor);
    expect(ok.date).toBe("2026-12-03");
  });

  it("approve after reject conflicts and carries decidedBy", async () => {
    const { svc } = setup({ proposals: [pend()] });
    await svc.reject("b1", "sp1", { reason: "Off-brand" }, { id: "u2", role: "admin", name: "Lea" });
    await expect(svc.approve("b1", "sp1", ap(), actor)).rejects.toMatchObject({ response: { message: "Already decided", decidedBy: "Lea" } });
    await expect(svc.approve("b1", "sp1", ap(), actor)).rejects.toBeInstanceOf(ConflictException);
  });

  it("approving an expired proposal conflicts", async () => {
    const { svc } = setup({ proposals: [pend({ status: "expired" })] });
    await expect(svc.approve("b1", "sp1", ap(), actor)).rejects.toBeInstanceOf(ConflictException);
  });

  it("reopen puts it back to pending and clears contentId, the nonce and the decision", async () => {
    const { svc, proposals } = setup({ proposals: [pend()] });
    await svc.approve("b1", "sp1", ap(), actor);
    const r = await svc.reopen("b1", "sp1", actor);
    expect(r.status).toBe("pending");
    expect(r.contentId).toBeUndefined();
    expect(r.decidedBy).toBeUndefined();
    expect(proposals.docs[0].approveNonce).toBeUndefined();
    // the old nonce no longer counts as a retry once someone else approved after the reopen
    await svc.approve("b1", "sp1", ap({ nonce: "n3yyyyyy" }), actor);
    await expect(svc.approve("b1", "sp1", ap(), actor)).rejects.toBeInstanceOf(ConflictException);
  });
});

describe("list", () => {
  it("turns a pending proposal dated yesterday into expired", async () => {
    const { svc } = setup({ proposals: [pend({ date: "2026-12-02" }), pend({ id: "sp2", date: "2026-12-10" })] });
    const list = await svc.list("b1", {});
    expect(list.find((p) => p.id === "sp1")!.status).toBe("expired");
    expect(list.find((p) => p.id === "sp2")!.status).toBe("pending");
  });
});

describe("list status filter", () => {
  it("ignores a status that is not one of the four", async () => {
    const { svc } = setup({ proposals: [pend()] });
    expect(await svc.list("b1", { status: { $ne: "pending" } as any })).toHaveLength(1);
    expect(await svc.list("b1", { status: "approved" })).toHaveLength(0);
  });
});

describe("plan", () => {
  it("stores at most slots+2 proposals and writes one manual run", async () => {
    const { svc, runs, proposals } = setup({ text: plan(6) });
    const r = await svc.plan("b1", { from: "2026-12-07", to: "2026-12-13" }, actor);
    expect(r.proposals.length).toBeLessThanOrEqual(5);
    expect(proposals.docs).toHaveLength(r.proposals.length);
    expect(runs.docs).toHaveLength(1);
    expect(runs.docs[0]).toMatchObject({ brandId: "b1", kind: "manual", week: "2026-W49", proposed: r.proposals.length });
    expect(r.proposals[0]).toMatchObject({ status: "pending", run: { kind: "manual" } });
    expect(r.proposals[0].id).toMatch(/^sp[a-z0-9]+$/);
  });

  it("passes the brand's pending proposals and recent rejections to the signals", async () => {
    const { svc } = setup({ proposals: [pend(), pend({ id: "sp9", status: "rejected", title: "Old", reason: "Too generic", decidedAt: "2026-11-20T00:00:00.000Z" })] });
    await svc.plan("b1", { from: "2026-12-07", to: "2026-12-13" }, actor);
    const input = (svc.signals as any).mock.calls[0][0];
    expect(input.proposals.map((p: any) => p.id)).toEqual(["sp1"]);
    expect(input.rejected).toEqual([{ title: "Old", reason: "Too generic", decidedAt: "2026-11-20T00:00:00.000Z" }]);
  });

  it("a second weekly plan in the same ISO week makes no AI call and inserts nothing", async () => {
    const { svc, ai, proposals, runs } = setup();
    const win = { from: "2026-12-07", to: "2026-12-13" };
    const a = await svc.plan("b1", win, actor, "weekly");
    const n = proposals.docs.length;
    const b = await svc.plan("b1", win, actor, "weekly");
    expect(a.proposals.length).toBeGreaterThan(0);
    expect(a.run).toMatchObject({ kind: "weekly", proposed: n });
    expect(b).toEqual({ proposals: [], run: null, alreadyRan: true });
    expect(ai.strategy).toHaveBeenCalledTimes(1);
    expect(proposals.docs).toHaveLength(n);
    expect(runs.docs).toHaveLength(1);
    expect(runs.docs[0].proposed).toBe(n);
  });

  it("a failing weekly AI call updates the claimed run with the error and rethrows", async () => {
    const { svc, ai, runs } = setup();
    ai.strategy.mockRejectedValueOnce(new Error("boom"));
    await expect(svc.plan("b1", { from: "2026-12-07", to: "2026-12-13" }, actor, "weekly")).rejects.toThrow("boom");
    expect(runs.docs).toHaveLength(1);
    expect(runs.docs[0].error).toBe("boom");
  });

  it("keeps the inserted proposals when recording a manual run fails afterwards, and doesn't throw", async () => {
    const { svc, proposals, runs } = setup();
    const create = runs.create;
    let calls = 0;
    runs.create = async (d: any) => { calls++; if (calls === 1) throw new Error("db blip"); return create(d); };
    const r = await svc.plan("b1", { from: "2026-12-07", to: "2026-12-13" }, actor);
    expect(r.proposals).toHaveLength(3);
    expect(proposals.docs).toHaveLength(3);
    expect(runs.docs).toHaveLength(1);
    expect(runs.docs[0]).toMatchObject({ proposed: 3, error: "db blip" });
    expect(r.run).toMatchObject({ proposed: 3, error: "db blip" });
  });

  it("keeps the inserted count on the claimed weekly run when its first update fails", async () => {
    const { svc, proposals, runs } = setup();
    const updateOne = runs.updateOne;
    let calls = 0;
    runs.updateOne = async (f: any, u: any) => { calls++; if (calls === 1) throw new Error("db blip"); return updateOne(f, u); };
    const r = await svc.plan("b1", { from: "2026-12-07", to: "2026-12-13" }, actor, "weekly");
    expect(r.proposals).toHaveLength(3);
    expect(proposals.docs).toHaveLength(3);
    expect(runs.docs).toHaveLength(1);
    expect(runs.docs[0]).toMatchObject({ kind: "weekly", proposed: 3, error: "db blip" });
  });

  it("throws BadRequestException without an AI key", async () => {
    const { svc, ai } = setup({ key: false });
    await expect(svc.plan("b1", { from: "2026-12-07", to: "2026-12-13" }, actor)).rejects.toBeInstanceOf(BadRequestException);
    expect(ai.strategy).not.toHaveBeenCalled();
  });
});

describe("regenerate and suggest", () => {
  it("regenerate replaces a pending proposal in place, keeping its id and date", async () => {
    const { svc, proposals } = setup({ proposals: [pend({ date: "2026-12-09" })], text: plan(3) });
    const r = await svc.regenerate("b1", "sp1", actor);
    expect(r.id).toBe("sp1");
    expect(r.date).toBe("2026-12-09");
    expect(r.title).toMatch(/^Idea/);
    expect(proposals.docs).toHaveLength(1);
  });

  it("regenerate refuses a decided proposal", async () => {
    const { svc } = setup({ proposals: [pend({ status: "approved" })] });
    await expect(svc.regenerate("b1", "sp1", actor)).rejects.toBeInstanceOf(ConflictException);
  });

  it("suggest adds one pending proposal for the day", async () => {
    const { svc, proposals } = setup({ text: plan(3) });
    const p = await svc.suggest("b1", { date: "2026-12-09", topic: "ETF" }, actor);
    expect(p.date).toBe("2026-12-09");
    expect(proposals.docs).toHaveLength(1);
  });
});

describe("trends", () => {
  const trends = JSON.stringify([{ topic: "Fed holds", why: "rates", heat: "Hot", sources: [{ kind: "news", label: "Fed holds", url: "https://x/1" }] }]);
  it("caches 6 hours per brand and refresh calls the AI again", async () => {
    const { svc, ai } = setup({ text: trends });
    const a = await svc.trends("b1", false, actor);
    await svc.trends("b1", false, actor);
    expect(ai.strategy).toHaveBeenCalledTimes(1);
    expect(a.ranked).toBe(true);
    await svc.trends("b1", true, actor);
    expect(ai.strategy).toHaveBeenCalledTimes(2);
    svc.clock = () => new Date(NOW.getTime() + 7 * 3600_000);
    const stale = await svc.trends("b1", false, actor);
    expect(stale.trends[0].topic).toBe("Fed holds"); // answers at once with the last list…
    await new Promise((r) => setTimeout(r, 0));
    expect(ai.strategy).toHaveBeenCalledTimes(3); // …and refreshes it in the background
  });

  it("an expired list is served at once while one background refresh runs", async () => {
    const { svc, ai } = setup({ text: trends });
    await svc.trends("b1", false, actor);
    svc.clock = () => new Date(NOW.getTime() + 7 * 3600_000);
    let release!: () => void;
    ai.strategy.mockImplementationOnce(() => new Promise((r) => { release = () => r({ text: trends, model: "m" }); }));
    const a = await svc.trends("b1", false, actor), b = await svc.trends("b1", false, actor);
    expect(a.ranked && b.ranked).toBe(true);
    await new Promise((r) => setTimeout(r, 0));
    expect(ai.strategy).toHaveBeenCalledTimes(2); // one refresh, not one per request
    release();
  });

  it("two requests at once with nothing cached gather the signals once", async () => {
    const { svc } = setup({ text: trends });
    await Promise.all([svc.trends("b1", false, actor), svc.trends("b1", false, actor)]);
    expect(svc.signals).toHaveBeenCalledTimes(1);
  });

  it("without a key the raw list is cached too, so the feeds are not fetched on every visit", async () => {
    const { svc } = setup({ key: false });
    await svc.trends("b1", false, actor);
    await svc.trends("b1", false, actor);
    expect(svc.signals).toHaveBeenCalledTimes(1);
  });

  it("falls back to raw trends, unranked and uncached, when the AI call throws", async () => {
    const { svc, ai } = setup({ text: trends });
    ai.strategy.mockRejectedValueOnce(new Error("429"));
    const r = await svc.trends("b1", false, actor);
    expect(r.ranked).toBe(false);
    expect(r.trends[0].topic).toBe("Fed holds");
    expect((await svc.trends("b1", false, actor)).ranked).toBe(true);
    expect(ai.strategy).toHaveBeenCalledTimes(2);
  });

  it("without a key returns the raw headlines, unranked, and never calls the AI", async () => {
    const { svc, ai } = setup({ key: false });
    const r = await svc.trends("b1", false, actor);
    expect(r.ranked).toBe(false);
    expect(r.trends[0].topic).toBe("Fed holds");
    expect(ai.strategy).not.toHaveBeenCalled();
  });
});

describe("pending and runs", () => {
  it("counts live pending proposals per brand, empty for link role", async () => {
    const { svc } = setup({ proposals: [pend(), pend({ id: "sp2", date: "2026-12-01" })] });
    expect(await svc.pending("link")).toEqual([]);
    const r = await svc.pending("viewer");
    expect(r).toEqual([{ brandId: "b1", name: "Boğa", pending: 1, lastRun: undefined }]);
  });
});
