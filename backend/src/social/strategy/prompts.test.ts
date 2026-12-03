import { describe, expect, it } from "vitest";
import { buildPlanPrompt, buildTrendsPrompt, parsePlan, parseTrends, rawTrends, type SignalPack } from "./prompts";

const pack: SignalPack = {
  brand: { name: "UX Boğa", industry: "UX agency", about: "", audience: "founders", voice: "warm", dos: "", donts: "", lang: "English" },
  strategy: { pillars: [{ name: "Education" }, { name: "Case studies" }, { name: "Culture" }], rhythm: { perWeek: 3, formats: { single: 2, carousel: 1 } } },
  headlines: [{ title: "Fintech UX report", source: "Wire", url: "https://news.example/a", date: "2026-12-01" }],
  events: [{ title: "Money20/20", country: "NL", impact: "high", date: "2026-12-10" }],
  occasions: [],
  recent: [], rejected: [],
  slots: ["2026-12-07", "2026-12-09", "2026-12-11"],
  deficits: [{ name: "Case studies", gap: 20 }, { name: "Education", gap: 5 }],
  skipped: [],
};
const item = (o: any) => ({ date: "2026-12-07", format: "single", pillar: "Education", title: "T", angle: "a", objective: "o", why: "w", sources: [], ...o });

describe("parsePlan", () => {
  it("keeps up to cap and drops items outside the window (fenced answer)", () => {
    const arr = [item({ date: "2026-12-07" }), item({ date: "2026-12-09", title: "B" }), item({ date: "2026-12-11", title: "C" }), item({ date: "2026-12-11", title: "D" }), item({ date: "2026-12-20", title: "Out" }), item({ date: "2026-12-09", title: "E" })];
    const r = parsePlan("Here you go:\n```json\n" + JSON.stringify(arr) + "\n```", pack);
    expect(r.length).toBeLessThanOrEqual(5);
    expect(r.map((x) => x.title)).not.toContain("Out");
    expect(r.map((x) => x.title)).toEqual(["T", "B", "C", "D", "E"]);
  });
  it("allows at most 2 buffer items", () => {
    const arr = [item({ title: "1" }), item({ title: "2" }), item({ title: "3" }), item({ title: "4" })];
    expect(parsePlan(JSON.stringify(arr), pack).map((x) => x.title)).toEqual(["1", "2", "3"]);
  });
  it("maps an unknown pillar to the top deficit", () => {
    expect(parsePlan(JSON.stringify([item({ pillar: "Memes" })]), pack)[0].pillar).toBe("Case studies");
  });
  it("removes a source URL that is not in the pack and keeps a known one", () => {
    const src = [{ kind: "news", label: "x", url: "https://evil.example/z" }, { kind: "news", label: "y", url: "https://news.example/a" }, { kind: "blog", label: "z" }];
    const r = parsePlan(JSON.stringify([item({ sources: src })]), pack)[0];
    expect(r.sources).toEqual([{ kind: "news", label: "x" }, { kind: "news", label: "y", url: "https://news.example/a", outlet: "Wire" }]);
  });
  it("defaults the format to the rhythm mix and drops untitled items", () => {
    const arr = [item({ format: undefined, date: "2026-12-07" }), item({ format: undefined, date: "2026-12-09" }), item({ format: undefined, date: "2026-12-11" }), item({ title: "", date: "2026-12-11" })];
    const r = parsePlan(JSON.stringify(arr), pack);
    expect(r).toHaveLength(3);
    expect(r.filter((x) => x.format === "carousel")).toHaveLength(1);
  });
  it("returns [] for prose without JSON", () => {
    expect(parsePlan("Sorry, I cannot do that.", pack)).toEqual([]);
  });
});

describe("buildPlanPrompt", () => {
  it("caps items at slots + extra and lists pillars and slot dates", () => {
    const p = buildPlanPrompt(pack, 2);
    expect(p.system).toContain("At most 5 items");
    expect(p.user).toContain("2026-12-09");
    expect(p.user).toContain("Case studies");
    expect(p.system).toMatch(/Do not invent trends/);
  });
});

describe("brand rules in prompts", () => {
  const rules = { ...pack, brand: { ...pack.brand, dos: "DO-USE-PLAIN-WORDS", donts: "DONT-MENTION-COMPETITORS" } };
  it("plan and trends prompts carry the dos, donts and the signals wording", () => {
    for (const p of [buildPlanPrompt(rules), buildTrendsPrompt(rules)]) {
      expect(p.system).toContain("DONT-MENTION-COMPETITORS");
      expect(p.system).toContain("DO-USE-PLAIN-WORDS");
      expect(p.system).toContain("the signals listed below (headlines, events, occasions)");
      expect(p.system).not.toContain("given in the brief or the copy;");
    }
  });
});

describe("trends", () => {
  it("parseTrends drops Upcoming without an event source", () => {
    const arr = [
      { topic: "A", why: "w", heat: "Upcoming", sources: [{ kind: "news", label: "n" }] },
      { topic: "B", why: "w", heat: "Upcoming", sources: [{ kind: "event", label: "Money20/20", date: "2026-12-10" }] },
      { topic: "C", why: "w", heat: "Hot", sources: [] },
    ];
    expect(parseTrends(JSON.stringify(arr), pack).map((t) => t.topic)).toEqual(["B", "C"]);
  });
  it("rawTrends with no headlines and 2 events gives 2 Upcoming", () => {
    const r = rawTrends({ ...pack, headlines: [], events: [pack.events[0], { title: "Fintech Week", country: "UK", impact: "low", date: "2026-12-15" }] });
    expect(r.map((t) => t.heat)).toEqual(["Upcoming", "Upcoming"]);
    expect(r[0].why).toBe("");
  });
  it("rawTrends lists headlines first as Hot, capped at 8", () => {
    const h = Array.from({ length: 9 }, (_, i) => ({ title: "H" + i, source: "s", url: "u" + i, date: "2026-12-01" }));
    const r = rawTrends({ ...pack, headlines: h });
    expect(r).toHaveLength(8);
    expect(r[0].heat).toBe("Hot");
    expect(buildTrendsPrompt(pack).system).toContain("5 to 8");
  });
  it("news sources carry the outlet of the headline they cite (rawTrends and parsed answers)", () => {
    expect(rawTrends(pack)[0].sources[0]).toMatchObject({ kind: "news", label: "Fintech UX report", outlet: "Wire" });
    const t = parseTrends(JSON.stringify([{ topic: "UX", why: "w", heat: "Hot", sources: [{ kind: "news", label: "Fintech UX report", url: "https://news.example/a", outlet: "Fake" }, { kind: "news", label: "Other", url: "https://elsewhere/x" }] }]), pack);
    expect(t[0].sources[0].outlet).toBe("Wire");
    expect(t[0].sources[1].outlet).toBeUndefined();
  });
});

