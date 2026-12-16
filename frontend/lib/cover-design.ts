import { COVER_ICONS } from "./cover-icons";
import { logoUrl } from "./cover-logos";

/**
 * The design laid over a generated cover, in the style of the blog's covers: white Montserrat capitals with a blurred
 * echo, a huge dark-red word behind the subject, a light italic line over a bold one, glass tiles with line icons. Drawn on a canvas rather than asked of the
 * image model: always sharp, spelled right, and editable without a new image.
 */
export type Layout = "left" | "top" | "split" | "statement";
/** A brand logo on the picture. id: one of cover-logos.ts, or a data URL (added by hand). x, y: its centre on the picture (0–1), once moved */
export type CoverLogo = { id: string; x?: number; y?: number };
/** logoStyle hero: large 3D logos, the subject itself; badge: small glass badges at the foot of the scene */
export type CoverDesign = { headline: string; sub: string; big: string; layout: Layout; icons: string[]; logos?: CoverLogo[]; logoStyle?: "hero" | "badge"; logoSize?: number; logoWhite?: boolean };
export const MAX_ICONS = 3;
export const MAX_LOGOS = 4;
const FONT = "Montserrat, Cairo, sans-serif";

export const isEmpty = (d: CoverDesign) => !d.headline.trim() && !d.sub.trim() && !d.big.trim() && !d.icons.length && !d.logos?.length;
/** "Image only" takes the words away, not the logos: they belong to the picture */
export const shown = (d: CoverDesign | null, text: boolean): CoverDesign | null => { const r = d && !text ? { ...d, headline: "", sub: "", big: "", icons: [], layout: "top" as const } : d; return r && !isEmpty(r) ? r : null; };
/** Where logo i of n stands until it is moved: one row, centred */
export const logoSpot = (i: number, n: number, style: "hero" | "badge" = "hero") => { const gap = style === "badge" ? 0.17 : n > 3 ? 0.165 : 0.2; return { x: 0.5 + (i - (n - 1) / 2) * gap, y: style === "badge" ? 0.8 : 0.55 }; };

/** Lines of `text` within maxW, at the largest size (from `size` down to `min`) that needs maxLines at most */
export function fitText(text: string, width: (s: string, size: number) => number, maxW: number, maxLines: number, size: number, min: number) {
  const words = text.trim().split(/\s+/).filter(Boolean); if (!words.length) return { lines: [] as string[], size };
  for (let z = size; ; z = Math.max(min, z * 0.94)) {
    const lines: string[] = [];
    for (const w of words) { const l = lines.at(-1); if (l != null && width(`${l} ${w}`, z) <= maxW) lines[lines.length - 1] = `${l} ${w}`; else lines.push(w); }
    if (z <= min || (lines.length <= maxLines && lines.every((l) => width(l, z) <= maxW))) return { lines, size: z };
  }
}

type Ctx = CanvasRenderingContext2D;
const font = (c: Ctx, size: number, weight = 700) => { c.font = `${weight} ${size}px ${FONT}`; };
const measure = (c: Ctx, weight = 700) => (s: string, size: number) => { font(c, size, weight); return c.measureText(s).width; };

/** White capitals with the motion-blur echo of the published covers (stacked copies: canvas blur is missing in Safari) */
function title(c: Ctx, s: string, x: number, y: number, size: number, echo: number) {
  font(c, size);
  for (let i = 10; i > 0; i--) { c.fillStyle = `rgba(255,255,255,${0.05 * (1 - i / 11)})`; c.fillText(s, x + echo * size * 0.045 * i, y); }
  c.save(); c.shadowColor = "rgba(0,0,0,.65)"; c.shadowBlur = size * 0.35; c.fillStyle = "#fff"; c.fillText(s, x, y); c.restore();
}
/** A huge word that reads as standing behind the subject: it only shows where the picture is darker than it */
function bigWord(c: Ctx, s: string, cx: number, cy: number, maxW: number, maxSize: number) {
  const size = Math.min(maxSize, (maxSize * maxW) / Math.max(1, measure(c)(s, maxSize)));
  c.save(); c.globalCompositeOperation = "lighten"; c.textAlign = "center"; c.textBaseline = "middle"; font(c, size);
  const g = c.createLinearGradient(0, cy - size / 2, 0, cy + size / 2); g.addColorStop(0, "#7d0912"); g.addColorStop(1, "#2c0206");
  c.fillStyle = g; c.fillText(s, cx, cy); c.restore();
}
function tile(c: Ctx, icon: string, x: number, y: number, s: number) {
  const d = COVER_ICONS[icon]; if (!d) return;
  c.save(); c.beginPath(); c.roundRect(x, y, s, s, s * 0.22);
  c.shadowColor = "rgba(255,26,40,.55)"; c.shadowBlur = s * 0.35; c.fillStyle = "rgba(18,3,6,.86)"; c.fill(); c.shadowBlur = 0;
  const g = c.createLinearGradient(x, y, x + s, y + s); g.addColorStop(0, "rgba(255,70,80,.34)"); g.addColorStop(0.55, "rgba(255,30,45,.05)"); g.addColorStop(1, "rgba(255,30,45,.16)"); c.fillStyle = g; c.fill();
  const b = c.createLinearGradient(x, y, x + s, y + s); b.addColorStop(0, "#ff5a64"); b.addColorStop(1, "rgba(200,10,30,.55)"); c.strokeStyle = b; c.lineWidth = Math.max(1, s * 0.018); c.stroke();
  const k = (s * 0.5) / 24; c.translate(x + s * 0.25, y + s * 0.25); c.scale(k, k);
  c.strokeStyle = "#fff"; c.lineWidth = 1.7; c.lineCap = "round"; c.lineJoin = "round"; c.shadowColor = "rgba(255,40,55,.9)"; c.shadowBlur = s * 0.12; c.stroke(new Path2D(d)); c.restore();
}
const images = new Map<string, Promise<HTMLImageElement>>();
/** Each picture is read once: logos are redrawn at every step of a drag */
function load(src: string) {
  let p = images.get(src);
  if (!p) { const i = new Image(); i.src = src; p = i.decode().then(() => i); p.catch(() => images.delete(src)); if (images.size > 40) images.clear(); images.set(src, p); }
  return p;
}
const canvasOf = (w: number, h: number) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const tint = (src: HTMLCanvasElement, color: string) => { const t = canvasOf(src.width, src.height), x = t.getContext("2d")!; x.drawImage(src, 0, 0); x.globalCompositeOperation = "source-in"; x.fillStyle = color; x.fillRect(0, 0, t.width, t.height); return t; };
/** The logo without its empty margins, so that all of them look the same size */
function trim(img: HTMLImageElement) {
  const r = (img.naturalWidth || 512) / (img.naturalHeight || 512), w = r >= 1 ? 512 : Math.round(512 * r), h = r >= 1 ? Math.round(512 / r) : 512, c = canvasOf(w, h), x = c.getContext("2d", { willReadFrequently: true })!; x.drawImage(img, 0, 0, w, h);
  const a = x.getImageData(0, 0, w, h).data; let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (a[(j * w + i) * 4 + 3] > 12) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; }
  if (x1 <= x0 || y1 <= y0) return c;
  const t = canvasOf(x1 - x0 + 1, y1 - y0 + 1); t.getContext("2d")!.drawImage(c, -x0, -y0); return t;
}
/** Size of a logo of width/height r: wide ones are lower, and none is wider than its place in the row */
export const logoBox = (r: number, s: number, maxW = Infinity) => { const h = r > 1 ? s / Math.pow(r, 0.62) : s, k = Math.min(1, maxW / (h * r)); return { w: h * r * k, h: h * k }; };
const sizeOf = (l: HTMLCanvasElement, s: number, maxW?: number) => logoBox(l.width / l.height, s, maxW);
/** A large logo with depth, a red glow and its reflection on the floor */
function heroLogo(c: Ctx, l: HTMLCanvasElement, cx: number, cy: number, s: number, maxW: number) {
  const { w, h } = sizeOf(l, s, maxW), x = cx - w / 2, y = cy - h / 2, depth = Math.round(s * 0.07), side = tint(l, "#4a060e"), edge = tint(l, "#160205");
  const body = canvasOf(w + depth * 2, h + depth * 2), b = body.getContext("2d")!;
  for (let i = depth; i > 0; i--) b.drawImage(i > depth * 0.45 ? edge : side, depth + i * 0.55, depth + i, w, h);
  b.drawImage(l, depth, depth, w, h);
  const face = canvasOf(w, h), f = face.getContext("2d")!; f.drawImage(l, 0, 0, w, h); f.globalCompositeOperation = "source-in"; // light from above on the front
  const g = f.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "rgba(255,255,255,.34)"); g.addColorStop(0.45, "rgba(255,255,255,0)"); g.addColorStop(1, "rgba(60,0,8,.36)"); f.fillStyle = g; f.fillRect(0, 0, w, h);
  b.drawImage(face, depth, depth);
  const mirror = canvasOf(body.width, body.height), m = mirror.getContext("2d")!; m.translate(0, body.height); m.scale(1, -1); m.drawImage(body, 0, 0); m.setTransform(1, 0, 0, 1, 0, 0); m.globalCompositeOperation = "destination-in";
  const fade = m.createLinearGradient(0, 0, 0, body.height * 0.55); fade.addColorStop(0, "rgba(0,0,0,.26)"); fade.addColorStop(1, "rgba(0,0,0,0)"); m.fillStyle = fade; m.fillRect(0, 0, body.width, body.height);
  c.drawImage(mirror, x - depth, y - depth + body.height - depth * 0.4);
  c.save(); c.shadowColor = "rgba(255,24,40,.75)"; c.shadowBlur = s * 0.24; c.drawImage(body, x - depth, y - depth); c.restore();
}
/** A round dark glass badge with a red neon rim, like the ones on the published covers */
function badgeLogo(c: Ctx, l: HTMLCanvasElement, cx: number, cy: number, s: number, _maxW: number) {
  c.save(); c.beginPath(); c.arc(cx, cy, s / 2, 0, Math.PI * 2); c.shadowColor = "rgba(255,26,40,.8)"; c.shadowBlur = s * 0.4; c.fillStyle = "rgba(12,3,5,.94)"; c.fill(); c.shadowBlur = 0;
  const g = c.createLinearGradient(cx, cy - s / 2, cx, cy + s / 2); g.addColorStop(0, "rgba(255,90,100,.3)"); g.addColorStop(0.5, "rgba(255,30,45,0)"); c.fillStyle = g; c.fill();
  c.strokeStyle = "#ff3a48"; c.lineWidth = Math.max(1.5, s * 0.028); c.stroke(); c.restore();
  const z = sizeOf(l, s * 0.5); c.drawImage(l, cx - z.w / 2, cy - z.h / 2, z.w, z.h);
}
/** Where the logos ended up on the canvas, to find the one under the pointer and to move it */
export type Placed = { logos: { x: number; y: number; s: number }[]; ox: number; oy: number; w: number; h: number };
const shade = (c: Ctx, W: number, H: number, x0: number, y0: number, x1: number, y1: number, stops: [number, number][]) => { const g = c.createLinearGradient(x0, y0, x1, y1); stops.forEach(([o, a]) => g.addColorStop(o, `rgba(4,2,3,${a})`)); c.fillStyle = g; c.fillRect(0, 0, W, H); };

/** Draws picture + design on the canvas, sized for the blog (1600 px wide) */
export async function drawCover(canvas: HTMLCanvasElement, src: string, d: CoverDesign, width = 1600): Promise<Placed> {
  const marks = (d.logos ?? []).slice(0, MAX_LOGOS), style = d.logoStyle ?? "hero";
  const [img, , , , ...art] = await Promise.all([load(src), document.fonts.load(`700 80px Montserrat`), document.fonts.load(`500 40px Montserrat`), document.fonts.load(`400 40px Montserrat`), ...marks.map((l) => load(logoUrl(l.id)).then(trim))].map((p) => Promise.resolve(p as any).catch(() => null)));
  if (!img?.naturalWidth) throw new Error("The image could not be read");
  const W = width, H = Math.round((W * img.naturalHeight) / img.naturalWidth), u = Math.min(W, H * 1.78), cv = document.createElement("canvas"); // drawn aside, then shown at once: no flicker while typing
  cv.width = W; cv.height = H; const c = cv.getContext("2d")!;
  const up = (s: string) => s.trim().toLocaleUpperCase(), head = up(d.headline), big = up(d.big), sub = d.sub.trim(), icons = d.icons.filter((i) => COVER_ICONS[i]).slice(0, MAX_ICONS), m = W * 0.065;
  c.textBaseline = "alphabetic"; c.fillStyle = "#040203"; c.fillRect(0, 0, W, H);
  const at: Placed = { logos: [], ox: 0, oy: 0, w: W, h: H };
  /** The logos stand on the picture, moved and scaled with it; the words go over them */
  const brands = (ox: number, oy: number, k = 1) => {
    Object.assign(at, { ox, oy, w: W * k, h: H * k });
    const base = style === "badge" ? 0.13 : marks.length === 1 ? 0.4 : marks.length > 3 ? 0.24 : 0.29, s = H * k * base * (d.logoSize ?? 1), n = marks.length;
    const room = n > 1 ? (logoSpot(1, n, style).x - logoSpot(0, n, style).x) * W * k * 0.82 * Math.max(1, d.logoSize ?? 1) : W * k * 0.5;
    at.logos = marks.map((l, i) => { const p = logoSpot(i, marks.length, style); return { x: ox + (l.x ?? p.x) * W * k, y: oy + (l.y ?? p.y) * H * k, s }; });
    at.logos.forEach((p, i) => { const a = art[i] as HTMLCanvasElement | null; if (a) (style === "badge" ? badgeLogo : heroLogo)(c, d.logoWhite ? tint(a, "#fff") : a, p.x, p.y, s, room); });
  };

  if (d.layout === "left") {
    const dx = W * 0.2; c.drawImage(img, dx, 0, W, H); // the subject is made in the middle: moved right, the words get the left
    c.fillStyle = "#040203"; c.fillRect(0, 0, dx + 1, H); shade(c, W, H, dx, 0, dx + W * 0.3, 0, [[0, 1], [0.35, 0.82], [1, 0]]);
    const t = fitText(head, measure(c), W * 0.43, big ? 2 : 3, u * 0.062, u * 0.03), lh = t.size * 1.16, th = t.lines.length * lh, ts = u * 0.07, subS = u * 0.0215;
    const s = fitText(sub, measure(c, 500), W * 0.4, 2, subS, subS * 0.8), sh = s.lines.length ? s.lines.length * s.size * 1.35 + t.size * 0.35 : 0, ih = icons.length ? ts + u * 0.032 : 0;
    let y = big ? H * 0.91 - th - sh - ih : (H - th - sh - ih) / 2;
    if (big) bigWord(c, big, W * 0.33, (y + H * 0.06) / 2, W * 0.54, Math.min(H * 0.6, (y - H * 0.06) * 1.3)); // in the space left above the title (capitals are 0.7 of their size high)
    brands(dx, 0);
    t.lines.forEach((l, i) => title(c, l, m + (t.lines.length > 1 && i % 2 ? t.size * 0.9 : 0), y + lh * i + t.size * 0.9, t.size, i % 2 ? 1 : -1)); y += th;
    if (s.lines.length) { font(c, s.size, 500); c.fillStyle = "rgba(255,255,255,.82)"; s.lines.forEach((l, i) => c.fillText(l, m, y + t.size * 0.35 + s.size * (1 + 1.35 * i))); y += sh; }
    icons.forEach((ic, i) => tile(c, ic, m + i * ts * 1.25, y + u * 0.032, ts));
  } else if (d.layout === "top") {
    const k = head ? 0.82 : 1, x0 = (W * (1 - k)) / 2, y0 = H * (1 - k); c.drawImage(img, x0, y0, W * k, H * k); // smaller and lower: the words keep the top for themselves
    if (head) {
      shade(c, W, H, 0, y0, 0, y0 + H * 0.16, [[0, 1], [1, 0]]); shade(c, W, H, x0, 0, x0 + W * 0.16, 0, [[0, 1], [1, 0]]); shade(c, W, H, W - x0, 0, W - x0 - W * 0.16, 0, [[0, 1], [1, 0]]);
    }
    if (big) bigWord(c, big, W / 2, H * 0.56, W * 0.86, H * 0.56);
    brands(x0, y0, k);
    const t = fitText(head, measure(c), W * 0.84, 1, u * 0.056, u * 0.026); c.textAlign = "center";
    let y = H * 0.075 + t.size * 0.8;
    t.lines.forEach((l) => { title(c, l, W / 2, y, t.size, 1); y += t.size * 1.15; });
    if (sub) { const s = fitText(sub, measure(c, 500), W * 0.8, 1, u * 0.021, u * 0.016); font(c, s.size, 500); c.fillStyle = "rgba(255,255,255,.82)"; c.fillText(s.lines.join(" "), W / 2, y - t.size * 0.35 + s.size * 0.6); }
    const ts = u * 0.082; // on both sides of the subject, like floating panels
    [[0.1, 0.46], [0.9 - ts / W, 0.36], [0.9 - ts / W, 0.62]].forEach(([x, yy], i) => icons[i] && tile(c, icons[i], W * x, H * yy, ts));
  } else if (d.layout === "statement") {
    const dx = W * 0.16; c.drawImage(img, dx, 0, W, H); c.fillStyle = "#040203"; c.fillRect(0, 0, dx + 1, H);
    shade(c, W, H, dx, 0, dx + W * 0.34, 0, [[0, 1], [0.4, 0.7], [1, 0]]); shade(c, W, H, 0, H * 0.55, 0, H, [[0, 0], [1, 0.45]]);
    if (big) bigWord(c, big, W * 0.36, H * 0.3, W * 0.6, H * 0.5);
    brands(dx, 0);
    const t = fitText(head, measure(c), W * 0.5, 2, u * 0.06, u * 0.03), s = fitText(up(d.sub), (x, z) => { c.font = `italic 400 ${z}px ${FONT}`; return c.measureText(x).width; }, W * 0.5, 1, t.size || u * 0.05, u * 0.024);
    const ts = u * 0.066, ih = icons.length ? ts + u * 0.032 : 0; let y = H * (big ? 0.88 : 0.66) - ih - (t.lines.length - 1) * t.size * 1.12; // the bold line's baseline
    if (s.lines.length) { c.font = `italic 400 ${s.size}px ${FONT}`; c.fillStyle = "rgba(255,255,255,.95)"; c.fillText(s.lines.join(" "), m, y - t.size * 1.05); }
    t.lines.forEach((l) => { title(c, l, m, y, t.size, 1); y += t.size * 1.12; });
    icons.forEach((ic, i) => tile(c, ic, m + i * ts * 1.25, y - t.size * 0.9 + u * 0.02, ts));
  } else {
    c.drawImage(img, 0, 0, W, H); shade(c, W, H, 0, 0, W, 0, [[0, 0.8], [0.32, 0.05], [0.68, 0.05], [1, 0.8]]);
    if (big) bigWord(c, big, W / 2, H * 0.46, W * 0.86, H * 0.6);
    brands(0, 0);
    const w = head.split(/\s+/), a = w.slice(0, Math.ceil(w.length / 2)).join(" "), b = w.slice(Math.ceil(w.length / 2)).join(" "), size = Math.min(...[a, b].filter(Boolean).map((x) => fitText(x, measure(c), W * 0.27, 1, u * 0.048, u * 0.02).size), u * 0.048);
    c.textAlign = "right"; if (a) title(c, a, W * 0.335, H * 0.36, size, -1); c.textAlign = "left"; if (b) title(c, b, W * 0.665, H * 0.52, size, 1);
    if (sub) { const s = fitText(sub, measure(c, 500), W * 0.8, 1, u * 0.021, u * 0.016); c.textAlign = "center"; shade(c, W, H, 0, H * 0.75, 0, H, [[0, 0], [1, 0.75]]); font(c, s.size, 500); c.fillStyle = "rgba(255,255,255,.86)"; c.fillText(s.lines.join(" "), W / 2, H * 0.93); }
    const ts = u * 0.07, spots = [[0.12, 0.62], [0.88 - ts / W, 0.66], [0.8 - ts / W, 0.2]]; icons.forEach((ic, i) => tile(c, ic, W * spots[i][0], H * spots[i][1], ts));
  }
  canvas.width = W; canvas.height = H; canvas.getContext("2d")!.drawImage(cv, 0, 0);
  return at;
}
