import sharp from "sharp";

/**
 * Objects without a background. Image models draw scenes, not transparent pictures: the object is asked on a plain grey
 * backdrop (cutoutPrompt), then that backdrop is taken away here. It is never quite even, so its colour is modelled from the
 * border of the picture; what it covers is found from the edges inwards, soft shadows included, then the holes. Edge pixels
 * mix both colours: their share of the object becomes their opacity, and the grey is taken out of them.
 */
export class NotPlain extends Error { constructor() { super("The AI didn't leave a plain background around it. Try again, or describe one simple object"); } }

export type Backdrop = { name: string; rgb: [number, number, number] };
const GREY: Backdrop = { name: "light grey", rgb: [214, 214, 214] };
const COLOURS: [RegExp, Backdrop][] = [
  [/\b(green|trees?|fir|pines?|plants?|lea(f|ves)|grass|emerald|jade|dollars?|banknotes?|cash|lime|olive|christmas|wreath)\b/i, { name: "bright green", rgb: [62, 207, 92] }],
  [/\b(blue|navy|sapphire|azure|denim|sky|ocean|water|teal|turquoise|cyan)\b/i, { name: "bright blue", rgb: [52, 110, 235] }],
  [/\b(pink|magenta|purple|violet|fuchsia|lilac)\b/i, { name: "bright pink", rgb: [236, 72, 180] }],
];
/** A backdrop the object doesn't look like: grey gives the cleanest edges, but silver, white or glass would melt into it */
export function backdropFor(subject: string): Backdrop {
  if (!/\b(silver|steel|chrome|metal(lic)?|iron|alumini?um|platinum|titanium|gr[ae]y|white|snow(y|flakes?)?|ice|icy|glass|crystals?|diamonds?|pearl|marble|stone|concrete|paper|porcelain|buildings?|skyscrapers?|statues? of liberty|columns?|clouds?)\b/i.test(subject)) return GREY;
  return (COLOURS.find(([has]) => !has.test(subject)) ?? COLOURS[2])[1];
}

/** A brand's look in words, without what would stay around the object once it is cut out */
export const objectLook = (look?: string) => (look ?? "").split(/[,;.]\s+|\.$/).filter(x => x.trim() && !/shadow|glow|backdrop|background|cut-?out|floor|surface|bokeh|spark|haze|smoke/i.test(x)).map(x => x.trim()).join(", ");
export const cutoutPrompt = (subject: string, on: Backdrop = backdropFor(subject)) => `${subject.trim().replace(/[.\s]+$/, "")}. Shown whole, alone and centred, with a wide margin all around, floating in front of a plain, seamless, perfectly even ${on.name} studio backdrop. Soft even light on the object, crisp edges, no shadow on the backdrop, no floor, no glow. Nothing else in the picture: no scene, no text.`;

/** Least squares on 1, x, y, x², y², xy: a backdrop's gentle gradient */
function surface(pts: number[][], val: number[]) {
  const n = 6, A = Array.from({ length: n }, () => new Array(n + 1).fill(0)); pts.forEach((p, k) => { for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) A[i][j] += p[i] * p[j]; A[i][n] += p[i] * val[k]; } });
  for (let i = 0; i < n; i++) { A[i][i] += 1e-6; let m = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[m][i])) m = r; [A[i], A[m]] = [A[m], A[i]]; for (let r = 0; r < n; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let c = i; c <= n; c++) A[r][c] -= f * A[i][c]; } }
  return A.map((r, i) => r[n] / r[i]);
}
const basis = (x: number, y: number) => [1, x, y, x * x, y * y, x * y];
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1] ?? 0; };

/** on: the backdrop that was asked for; null: any plain one. box: where the object was, as shares of the picture */
export async function cutOut(raw: Buffer, on: Backdrop | null = GREY, trim = true): Promise<{ buf: Buffer; width: number; height: number; box: { x: number; y: number; w: number; h: number }; source: { width: number; height: number } }> {
  const { data: px, info } = await sharp(raw, { failOn: "none" }).removeAlpha().toColourspace("srgb").resize({ width: 1536, height: 1536, fit: "inside", withoutEnlargement: true }).raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height, N = W * H, rim = Math.max(2, Math.round(Math.min(W, H) * 0.015));

  // the backdrop, from the border: what stands out there (an object that touches it) is left out, twice
  let pts: number[] = []; for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) if (x < rim || y < rim || x >= W - rim || y >= H - rim) pts.push(y * W + x);
  const total = pts.length; let fit: number[][] = [], noise = 0;
  const bgAt = (i: number, c: number) => { const x = (i % W) / W, y = Math.floor(i / W) / H, f = fit[c]; return f[0] + f[1] * x + f[2] * y + f[3] * x * x + f[4] * y * y + f[5] * x * y; };
  const off = (i: number) => Math.max(Math.abs(px[i * 3] - bgAt(i, 0)), Math.abs(px[i * 3 + 1] - bgAt(i, 1)), Math.abs(px[i * 3 + 2] - bgAt(i, 2)));
  const mid = [0, 1, 2].map((c) => median(pts.map((i) => px[i * 3 + c])));
  // the backdrop that was asked for, give or take (lighter, darker), not the object's own colour
  const plain = !on || on.name === GREY.name, hueOff = !on ? 0 : (() => { const n = (v: number[]) => { const m = v.reduce((a, b) => a + b, 0) / 3; return v.map((x) => x - m); }, a = n(mid), b = n(on.rgb), d = Math.hypot(...a) * Math.hypot(...b); return d ? 1 - a.reduce((t, x, i) => t + x * b[i], 0) / d : 1; })();
  if (on && (plain ? Math.max(...mid) - Math.min(...mid) > 45 || Math.min(...mid) < 100 : Math.max(...mid) - Math.min(...mid) < 50 || hueOff > 0.25)) throw new NotPlain();
  pts = pts.filter((i) => [0, 1, 2].every((c) => Math.abs(px[i * 3 + c] - mid[c]) < 48));
  for (let k = 0; k < 2; k++) { if (pts.length < total * 0.6) throw new NotPlain(); const B = pts.map((i) => basis((i % W) / W, Math.floor(i / W) / H)); fit = [0, 1, 2].map((c) => surface(B, pts.map((i) => px[i * 3 + c]))); const d = pts.map(off); noise = median(d); pts = pts.filter((_, j) => d[j] < Math.max(12, noise * 4)); }
  if (pts.length < total * 0.6 || noise > 14) throw new NotPlain();

  // from the edges inwards: the backdrop's colour, or a darker shade of it that changes slowly (a soft shadow)
  const near = Math.max(16, noise * 4 + 8), BG = 1, state = new Uint8Array(N), queue = new Int32Array(N); let head = 0, tail = 0;
  const shade = (i: number, from: number) => {
    let step = 0, k = 0, b = 0; for (let c = 0; c < 3; c++) { step = Math.max(step, Math.abs(px[i * 3 + c] - px[from * 3 + c])); k += px[i * 3 + c]; b += bgAt(i, c); } k /= b; if (step > 9 || k > 1.12 || k < 0.5) return false;
    for (let c = 0; c < 3; c++) if (Math.abs(px[i * 3 + c] - k * bgAt(i, c)) > 10) return false; return true;
  };
  const take = (i: number) => { state[i] = BG; queue[tail++] = i; };
  for (let x = 0; x < W; x++) for (const i of [x, (H - 1) * W + x]) if (!state[i] && off(i) < near) take(i);
  for (let y = 0; y < H; y++) for (const i of [y * W, y * W + W - 1]) if (!state[i] && off(i) < near) take(i);
  const around = (i: number) => { const x = i % W, o: number[] = []; if (x) o.push(i - 1); if (x < W - 1) o.push(i + 1); if (i >= W) o.push(i - W); if (i < N - W) o.push(i + W); return o; };
  while (head < tail) { const i = queue[head++]; for (const j of around(i)) if (!state[j] && (off(j) < near || shade(j, i))) take(j); }

  // pieces: holes that show the backdrop open up; specks go
  const seen = new Uint8Array(N), group = (start: number, ok: (i: number) => boolean) => { const g = [start]; seen[start] = 1; for (let h = 0; h < g.length; h++) for (const j of around(g[h])) if (!seen[j] && ok(j)) { seen[j] = 1; g.push(j); } return g; };
  const step = (g: number[], ok: (i: number) => boolean) => { // how far the colour jumps, three pixels past the edge
    let d = 0, n = 0; for (const i of g) { const x = i % W; for (const [k, room] of [[-1, x >= 3], [1, x < W - 3], [-W, i >= 3 * W], [W, i < N - 3 * W]] as [number, boolean][]) { if (!room || state[i + k] || ok(i + k)) continue; const j = i + 3 * k; d += Math.max(Math.abs(px[j * 3] - px[i * 3]), Math.abs(px[j * 3 + 1] - px[i * 3 + 1]), Math.abs(px[j * 3 + 2] - px[i * 3 + 2])); n++; } }
    return n ? d / n : 0;
  };
  // a hole ends abruptly; a grey that melts into others belongs to the object (silver, snow)
  const hole = (i: number) => !state[i] && off(i) < near * 1.3, holes: number[][] = [];
  for (let i = 0; i < N; i++) if (!seen[i] && hole(i)) { const g = group(i, hole); if (g.length >= 6 && step(g, hole) > 30) holes.push(g); }
  for (const g of holes) for (const j of g) state[j] = BG;
  seen.fill(0); let left = 0; for (let i = 0; i < N; i++) if (!state[i] && !seen[i]) { const g = group(i, (j) => !state[j]); if (g.length < Math.max(20, N * 0.0003)) for (const j of g) state[j] = BG; else left += g.length; }
  let touch = 0, edge = 0; for (let x = 0; x < W; x++) for (const i of [x, (H - 1) * W + x]) { edge++; if (!state[i]) touch++; } for (let y = 0; y < H; y++) for (const i of [y * W, y * W + W - 1]) { edge++; if (!state[i]) touch++; }
  if (left < N * 0.012 || left > N * 0.9 || touch > edge * 0.25) throw new NotPlain();

  // edges: how much of the object is in each pixel near the line, and its colour without the backdrop
  const out = Buffer.alloc(N * 4), R = 2, deep = new Uint8Array(N); let x0 = W, y0 = H, x1 = 0, y1 = 0;
  const isEdge = (i: number, r: number, what: number) => { const x = i % W, y = (i / W) | 0; for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < W && Y < H && (state[Y * W + X] === BG ? 1 : 0) === what) return true; } return false; };
  for (let i = 0; i < N; i++) deep[i] = !state[i] && !isEdge(i, R, 1) ? 1 : 0;
  for (let i = 0; i < N; i++) {
    let a = state[i] ? 0 : 1, col = [px[i * 3], px[i * 3 + 1], px[i * 3 + 2]];
    if (!deep[i] && (!state[i] || isEdge(i, 1, 0))) {
      const x = i % W, y = (i / W) | 0, F = [0, 0, 0]; let n = 0; for (let r = R + 1; r <= R + 3 && !n; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const j = Y * W + X; if (deep[j]) { F[0] += px[j * 3]; F[1] += px[j * 3 + 1]; F[2] += px[j * 3 + 2]; n++; } }
      if (n) {
        let up = 0, down = 0; for (let c = 0; c < 3; c++) { F[c] /= n; const b = bgAt(i, c); up += (px[i * 3 + c] - b) * (F[c] - b); down += (F[c] - b) ** 2; }
        if (down > 500) { a = Math.max(0, Math.min(1, up / down)); if (a > 0.94) a = 1; if (a < 0.06) { a = 0; col = [...F]; } if (a > 0 && a < 1) col = [0, 1, 2].map((c) => { const u = (px[i * 3 + c] - (1 - a) * bgAt(i, c)) / a, k = a < 0.5 ? 1 - a : 0.3; return Math.max(0, Math.min(255, u * (1 - k) + F[c] * k)); }); }
      }
    }
    if (a === 0 && !deep[i] && state[i] && col[0] === px[i * 3]) col = [128, 128, 128]; // unseen, but the backdrop's colour would bleed into the edges when the file is compressed
    if (!plain && a > 0) { // light from the backdrop on the object
      const [r, g, b] = col; if (on!.name.includes("green")) col[1] = Math.min(g, Math.max(r, b) + 8); else if (on!.name.includes("blue")) col[2] = Math.min(b, Math.max(r, g) + 8); else { const over = Math.min(r, b) - g - 8; if (over > 0) { col[0] = r - over; col[2] = b - over; } }
    }
    const al = Math.round(a * 255); out[i * 4] = col[0]; out[i * 4 + 1] = col[1]; out[i * 4 + 2] = col[2]; out[i * 4 + 3] = al; if (al > 12) { const x = i % W, y = (i / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  const pad = 4, l = trim ? Math.max(0, x0 - pad) : 0, t = trim ? Math.max(0, y0 - pad) : 0, w = trim ? Math.min(W, x1 + pad + 1) - l : W, h = trim ? Math.min(H, y1 + pad + 1) - t : H;
  return { buf: await sharp(out, { raw: { width: W, height: H, channels: 4 } }).extract({ left: l, top: t, width: w, height: h }).webp({ quality: 92, alphaQuality: 100, smartSubsample: true }).toBuffer(), width: w, height: h, box: { x: l / W, y: t / H, w: w / W, h: h / H }, source: { width: W, height: H } };
}
