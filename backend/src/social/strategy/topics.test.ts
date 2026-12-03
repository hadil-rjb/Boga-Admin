import { describe, it, expect } from "vitest";
import { suggestTopics, topicsFor } from "./topics";

describe("suggestTopics", () => {
  it("gives a fintech brand its finance topics", () => {
    expect(suggestTopics({ name: "Boğa", industry: "Fintech / trading" }, "en")).toEqual(["gold", "silver", "oil", "forex", "dollar", "fed", "inflation", "stocks", "bitcoin"]);
    expect(suggestTopics({ industry: "Fintech" }, "en")).toContain("fed"); // not the tech set
    expect(suggestTopics({ name: "Boğa", industry: "Digital marketing · Fintech" }, "en")).toContain("inflation");
    expect(suggestTopics({ industry: "Online broker" }, "ar")).toContain("الذهب");
  });
  it("gives an unknown industry nothing", () => {
    expect(suggestTopics({ name: "Bloom", industry: "Florist" }, "en")).toEqual([]);
    expect(suggestTopics(null, "en")).toEqual([]);
  });
});

describe("topicsFor", () => {
  it("uses the brand's own topics in that language", () => {
    expect(topicsFor({ industry: "Fintech", newsTopics: { en: ["gold", " "] } }, "en")).toEqual(["gold"]);
  });
  it("falls back to the suggestion when the brand never set topics for that language", () => {
    expect(topicsFor({ industry: "Fintech" }, "en")).toContain("fed");
    expect(topicsFor({ industry: "Fintech", newsTopics: { ar: ["ذهب"] } }, "en")).toContain("fed");
  });
  it("keeps an explicitly empty list: every headline, no suggestion", () => {
    expect(topicsFor({ industry: "Fintech", newsTopics: { en: [], ar: ["ذهب"] } }, "en")).toEqual([]);
  });
});
