import { describe, expect, it } from "vitest";
import { checkKeySaved, createSession, hexColors, MAX_KEPT, postPrompt, shapesFor, type ImageOut, type ImageReq } from "./image-gen";

const req: ImageReq = { prompt: "a boat", provider: "flux", ratio: "16:9", style: true };
const out = (i: number): ImageOut => ({ image: "data:" + i, width: 1, height: 1, model: "m", left: 20 - i });
/** A run whose answers are released by hand */
const manual = () => { const q: { ok: (o: ImageOut) => void; no: (e: Error) => void }[] = []; return { q, run: () => new Promise<ImageOut>((ok, no) => q.push({ ok, no })) }; };
const tick = () => new Promise((r) => setTimeout(r, 0));

describe("createSession", () => {
  it("shows variations as they finish and previews the first one ready", async () => {
    const m = manual(), s = createSession(m.run); s.generate(req, 4);
    expect(s.get().slots.map((x) => x.state)).toEqual(["loading", "loading", "loading", "loading"]);
    m.q[2].ok(out(1)); await tick(); m.q[0].ok(out(2)); await tick();
    expect(s.get().picked).toBe(3); expect(s.get().slots.filter((x) => x.state === "done")).toHaveLength(2); expect(s.get().left).toBe(18);
  });
  it("a late image never steals the preview from the person's pick", async () => {
    const m = manual(), s = createSession(m.run); s.generate(req, 2); m.q[0].ok(out(1)); await tick();
    s.pick(1); m.q[1].ok(out(2)); await tick(); expect(s.get().picked).toBe(1);
  });
  it("one failure keeps the others, and retries in place", async () => {
    const m = manual(), s = createSession(m.run); s.generate(req, 2); m.q[0].no(new Error("busy")); m.q[1].ok(out(1)); await tick();
    expect(s.get().slots.map((x) => [x.state, x.error])).toEqual([["error", "busy"], ["done", undefined]]);
    s.retry(1); m.q[2].ok(out(2)); await tick(); expect(s.get().slots.map((x) => [x.id, x.state])).toEqual([[1, "done"], [2, "done"]]);
  });
  it("regenerating keeps earlier images, drops old errors and stays bounded", async () => {
    const m = manual(), s = createSession(m.run); s.generate(req, 2); m.q[0].no(new Error("x")); m.q[1].ok(out(1)); await tick();
    s.generate(req, 1); expect(s.get().slots.map((x) => x.id)).toEqual([3, 2]);
    for (let i = 0; i < 6; i++) s.generate(req, 4); expect(s.get().slots).toHaveLength(MAX_KEPT);
  });
});
it("a cover made by the app is shown at once, each remembers its prompt, and a failed one can use another provider", async () => {
  const m = manual(), seen: string[] = [], s = createSession((r) => { seen.push(r.provider); return m.run(); });
  s.batch([{ req, from: "A" }, { req, from: "B", out: out(9) }]); expect(s.get().picked).toBe(2);
  m.q[0].no(new Error("used up")); await tick(); expect(s.get().picked).toBe(2);
  s.retry(1, "gemini"); m.q[1].ok(out(1)); await tick();
  expect(seen).toEqual(["flux", "gemini"]); expect(s.get().slots.map((x) => [x.state, x.from])).toEqual([["done", "A"], ["done", "B"]]);
});
it("a cover can be finished with a picture of the app, then made again by a paid provider", async () => {
  const m = manual(), s = createSession(m.run); s.generate(req, 1); m.q[0].no(new Error("used up")); await tick();
  s.replace(1, out(5)); expect(s.get().slots[0]).toMatchObject({ state: "done", error: undefined });
  s.retry(1); expect(m.q).toHaveLength(1); s.retry(1, "gemini"); expect(s.get().slots[0]).toMatchObject({ state: "loading", out: undefined, req: { provider: "gemini" } });
});
describe("helpers", () => {
  it("puts the design's own shape first, once, within what can be generated", () => {
    expect(shapesFor({ ratio: "1080:1350", label: "This design" }, ["1:1", "4:5"]).map((x) => x.ratio)).toEqual(["1080:1350", "1:1"]);
    expect(shapesFor({ ratio: "4000:500", label: "x" }, [])[0].ratio).toBe("3:1");
  });
  it("writes a first prompt from the biggest text, or nothing", () => {
    expect(postPrompt([{ text: "small", size: 10 }, { text: "CPI day", size: 90 }])).toMatch(/about: CPI day\. small\./);
    expect(postPrompt([{ text: " ", size: 10 }])).toBe("");
  });
  it("notices a key an older API ignored", () => {
    expect(() => checkKeySaved({ hf: { hasKey: true } }, "cloudflareImage")).toThrow(/Restart the API/);
    expect(() => checkKeySaved({ cloudflareImage: { hasKey: true } }, "cloudflareImage")).not.toThrow();
  });
  it("keeps only colours the API takes", () => expect(hexColors([{ name: "White", hex: "#FFF" }, { name: "Red", hex: "#FD0E35" }, "rgba(0,0,0,1)", "#fd0e35"])).toEqual(["#ffffff", "#fd0e35"]));
});
