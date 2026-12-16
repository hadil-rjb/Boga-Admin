/**
 * A stage for brand logos, drawn by the app in the look of the published covers: near-black, a red neon halo, a wide
 * podium with a lit rim, a glossy floor. No image model: instant, free, and the podium is always where the logos stand.
 Without its podium it is a plain background for a title.
 */
export const STAGES = ["Halo", "Arches", "Skyline"] as const;
type Ctx = CanvasRenderingContext2D;
const radial = (c: Ctx, x: number, y: number, r: number, sx: number, sy: number, stops: [number, string][]) => { c.save(); c.translate(x, y); c.scale(sx, sy); const g = c.createRadialGradient(0, 0, 0, 0, 0, r); stops.forEach(([o, s]) => g.addColorStop(o, s)); c.fillStyle = g; c.fillRect(-r, -r, r * 2, r * 2); c.restore(); };
/** A neon tube: wide soft glow, then the bright line, then its white-hot core */
function neon(c: Ctx, path: () => void, w: number, power = 1) {
  c.save(); c.lineCap = "round";
  for (const [k, a] of [[9, 0.07], [5, 0.12], [2.6, 0.25]]) { c.beginPath(); path(); c.lineWidth = w * k; c.strokeStyle = `rgba(255,16,36,${a * power})`; c.stroke(); }
  c.shadowColor = `rgba(255,20,40,${0.9 * power})`; c.shadowBlur = w * 7; c.beginPath(); path(); c.lineWidth = w; c.strokeStyle = `rgba(255,44,58,${power})`; c.stroke(); c.shadowBlur = 0;
  c.beginPath(); path(); c.lineWidth = w * 0.35; c.strokeStyle = `rgba(255,190,190,${0.85 * power})`; c.stroke(); c.restore();
}
const rnd = (s: number) => () => (s = (s * 16807) % 2147483647) / 2147483647;

/** Everything above the floor line; drawn twice (the floor mirrors it) */
function back(c: Ctx, W: number, H: number, floor: number, kind: number) {
  const cx = W / 2, cy = H * 0.46;
  radial(c, cx, cy, H * 0.95, 1.25, 1, [[0, "rgba(190,8,26,.5)"], [0.35, "rgba(110,4,16,.32)"], [0.75, "rgba(40,2,8,.14)"], [1, "rgba(0,0,0,0)"]]);
  if (kind !== 1) {
    const r = rnd(kind === 2 ? 91 : 37); let x = -10; // a faint city far behind
    while (x < W) { const w = W * (0.014 + r() * 0.03), far = Math.abs(x + w / 2 - cx) / cx, h = H * (0.05 + r() * 0.13) * (kind === 2 ? 1.7 : 0.9) * (0.55 + far * 0.6); c.fillStyle = kind === 2 ? "rgba(10,2,4,.95)" : "rgba(12,2,5,.8)"; c.fillRect(x, floor - h, w, h); if (r() > 0.72) c.fillRect(x + w * 0.45, floor - h * 1.28, Math.max(1.5, w * 0.06), h * 0.3); x += w * (0.9 + r() * 0.25); }
  }
  if (kind === 0) { neon(c, () => c.arc(cx, cy, H * 0.39, 0, Math.PI * 2), H * 0.0065); neon(c, () => c.arc(cx, cy, H * 0.47, 0, Math.PI * 2), H * 0.002, 0.45); neon(c, () => c.arc(cx, cy, H * 0.31, 0, Math.PI * 2), H * 0.002, 0.35); }
  else if (kind === 1) [0.2, 0.31, 0.43].forEach((k, i) => neon(c, () => { const w = W * k, top = H * (0.3 - i * 0.1), rr = Math.min(w, H * 0.28); c.moveTo(cx - w, floor); c.lineTo(cx - w, top + rr); c.quadraticCurveTo(cx - w, top, cx - w + rr, top); c.lineTo(cx + w - rr, top); c.quadraticCurveTo(cx + w, top, cx + w, top + rr); c.lineTo(cx + w, floor); }, H * (0.0055 - i * 0.0013), 1 - i * 0.3));
  else { radial(c, cx, floor - H * 0.1, H * 0.6, 1.5, 0.5, [[0, "rgba(255,20,40,.3)"], [1, "rgba(255,20,40,0)"]]); neon(c, () => c.arc(cx, floor, H * 0.52, Math.PI, 0), H * 0.005); }
}

export function drawStage(canvas: HTMLCanvasElement, kind: number, podium = true, width = 1600, ratio = 16 / 9) {
  const W = width, H = Math.round(W / ratio), floor = H * 0.69, cx = W / 2; canvas.width = W; canvas.height = H; const c = canvas.getContext("2d")!;
  c.fillStyle = "#040203"; c.fillRect(0, 0, W, H);
  c.save(); c.beginPath(); c.rect(0, 0, W, floor); c.clip(); back(c, W, H, floor, kind); c.restore();
  c.save(); c.beginPath(); c.rect(0, floor, W, H - floor); c.clip(); c.translate(0, floor * 2); c.scale(1, -1); c.globalAlpha = 0.42; back(c, W, H, floor, kind); c.restore(); // the glossy floor
  let g = c.createLinearGradient(0, floor, 0, H); g.addColorStop(0, "rgba(4,2,3,.1)"); g.addColorStop(0.55, "rgba(4,2,3,.62)"); g.addColorStop(1, "rgba(4,2,3,.94)"); c.fillStyle = g; c.fillRect(0, floor, W, H - floor);
  g = c.createLinearGradient(0, 0, W, 0); g.addColorStop(0, "rgba(255,40,55,0)"); g.addColorStop(0.5, "rgba(255,60,72,.55)"); g.addColorStop(1, "rgba(255,40,55,0)"); c.fillStyle = g; c.fillRect(0, floor - 1, W, 2);

  if (podium) {
  const rx = W * 0.35, ry = H * 0.052, y = H * 0.74, th = H * 0.06; // the podium: its side, its top, its lit rims
  radial(c, cx, y + th * 1.5, rx * 1.15, 1, 0.2, [[0, "rgba(255,18,38,.6)"], [0.7, "rgba(200,8,26,.3)"], [1, "rgba(0,0,0,0)"]]);
  c.beginPath(); c.ellipse(cx, y + th, rx, ry, 0, 0, Math.PI); c.lineTo(cx - rx, y); c.ellipse(cx, y, rx, ry, 0, Math.PI, 0, true); c.closePath();
  g = c.createLinearGradient(cx - rx, 0, cx + rx, 0); g.addColorStop(0, "#050203"); g.addColorStop(0.2, "#2b070c"); g.addColorStop(0.5, "#12060a"); g.addColorStop(0.8, "#2b070c"); g.addColorStop(1, "#050203"); c.fillStyle = g; c.fill();
  c.beginPath(); c.ellipse(cx, y, rx, ry, 0, 0, Math.PI * 2); g = c.createLinearGradient(0, y - ry, 0, y + ry); g.addColorStop(0, "#2a080d"); g.addColorStop(1, "#0a0406"); c.fillStyle = g; c.fill();
  neon(c, () => c.ellipse(cx, y + th, rx * 1.004, ry, 0, 0.04, Math.PI - 0.04), H * 0.005); neon(c, () => c.ellipse(cx, y, rx, ry, 0, 0, Math.PI * 2), H * 0.0026, 0.75);
  }
  g = c.createRadialGradient(cx, H * 0.5, H * 0.45, cx, H * 0.5, W * 0.62); g.addColorStop(0, "rgba(3,1,2,0)"); g.addColorStop(1, "rgba(3,1,2,.9)"); c.fillStyle = g; c.fillRect(0, 0, W, H); // dark corners
}
