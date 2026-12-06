import { describe, expect, it } from "vitest";
import { columnFor, diffData, itemToCaseStudy, pickPortfolio } from "./portfolio-pull";

const F = (id: string, name: string, type: string, extra = {}) => ({ id, name, type, ...extra });
const fields = [F("a", "Project Title", "string"), F("b", "Cover", "image"), F("c", "Formatted text 3", "formattedText"), F("d", "Featured", "boolean"), F("e", "Sub Title Video 7", "file"), F("f", "Date", "date"), F("g", "Ref", "collectionReference")];
const item = { slug: "hfm", fieldData: {
  a: { type: "string", value: "HFM" }, b: { type: "image", value: { url: "https://x/c.png", altText: "Cover" } },
  c: { type: "formattedText", value: '<p onclick="x()">Hi</p><script>bad()</script>' }, d: { type: "boolean", value: true },
  e: { type: "file", value: { url: "https://x/v.mp4" } }, f: { type: "date", value: "2026-11-23T00:00:00.000Z" }, g: { type: "collectionReference", value: "id" },
} };

describe("portfolio pull", () => {
  it("maps fields by name, image alt, booleans, files to their known column, and skips references", () => {
    expect(itemToCaseStudy(item, fields, ["Sub Title Video 7 — MP4"])).toEqual({
      "Project Title": "HFM", Cover: "https://x/c.png", "Cover:alt": "Cover", "Formatted text 3": "<p>Hi</p>", Featured: "true", "Sub Title Video 7 — MP4": "https://x/v.mp4", Date: "2026-11-23T00:00:00.000Z",
    });
  });
  it("columnFor keeps the exact name when known", () => { expect(columnFor("Cover", ["Cover", "Cover:alt"])).toBe("Cover"); expect(columnFor("New", [])).toBe("New"); });
  it("diff ignores HTML formatting, image query strings and date time", () => {
    expect(diffData({ t: "<p>Hi  there</p>", i: "https://x/a.png?w=1", Date: "2026-11-23T00:00:00.000Z", n: "A" }, { t: "<p>Hi there</p>", i: "https://x/a.png", Date: "2026-11-23T05:00:00Z", n: "B" })).toEqual(["n"]);
  });
  it("finds the Portfolio collection", () => {
    expect(pickPortfolio([{ id: "1", name: "Blog" }, { id: "2", name: "Portfolio" }])?.id).toBe("2");
    expect(pickPortfolio([{ id: "1", name: "Blog" }, { id: "2", name: "Portfolio" }], "1")?.id).toBe("1");
  });
});
