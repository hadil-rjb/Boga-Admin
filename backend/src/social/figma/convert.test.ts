import { describe, expect, it } from "vitest";
import { convertFrame } from "./convert";

/** Figma REST helpers: a node at (x, y), size w×h, turned by `deg` relative to its parent (Figma's sign: counterclockwise) */
const at = (x: number, y: number, w: number, h: number, deg = 0) => {
  const t = (deg * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t), q = Math.abs(deg % 180) === 90;
  return { absoluteBoundingBox: { x, y, width: q ? h : w, height: q ? w : h }, size: { x: w, y: h }, relativeTransform: [[c, s, x], [-s, c, y]] };
};
const solid = (r: number, g: number, b: number, a = 1) => ({ type: "SOLID", color: { r, g, b, a } });
const text = (id: string, chars: string, box: any, extra: any = {}) => ({ id, type: "TEXT", name: chars, characters: chars, ...box, fills: [solid(1, 1, 1)], style: { fontFamily: "Inter", fontSize: 20, fontWeight: 400, lineHeightPx: 24 }, ...extra });
const convert = (frame: any) => { let i = 0; return convertFrame(frame, () => "L" + ++i, (f) => f); };
const byName = (out: ReturnType<typeof convert>, name: string) => out.layers.find((l) => l.name === name)!;

describe("Figma import: layer tree", () => {
  it("keeps frames and groups as containers, with auto layout and constraints", () => {
    const out = convert({
      id: "0:1", type: "FRAME", name: "Post", ...at(0, 0, 1080, 1350), fills: [solid(1, 1, 1)], children: [
        { id: "1:1", type: "GROUP", name: "Logo row", ...at(40, 40, 300, 60), children: [text("2:1", "Brand", at(40, 40, 200, 60)), { id: "2:2", type: "ELLIPSE", name: "Dot", ...at(280, 40, 60, 60), fills: [solid(1, 0, 0)] }] },
        {
          id: "1:2", type: "FRAME", name: "Card", ...at(100, 300, 880, 400), fills: [solid(0, 0, 0, 0.5)], cornerRadius: 24, layoutMode: "VERTICAL", itemSpacing: 16,
          paddingTop: 20, paddingRight: 30, paddingBottom: 20, paddingLeft: 30, primaryAxisAlignItems: "CENTER", counterAxisAlignItems: "MAX", primaryAxisSizingMode: "FIXED",
          constraints: { horizontal: "LEFT_RIGHT", vertical: "BOTTOM" },
          children: [text("3:1", "Title", at(130, 320, 820, 40), { layoutAlign: "STRETCH" }), text("3:2", "Body", at(130, 376, 400, 120), { layoutGrow: 1 })],
        },
      ],
    });
    const g = byName(out, "Logo row"), card = byName(out, "Card");
    expect(g.type).toBe("group");
    expect(byName(out, "Brand").pid).toBe(g.id);
    expect(byName(out, "Dot").pid).toBe(g.id);
    expect(card).toMatchObject({ type: "frame", r: 24, al: { d: "v", g: 16, p: [20, 30, 20, 30], m: "center", c: "end" } });
    expect(card.ct).toBeUndefined(); // the page is not a frame: nothing to follow
    expect(byName(out, "Title")).toMatchObject({ pid: card.id, stc: true });
    expect(byName(out, "Body")).toMatchObject({ pid: card.id, gr: true });
    expect(byName(out, "Brand").ah).toBeUndefined(); // a fixed text box stays fixed
    expect(out.rasters).toEqual([]);
  });

  it("keeps a mask as a layer that masks the layers above it, even turned and with a gradient", () => {
    const out = convert({
      id: "0:1", type: "FRAME", name: "Post", ...at(0, 0, 1000, 1000), fills: [solid(1, 1, 1)], children: [
        { id: "1:1", type: "GROUP", name: "Mask group", ...at(100, 100, 400, 400, 45), children: [
          { id: "2:1", type: "RECTANGLE", name: "Fade", isMask: true, ...at(0, 0, 400, 400), fills: [{ type: "GRADIENT_RADIAL", gradientStops: [{ position: 0, color: { r: 0, g: 0, b: 0, a: 1 } }, { position: 1, color: { r: 0, g: 0, b: 0, a: 0 } }] }] },
          { id: "2:2", type: "RECTANGLE", name: "Photo", ...at(-50, -50, 500, 500), fills: [{ type: "IMAGE", imageRef: "img", scaleMode: "FILL" }], blendMode: "COLOR_DODGE" },
        ] },
        { id: "1:2", type: "GROUP", name: "Circle group", ...at(600, 600, 200, 200), children: [
          { id: "3:1", type: "ELLIPSE", name: "Circle", isMask: true, maskType: "VECTOR", ...at(0, 0, 200, 200), fills: [] },
          { id: "3:2", type: "RECTANGLE", name: "Face", ...at(0, 0, 200, 200), fills: [{ type: "IMAGE", imageRef: "face" }] },
        ] },
      ],
    });
    const g = byName(out, "Mask group"), fade = byName(out, "Fade");
    expect(fade).toMatchObject({ type: "rect", mask: true, pid: g.id, rot: -45 });
    expect(fade.fill).toMatch(/^radial-gradient/);
    expect(byName(out, "Photo")).toMatchObject({ type: "image", pid: g.id, blend: "color-dodge" });
    expect(out.layers.indexOf(fade)).toBeLessThan(out.layers.indexOf(byName(out, "Photo"))); // the mask sits under what it masks
    expect(byName(out, "Circle")).toMatchObject({ type: "ellipse", mask: true, mt: "vec", fill: "#FFFFFF" });
    expect(out.rasters).toEqual([]);
  });

  it("keeps a blended group's layers, each with its blend mode", () => {
    const out = convert({
      id: "0:1", type: "FRAME", name: "Post", ...at(0, 0, 1000, 1000), fills: [], children: [
        { id: "1:1", type: "GROUP", name: "Glow", blendMode: "OVERLAY", opacity: 0.5, ...at(0, 0, 500, 500), children: [
          { id: "2:1", type: "ELLIPSE", name: "A", ...at(0, 0, 300, 300), fills: [solid(1, 1, 1)] },
          { id: "2:2", type: "ELLIPSE", name: "B", ...at(200, 200, 300, 300), fills: [solid(1, 1, 1)] },
        ] },
      ],
    });
    expect(byName(out, "Glow")).toMatchObject({ type: "group", op: 0.5 });
    expect(byName(out, "A").blend).toBe("overlay");
    expect(byName(out, "B").blend).toBe("overlay");
    expect(out.rasters).toEqual([]);
  });
});

describe("Figma import: transforms", () => {
  it("imports a turned frame as it shows, and group children relative to their group", () => {
    // a 1920×1080 frame turned a quarter (shown 1080×1920); its content turned back, so it stands upright on screen
    const out = convert({
      id: "0:1", type: "FRAME", name: "Reel", ...at(0, 0, 1920, 1080, 90), absoluteBoundingBox: { x: 0, y: 0, width: 1080, height: 1920 }, fills: [solid(0, 0, 0)], children: [
        text("1:1", "Headline", { ...at(100, 800, 800, 100, -90), absoluteBoundingBox: { x: 100, y: 800, width: 800, height: 100 } }),
        { id: "1:2", type: "GROUP", name: "Logo", ...at(400, 100, 200, 50, -90), absoluteBoundingBox: { x: 400, y: 100, width: 200, height: 50 }, children: [
          { id: "2:1", type: "VECTOR", name: "Mark", ...at(0, 0, 50, 50), absoluteBoundingBox: { x: 400, y: 100, width: 50, height: 50 }, fills: [solid(1, 1, 1)], fillGeometry: [{ path: "M0 0L50 0L50 50Z", windingRule: "NONZERO" }] },
        ] },
      ],
    });
    expect(out.ratio).toBe("9:16");
    expect(byName(out, "Background")).toMatchObject({ w: 1920, h: 1080, rot: -90, x: -420, y: 420 });
    expect(byName(out, "Headline").rot).toBe(0);
    expect(byName(out, "Logo")).toMatchObject({ type: "path", rot: 0 }); // a group of one vector is that vector, named like the group
  });
});

describe("Figma import: turned frames", () => {
  it("rebuilds an auto layout frame turned a quarter the way it shows", () => {
    // a 1920×1080 frame turned a quarter (the way Figma's REST API gives it: x axis down, y axis left); inside, a horizontal auto layout (not turned back) shows as a column
    const T = (x: number, y: number, w: number, h: number, deg: number, bb: number[]) => ({ ...at(x, y, w, h, deg), absoluteBoundingBox: { x: bb[0], y: bb[1], width: bb[2], height: bb[3] } });
    const out = convert({
      id: "0:1", type: "FRAME", name: "Reel", ...T(0, 0, 1920, 1080, -90, [0, 0, 1080, 1920]), fills: [], children: [{
        id: "1:1", type: "FRAME", name: "Stack", ...T(100, 100, 600, 400, 0, [100, 100, 400, 600]), fills: [], clipsContent: false,
        layoutMode: "HORIZONTAL", itemSpacing: 20, paddingTop: 10, paddingRight: 30, paddingBottom: 10, paddingLeft: 30, counterAxisAlignItems: "MIN", layoutSizingHorizontal: "HUG", layoutSizingVertical: "FIXED",
        rectangleCornerRadii: [40, 0, 0, 0],
        children: [
          text("2:1", "First", T(0, 0, 300, 50, 90, [100, 130, 300, 50])),
          text("2:2", "Second", T(0, 0, 300, 50, 90, [100, 200, 300, 50]), { layoutSizingHorizontal: "FIXED", layoutSizingVertical: "FILL" }),
        ],
      }],
    });
    const f = byName(out, "Stack");
    expect(f).toMatchObject({ type: "frame", x: 100, y: 100, w: 400, h: 600, rot: 0 });
    // its x axis points down on the page: a column, padding turned (left → top), hugging the height, the cross start on the right
    expect(f.al).toMatchObject({ d: "v", g: 20, p: [30, 10, 30, 10], hh: true, c: "end" });
    expect(f.al.rv).toBeUndefined();
    expect(f.rs).toEqual([0, 40, 0, 0]); // Figma's top-left corner shows top-right
    expect(byName(out, "First")).toMatchObject({ rot: 0, pid: f.id });
    expect(byName(out, "Second")).toMatchObject({ stc: true });
    expect(out.rasters).toEqual([]);
  });

  it("ends a radial gradient where Figma's handles do, not at the box's corners", () => {
    const stops = [{ position: 0, color: { r: 1, g: 1, b: 1, a: 1 } }, { position: 1, color: { r: 0.59, g: 0.59, b: 0.59, a: 0 } }];
    const out = convert({
      id: "0:1", type: "FRAME", name: "Post", ...at(0, 0, 1000, 1000), fills: [], children: [
        { id: "1:1", type: "ELLIPSE", name: "Light", ...at(0, 0, 800, 800), blendMode: "OVERLAY", fills: [{ type: "GRADIENT_RADIAL", gradientStops: stops, gradientHandlePositions: [{ x: 0.5, y: 0.5 }, { x: 1, y: 0.5 }, { x: 0.5, y: 1 }] }] },
        { id: "1:2", type: "RECTANGLE", name: "Spot", ...at(0, 0, 400, 200), fills: [{ type: "GRADIENT_RADIAL", gradientStops: stops, gradientHandlePositions: [{ x: 0.25, y: 0.5 }, { x: 0.5, y: 0.5 }, { x: 0.25, y: 1 }] }] },
      ],
    });
    expect(byName(out, "Light").fill).toBe("radial-gradient(50% 50% at 50% 50%, #FFFFFF 0%, rgba(150,150,150,0) 100%)");
    expect(byName(out, "Spot").fill).toMatch(/^radial-gradient\(25% 50% at 25% 50%,/);
  });

  it("keeps a picture fill's opacity", () => {
    const out = convert({
      id: "0:1", type: "FRAME", name: "Post", ...at(0, 0, 1000, 1000), fills: [], children: [
        { id: "1:1", type: "RECTANGLE", name: "Grain", ...at(0, 0, 500, 500), opacity: 0.5, fills: [{ type: "IMAGE", imageRef: "g", opacity: 0.6, filters: { saturation: -1 } }] },
      ],
    });
    expect(byName(out, "Grain")).toMatchObject({ type: "image", op: 0.3, adj: { saturation: -100 } });
  });
});

describe("Figma import: styles", () => {
  it("keeps every shadow, every stroke, per-corner radii, italic and underline", () => {
    const out = convert({
      id: "0:1", type: "FRAME", name: "Post", ...at(0, 0, 1000, 1000), fills: [], children: [
        {
          id: "1:1", type: "RECTANGLE", name: "Card", ...at(100, 100, 400, 300), fills: [solid(1, 1, 1)], rectangleCornerRadii: [32, 32, 0, 0],
          strokes: [solid(0, 0, 0), solid(1, 0, 0)], strokeWeight: 2, strokeAlign: "OUTSIDE", strokeDashes: [6, 4],
          effects: [
            { type: "DROP_SHADOW", visible: true, color: { r: 0, g: 0, b: 0, a: 0.2 }, offset: { x: 0, y: 8 }, radius: 24, spread: 2 },
            { type: "INNER_SHADOW", visible: true, color: { r: 1, g: 1, b: 1, a: 0.5 }, offset: { x: 0, y: 1 }, radius: 0 },
            { type: "BACKGROUND_BLUR", visible: true, radius: 40 },
          ],
        },
        text("1:2", "Quote", at(100, 500, 400, 40), { textAutoResize: "HEIGHT", style: { fontFamily: "Inter", fontSize: 20, italic: true, textDecoration: "UNDERLINE" } }),
      ],
    });
    expect(byName(out, "Card")).toMatchObject({
      type: "rect", r: 32, rs: [32, 32, 0, 0], stroke: "#FF0000", sw: 2, sa: "outside", sd: "dash", sts: [{ c: "#000000", w: 2, a: "outside", d: "dash" }],
      shx: 0, shy: 8, shb: 24, shs: 2, sha: 0.2, fxs: [{ k: "inner", x: 0, y: 1, b: 0, c: "#FFFFFF", o: 0.5 }], bbl: 20,
    });
    expect(byName(out, "Quote")).toMatchObject({ it: true, ul: true, ah: true });
    expect(out.rasters).toEqual([]);
  });

  it("leaves grain out of a frosted-glass shape instead of rendering it without its blur", () => {
    const out = convert({
      id: "0:1", type: "FRAME", name: "Post", ...at(0, 0, 1000, 1000), fills: [], children: [
        { id: "1:1", type: "RECTANGLE", name: "Glass", ...at(0, 0, 500, 500), fills: [solid(1, 1, 1, 0.2)], effects: [{ type: "BACKGROUND_BLUR", visible: true, radius: 30 }, { type: "NOISE", visible: true }] },
      ],
    });
    expect(byName(out, "Glass")).toMatchObject({ type: "rect", bbl: 15 });
    expect(out.warnings).toContain("Noise and texture effects were left out");
  });

  it("keeps a linear gradient between its handles, glass vectors editable, and a glass mask opaque", () => {
    const white = (a: number) => ({ r: 1, g: 1, b: 1, a });
    const grad = (a: any, b: any, stops: any[]) => ({ type: "GRADIENT_LINEAR", gradientHandlePositions: [a, b, { x: 0, y: 0 }], gradientStops: stops });
    const blur = [{ type: "BACKGROUND_BLUR", visible: true, radius: 10 }];
    const square = { fillGeometry: [{ path: "M0 0L100 0L100 100L0 100Z", windingRule: "NONZERO" }] };
    const out = convert({
      id: "0:1", type: "FRAME", name: "Post", ...at(0, 0, 1000, 1000), fills: [], children: [
        { id: "1:1", type: "RECTANGLE", name: "Half", ...at(0, 0, 1000, 100), fills: [grad({ x: 0, y: 0.5 }, { x: 0.5, y: 0.5 }, [{ color: white(0), position: 0 }, { color: white(1), position: 1 }])] },
        { id: "1:2", type: "VECTOR", name: "Glass", ...at(0, 200, 100, 100), ...square, fills: [solid(1, 1, 1, 0.2)], effects: blur },
        { id: "1:3", type: "GROUP", name: "Photo", ...at(0, 400, 100, 100), children: [
          { id: "2:1", type: "VECTOR", name: "Shape", isMask: true, maskType: "ALPHA", ...at(0, 400, 100, 100), ...square, fills: [solid(0, 0, 1, 0.1)], effects: blur },
          { id: "2:2", type: "RECTANGLE", name: "Pic", ...at(0, 400, 100, 100), fills: [{ type: "IMAGE", imageRef: "x", scaleMode: "FILL" }] },
        ] },
      ],
    });
    expect(byName(out, "Half").fill).toBe("linear-gradient(90deg, rgba(255,255,255,0) 0%, #FFFFFF 50%)");
    expect(byName(out, "Glass")).toMatchObject({ type: "path", bbl: 5 });
    expect(byName(out, "Shape")).toMatchObject({ mask: true, mt: "vec", fill: "#FFFFFF" });
    expect(out.rasters).toEqual([]);
  });

  it("keeps the background blur of a glass panel Figma has to render: a glass layer under its picture", () => {
    const clear = { r: 1, g: 1, b: 1, a: 0 }, white = { r: 1, g: 1, b: 1, a: 1 };
    const grad = { type: "GRADIENT_LINEAR", gradientHandlePositions: [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }], gradientStops: [{ color: clear, position: 0 }, { color: white, position: 1 }] };
    const d = "M0 0L902 0L902 618L0 618Z", geo = { fillGeometry: [{ path: d, windingRule: "NONZERO" }], strokeGeometry: [{ path: d, windingRule: "NONZERO" }] };
    const look = { opacity: 0.8, fills: [grad], strokes: [grad], strokeWeight: 4.61, strokeAlign: "INSIDE", effects: [{ type: "BACKGROUND_BLUR", visible: true, radius: 138.15 }] };
    const post = (child: any) => convert({ id: "0:1", type: "FRAME", name: "Post", ...at(0, 0, 1920, 1080), fills: [], children: [child] });
    const under = (out: ReturnType<typeof convert>) => {
      const pic = out.layers.find((l) => String(l.fill).includes("{{raster:"))!, glass = out.layers.find((l) => l.bbl)!;
      expect(out.layers.indexOf(glass)).toBeLessThan(out.layers.indexOf(pic));
      expect(glass.pid).toBe(pic.pid); // they move together
      expect(out.layers.find((l) => l.id === pic.pid)?.type).toBe("group");
      expect(glass).toMatchObject({ x: 80, y: 170, w: 902, h: 618, op: 0.8, bbl: 69.1 });
      return glass;
    };
    // a vector: its outline
    expect(under(post({ id: "1:1", type: "VECTOR", name: "Panel", ...at(80, 170, 902, 618), ...geo, ...look }))).toMatchObject({ type: "path", d, fill: "none" });
    // the same in a group drawn only with vectors, rendered as one picture
    expect(under(post({ id: "1:0", type: "GROUP", name: "Panel", ...at(80, 170, 902, 618), children: [{ id: "1:1", type: "VECTOR", name: "Glass", ...at(80, 170, 902, 618), relativeTransform: [[1, 0, 0], [0, 1, 0]], ...geo, ...look }] }))).toMatchObject({ type: "path" });
    // a box with borders on some sides only: its corners
    expect(under(post({ id: "1:1", type: "RECTANGLE", name: "Panel", ...at(80, 170, 902, 618), ...look, rectangleCornerRadii: [0, 60, 60, 0], individualStrokeWeights: { top: 4, right: 4, bottom: 4, left: 0 } })))
      .toMatchObject({ type: "rect", r: 60, rs: [0, 60, 60, 0], fill: "transparent" });
  });

  it("keeps a background blur set on a group: glass with the outline of the group's shapes, under its content", () => {
    const d = "M0 0L902 0L902 618L0 618Z", geo = { fillGeometry: [{ path: d, windingRule: "NONZERO" }], strokeGeometry: [{ path: d, windingRule: "NONZERO" }] };
    const effects = [{ type: "DROP_SHADOW", visible: false, radius: 4 }, { type: "BACKGROUND_BLUR", visible: true, radius: 138.15 }];
    const grad = { type: "GRADIENT_LINEAR", gradientStops: [{ color: { r: 1, g: 1, b: 1, a: 0 }, position: 0 }, { color: { r: 1, g: 1, b: 1, a: 1 }, position: 1 }] };
    const inG = (x: number, y: number, w: number, h: number) => ({ ...at(80 + x, 170 + y, w, h), relativeTransform: [[1, 0, x], [0, 1, y]] });
    const panel = { id: "2:1", type: "VECTOR", name: "Panel", ...inG(0, 0, 902, 618), ...geo, fills: [grad], strokes: [grad], strokeWeight: 4.61, strokeAlign: "INSIDE", effects: [{ type: "DROP_SHADOW", visible: true, radius: 4, color: { r: 0, g: 0, b: 0, a: 0.2 } }] };
    const pill = { id: "2:2", type: "RECTANGLE", name: "Pill", ...inG(130, 70, 530, 130), cornerRadius: 60, fills: [solid(1, 1, 1)] };
    const post = (children: any[], extra: any = {}) => convert({ id: "0:1", type: "FRAME", name: "Post", ...at(0, 0, 1920, 1080), fills: [], children: [{ id: "1:1", type: "GROUP", name: "Card", ...at(80, 170, 902, 618), opacity: 0.8, effects, children, ...extra }] });
    const check = (out: ReturnType<typeof convert>) => {
      const glass = out.layers.filter((l) => l.bbl), pic = out.layers.find((l) => String(l.fill).includes("{{raster:"))!;
      expect(glass.length).toBe(1); // the pill lies inside the panel: frosted once
      expect(glass[0]).toMatchObject({ type: "path", d, x: 80, y: 170, w: 902, h: 618, bbl: 69.1 });
      expect(out.layers.indexOf(glass[0])).toBeLessThan(out.layers.indexOf(pic));
      return glass[0];
    };
    // with texts: the group stays, and carries its opacity
    const out = post([panel, pill, text("2:3", "Title", inG(60, 260, 780, 300))]), g = byName(out, "Card");
    expect(check(out)).toMatchObject({ pid: g.id, op: 1 });
    expect(g.op).toBe(0.8);
    // only vectors: one picture, the glass carries the opacity
    expect(check(post([panel]))).toMatchObject({ op: 0.8 });
    // a blend mode on the panel doesn't lose the blur
    expect(check(post([{ ...panel, blendMode: "OVERLAY" }, text("2:3", "Title", inG(60, 260, 780, 300))])).blend).toBeUndefined();
  });

  it("keeps a background blur set on a group: a glass layer with the outline of its mask, or of its shapes", () => {
    const box = at(80, 177, 902, 618), inside = { ...box, relativeTransform: [[1, 0, 0], [0, 1, 0]] }, d = "M60 0L842 0L902 60L902 618L0 618L0 60Z";
    const geo = { fillGeometry: [{ path: d, windingRule: "NONZERO" }] }, effects = [{ type: "DROP_SHADOW", visible: false }, { type: "BACKGROUND_BLUR", visible: true, radius: 138.15 }];
    const tint = { id: "2:2", type: "VECTOR", name: "Tint", ...inside, ...geo, fills: [solid(0, 0, 0, 0.3)] }, grain = { id: "2:3", type: "RECTANGLE", name: "Grain", ...inside, cornerRadius: 78, fills: [{ type: "IMAGE", imageRef: "x", scaleMode: "FILL" }] };
    const post = (children: any[]) => convert({ id: "0:1", type: "FRAME", name: "Post", ...at(0, 0, 1920, 1080), fills: [], children: [{ id: "1:1", type: "GROUP", name: "Panel", ...box, opacity: 0.8, effects, children }] });

    const out = post([{ id: "2:1", type: "VECTOR", name: "Shape", isMask: true, maskType: "ALPHA", ...inside, ...geo, fills: [solid(1, 1, 1)] }, tint, grain]);
    const g = byName(out, "Panel"), glass = out.layers.filter((l) => l.bbl);
    expect(g).toMatchObject({ type: "group", op: 0.8 });
    expect(glass).toHaveLength(1);
    expect(glass[0]).toMatchObject({ type: "path", pid: g.id, d, x: 80, y: 177, w: 902, h: 618, op: 1, bbl: 69.1, fill: "none" }); // the group fades it
    expect(out.layers.indexOf(glass[0])).toBe(out.layers.indexOf(g) + 1); // under the mask and all it masks

    const bare = post([grain, tint]).layers.filter((l) => l.bbl); // same box twice: frosted once
    expect(bare).toHaveLength(1);
    expect(bare[0]).toMatchObject({ type: "rect", r: 78 });
    // a group of vectors with effects, rendered by Figma
    const pic = post([tint]);
    expect(pic.rasters).toHaveLength(1);
    expect(pic.layers.filter((l) => l.bbl)).toMatchObject([{ type: "path", op: 0.8 }]);
  });

  it("adds no glass where Figma shows none: hidden blur, or a shape without fill", () => {
    const d = "M0 0L100 0L100 100L0 100Z", geo = { fillGeometry: [{ path: d, windingRule: "NONZERO" }] };
    const blur = (visible: boolean) => [{ type: "BACKGROUND_BLUR", visible, radius: 20 }], pic = { type: "IMAGE", imageRef: "x", scaleMode: "FILL" };
    for (const look of [{ fills: [pic], effects: blur(false) }, { fills: [], strokes: [solid(1, 1, 1)], strokeAlign: "OUTSIDE", effects: blur(true) }]) {
      const out = convert({ id: "0:1", type: "FRAME", name: "Post", ...at(0, 0, 500, 500), fills: [], children: [{ id: "1:1", type: "VECTOR", name: "V", ...at(0, 0, 100, 100), ...geo, ...look }] });
      expect(out.rasters.length).toBe(1);
      expect(out.layers.map((l) => l.type)).toEqual(["rect", "image"]);
    }
  });

  it("places a turned, blended background bigger than the frame at its full size (not squeezed into the frame)", () => {
    // Figma's render bounds stop at the frame; its render of the node doesn't
    const out = convert({
      id: "0:1", type: "FRAME", name: "Post", ...at(0, 0, 1080, 1350), fills: [solid(0, 0, 1)], children: [
        {
          id: "1:1", type: "INSTANCE", name: "BG 7", blendMode: "SCREEN", clipsContent: true, ...at(-178, -740, 2304, 2304, 30),
          absoluteBoundingBox: { x: -178, y: -740, width: 3147, height: 3147 }, absoluteRenderBounds: { x: 0, y: 0, width: 1080, height: 1350 },
          fills: [solid(0, 0, 0)], children: [{ id: "1:2", type: "RECTANGLE", name: "Photo", ...at(0, 0, 2304, 2304), fills: [{ type: "IMAGE", imageRef: "abc", scaleMode: "FILL" }] }],
        },
      ],
    });
    expect(byName(out, "BG 7")).toMatchObject({ type: "image", x: -178, y: -740, w: 3147, h: 3147, blend: "screen" });
    expect(out.rasters).toEqual([{ id: "1:1", w: 3147, h: 3147 }]);
    expect(out.warnings.some((w) => w.includes("blend mode"))).toBe(false); // one picture blends like the group
  });
});
