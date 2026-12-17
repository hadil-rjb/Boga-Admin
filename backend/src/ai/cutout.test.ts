import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { backdropFor, cutOut, cutoutPrompt, objectLook } from "./cutout";

const S = 512;
/** A picture as a model gives it: a subject on a plain backdrop with a soft gradient, some grain, then lossy */
async function shot(subject: string, o: { from?: string; to?: string; extra?: string; noise?: number } = {}) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}"><defs><radialGradient id="g"><stop stop-color="${o.from ?? "#dedede"}"/><stop offset="1" stop-color="${o.to ?? "#c9c9c9"}"/></radialGradient><filter id="b"><feGaussianBlur stdDeviation="14"/></filter></defs><rect width="${S}" height="${S}" fill="url(#g)"/>${o.extra ?? ""}${subject}</svg>`;
  const { data, info } = await sharp(Buffer.from(svg)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let seed = 7; for (let i = 0; i < data.length; i++) { seed = (seed * 16807) % 2147483647; data[i] = Math.max(0, Math.min(255, data[i] + ((seed / 2147483647) - 0.5) * (o.noise ?? 5))); }
  return sharp(data, { raw: info }).webp({ quality: 88 }).toBuffer();
}
async function alphaOf(buf: Buffer) { const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { w: info.width, h: info.height, at: (x: number, y: number) => [...data.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 4)] }; }
const tree = `<path d="M256 70 380 400H132Z" fill="#1f7a3f"/><circle cx="256" cy="260" r="22" fill="#d62b2b"/>`;

describe("cutting an object out", () => {
  it("keeps the object, trimmed, and nothing of the backdrop", async () => {
    const out = await cutOut(await shot(tree)), a = await alphaOf(out.buf);
    expect(out.width).toBe(a.w); expect(out.width).toBeGreaterThan(240); expect(out.width).toBeLessThan(275); expect(out.height).toBeLessThan(355); // 248 × 330 and a hair of margin
    expect(a.at(2, 2)[3]).toBe(0); expect(a.at(a.w - 3, 2)[3]).toBe(0); expect(a.at(a.w >> 1, a.h >> 1)[3]).toBe(255);
  });
  it("edges carry the object's colour, not a grey halo", async () => {
    const out = await cutOut(await shot(tree)), a = await alphaOf(out.buf); let seen = 0, grey = 0;
    for (let y = 10; y < a.h - 10; y += 3) for (let x = 0; x < a.w; x++) { const [r, g, b, al] = a.at(x, y); if (al > 40 && al < 220) { seen++; if (Math.abs(r - g) < 25 && g > 140 && b > 120) grey++; } }
    expect(seen).toBeGreaterThan(20); expect(grey / seen).toBeLessThan(0.15);
  });
  it("a soft shadow on the backdrop goes too", async () => {
    const a = await alphaOf((await cutOut(await shot(tree, { extra: `<ellipse cx="256" cy="420" rx="170" ry="24" fill="#000" opacity=".35" filter="url(#b)"/>` }))).buf); expect(a.w).toBeLessThan(290); expect(a.h).toBeLessThan(375);
  });
  it("several pieces stay, specks go, and a hole shows through", async () => {
    const out = await cutOut(await shot(`${tree}<circle cx="60" cy="200" r="20" fill="#d9a520"/><circle cx="450" cy="90" r="2" fill="#333"/><circle cx="430" cy="330" r="42" fill="none" stroke="#d9a520" stroke-width="16"/>`)), a = await alphaOf(out.buf);
    expect(a.w).toBeGreaterThan(425); expect(a.h).toBeLessThan(370); const x0 = 60 - 20, y0 = 70; expect(a.at(430 - x0, 330 - y0)[3]).toBe(0); expect(a.at(60 - x0, 200 - y0)[3]).toBe(255);
  });
  it("white parts inside the object stay", async () => { const a = await alphaOf((await cutOut(await shot(`<rect x="150" y="120" width="220" height="260" rx="20" fill="#1b3fae"/><rect x="200" y="170" width="120" height="90" fill="#ffffff"/>`))).buf); expect(a.at(260 - 150, 210 - 120)[3]).toBe(255); });
  it("small gaps show through; a silver object keeps its greys", async () => {
    const bars = Array.from({ length: 22 }, (_, i) => `<rect x="${140 + i * 11}" y="120" width="5" height="240" fill="#14532d"/>`).join("") + `<rect x="135" y="112" width="246" height="10" fill="#14532d"/><rect x="135" y="358" width="246" height="10" fill="#14532d"/>`, a = await alphaOf((await cutOut(await shot(bars))).buf); let open = 0, n = 0; for (let x = 12; x < a.w - 12; x++) { n++; if (a.at(x, a.h >> 1)[3] < 128) open++; } expect(open / n).toBeGreaterThan(0.3);
    const silver = `<defs><linearGradient id="s"><stop stop-color="#6f7378"/><stop offset=".5" stop-color="#f2f3f4"/><stop offset="1" stop-color="#85898e"/></linearGradient></defs><rect x="140" y="150" width="230" height="210" rx="12" fill="url(#s)" stroke="#4b4f54" stroke-width="5"/>`, b = await alphaOf((await cutOut(await shot(silver))).buf); let gone = 0; for (let y = 20; y < b.h - 20; y += 4) for (let x = 20; x < b.w - 20; x += 4) if (b.at(x, y)[3] < 250) gone++; expect(gone).toBe(0);
  });
  it("refuses a scene, a picture cut by its frame, and an empty one", async () => {
    const scene = Array.from({ length: 60 }, (_, i) => `<rect x="${(i * 97) % S}" y="${(i * 61) % S}" width="90" height="90" fill="hsl(${i * 37} 60% 50%)"/>`).join("");
    for (const [k, s] of [["scene", scene], ["cut", `<rect x="-10" y="-10" width="${S + 20}" height="400" fill="#1b3fae"/>`], ["empty", ""]]) expect([k, await cutOut(await shot(s)).then((o) => `${o.width} × ${o.height}`, (e) => e.message)]).toEqual([k, expect.stringMatching(/plain background/)]);
  });
  it("the backdrop is a colour the object doesn't have", () => {
    const n = (t: string) => backdropFor(t).name; expect(n("A Christmas tree with red and gold balls")).toBe("light grey"); expect(n("Three stacked silver bars")).toBe("bright green"); expect(n("A white gift box with a green ribbon")).toBe("bright blue"); expect(n("A glass dome over a green plant on blue stone")).toBe("bright pink"); expect(n("Greyhound statue in bronze")).toBe("light grey");
  });
  it("a silver bar on green keeps all its sides, without a green tint", async () => {
    const bar = `<defs><linearGradient id="s" x2="1" y2=".6"><stop stop-color="#5f6368"/><stop offset=".45" stop-color="#f6f7f8"/><stop offset=".6" stop-color="#b9bdc2"/><stop offset="1" stop-color="#74787d"/></linearGradient></defs><path d="M130 210 215 165 400 195 320 250Z" fill="#eceef0"/><path d="M130 210 320 250V350L130 300Z" fill="url(#s)"/><path d="M320 250 400 195V280L320 350Z" fill="#6b6f75"/>`;
    const g = backdropFor("silver bar"), a = await alphaOf((await cutOut(await shot(bar, { from: "#45d765", to: "#34b850" }), g)).buf); expect(a.w).toBeGreaterThan(268); expect(a.h).toBeGreaterThan(183); expect(a.w).toBeLessThan(290); let tint = 0, gone = 0; for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) { const [r, gg, b, al] = a.at(x, y); if (al > 128 && gg > Math.max(r, b) + 24) tint++; } for (let x = 60; x < 180; x += 5) if (a.at(x, 100)[3] < 250) gone++; expect(tint).toBeLessThan(40); expect(gone).toBe(0);
  });
  it("asks for one whole object on plain grey, without a scene", () => { const p = cutoutPrompt("A Christmas tree with gold balls."); for (const x of ["A Christmas tree with gold balls", "plain", "grey", "no shadow", "whole", "Nothing else"]) expect(p).toContain(x); });
  it("a brand's look goes with an object without what can't be cut out: its shadow, glow or backdrop", () => {
    expect(objectLook("Glossy 3D render, polished metal with sharp highlights, soft drop shadow, clean cut-out look, warm amber glow, cobalt blue on a dark background, three-quarter view.")).toBe("Glossy 3D render, polished metal with sharp highlights, three-quarter view"); expect(objectLook("")).toBe(""); expect(objectLook(undefined)).toBe("");
  });
});
