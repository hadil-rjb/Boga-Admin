import { describe, expect, it, vi } from "vitest";
import { gatherSignals, type SignalDeps } from "./signals";

const brand = { name: "UX Boğa", industry: "UX agency", lang: "English", seasons: ["global"], strategy: { pillars: [{ name: "A", share: 50 }, { name: "B", share: 30 }, { name: "C", share: 20 }], rhythm: { perWeek: 3, days: [1, 3, 5] } } };
const base = { brand, contents: [], proposals: [], rejected: [], from: "2026-12-07", to: "2026-12-27", today: "2026-12-03", tz: "Europe/Paris" };
const item = (title: string, source: string, at = "2026-12-02T10:00:00Z") => ({ id: title, title, summary: "", source, url: "https://x/" + title, image: null, at });

describe("gatherSignals", () => {
  it("survives both feeds failing: names them in skipped and still computes slots", async () => {
    const deps = { news: vi.fn().mockRejectedValue(new Error("down")), dayEvents: vi.fn().mockRejectedValue(new Error("down")) } as unknown as SignalDeps;
    const p = await gatherSignals(base, deps);
    expect(p.headlines).toEqual([]);
    expect(p.events).toEqual([]);
    expect(p.skipped).toEqual(expect.arrayContaining(["calendar", "news:cnbc", "news:fxstreet", "news:marketwatch", "news:google"]));
    expect(p.skipped.filter((s) => s === "calendar")).toHaveLength(1);
    expect(p.slots.length).toBeGreaterThan(0);
  });

  it("lists a headline once across sources, newest first, within 7 days", async () => {
    const deps = {
      news: vi.fn(async (src: string) => ({ items: src === "cnbc" ? [item("Rates Hold", "CNBC"), item("Old", "CNBC", "2026-11-01T00:00:00Z")] : [item("rates hold", "FXStreet"), item("Dollar Falls", "FXStreet", "2026-12-03T08:00:00Z")] })),
      dayEvents: vi.fn(async () => ({ events: [] })),
    } as unknown as SignalDeps;
    const p = await gatherSignals(base, deps);
    expect(p.headlines.map((h) => h.title)).toEqual(["Dollar Falls", "Rates Hold"]);
    expect(p.skipped).toEqual([]);
  });

  it("does not fetch events past today+14 and drops low impact", async () => {
    const dayEvents = vi.fn(async () => ({ events: [{ title: "CPI", country: "US", impact: "high" }, { title: "Minor", country: "US", impact: "low" }, { title: "PMI", country: "EU", impact: "medium" }] }));
    const deps = { news: vi.fn(async () => ({ items: [] })), dayEvents } as unknown as SignalDeps;
    const p = await gatherSignals({ ...base, from: "2026-12-03", to: "2027-02-01" }, deps);
    expect(dayEvents).toHaveBeenCalledTimes(15); // 12-03 .. 12-17
    expect(p.events.every((e) => e.impact !== "low")).toBe(true);
    expect(p.events).toHaveLength(30);
    expect(dayEvents).toHaveBeenLastCalledWith("2026-12-17", "Europe/Paris", ["US", "EU"]);
  });

  it("uses Arabic topics for an Arabic brand and windows recent and rejected", async () => {
    const news = vi.fn(async () => ({ items: [] }));
    const deps = { news, dayEvents: vi.fn(async () => ({ events: [] })) } as unknown as SignalDeps;
    const p = await gatherSignals({
      ...base, brand: { ...brand, lang: "Arabic", newsTopics: { ar: ["اقتصاد", "ذهب"], en: ["gold"] } },
      contents: [{ title: "in", date: "2026-12-10", pillar: "pl1" }, { title: "far", date: "2026-05-01" }],
      rejected: [{ title: "new", decidedAt: "2026-11-20T00:00:00Z" }, { title: "stale", decidedAt: "2026-06-01T00:00:00Z" }],
    }, deps);
    expect(news).toHaveBeenCalledWith("google", "اقتصاد OR ذهب", "ar", 40, ["اقتصاد", "ذهب"]);
    expect(news).toHaveBeenCalledWith("cnbc", "", "ar", 40, ["اقتصاد", "ذهب"]);
    expect(p.recent).toEqual([{ title: "in", pillar: "A", date: "2026-12-10" }]);
    expect(p.rejected).toEqual([{ title: "new", reason: undefined }]);
  });

  it("falls back to industry topics when the brand has none, so the feeds stay on topic", async () => {
    const news = vi.fn(async () => ({ items: [] }));
    const deps = { news, dayEvents: vi.fn(async () => ({ events: [] })) } as unknown as SignalDeps;
    await gatherSignals({ ...base, brand: { ...brand, industry: "Trading education · Forex" } }, deps);
    expect(news).toHaveBeenCalledWith("cnbc", "", "en", 40, expect.arrayContaining(["gold", "fed", "forex"]));
  });

  it("an explicitly empty topic list means every headline: no suggested topics", async () => {
    const news = vi.fn(async () => ({ items: [] }));
    const deps = { news, dayEvents: vi.fn(async () => ({ events: [] })) } as unknown as SignalDeps;
    await gatherSignals({ ...base, brand: { ...brand, industry: "Trading education · Forex", newsTopics: { en: [] } } }, deps);
    expect(news).toHaveBeenCalledWith("google", "", "en", 40, []);
  });

  it("fetches the news and the economic calendar at the same time", async () => {
    const order: string[] = [];
    const deps = {
      news: async () => { await new Promise((r) => setTimeout(r, 15)); order.push("news-done"); return { items: [] }; },
      dayEvents: async () => { order.push("events-start"); return { events: [] }; },
    };
    await gatherSignals({ brand: { name: "B" }, contents: [], proposals: [], rejected: [], from: "2026-12-07", to: "2026-12-08", today: "2026-12-07", tz: "Africa/Tunis" } as any, deps as any);
    expect(order.indexOf("events-start")).toBeLessThan(order.indexOf("news-done"));
  });
});
