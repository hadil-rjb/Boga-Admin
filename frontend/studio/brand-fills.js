/* ============================================================
   Backgrounds made from a brand's colours (editor → Uploads): the gradients its design system lists first, then a few
   built from its palette. Plain CSS gradients, so they can be edited like any fill. Pure (tested in brand-fills.test.js).
   ============================================================ */
const HEX = /^#[0-9a-f]{6}$/i;
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export const mix = (a, b, k) => { const x = rgb(a), y = rgb(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, '0')).join(''); };
const lum = (h) => { const [r, g, b] = rgb(h); return (0.3 * r + 0.59 * g + 0.11 * b) / 255; };
const sat = (h) => { const c = rgb(h), m = Math.max(...c); return m ? (m - Math.min(...c)) / m : 0; };
/** A gradient that covers the page by itself: no see-through colour, at least two stops */
const solid = (g) => !/rgba?\([^)]*,\s*0?\.\d+\s*\)|rgba\([^)]*,\s*0\s*\)|transparent|#[0-9a-f]{8}\b/i.test(g) && (g.match(/#[0-9a-f]{3,6}\b|rgba?\(/gi) || []).length > 1;

/** → [{ name, css }], eight at most */
export function brandFills(b) {
  const ds = (b && b.designSystem && b.designSystem.colors) || {}, roles = (ds.roles || []).filter((r) => r && HEX.test(r.hex)), own = ((b && b.colors) || []).map((c) => String((c && c.hex) || '')).filter((h) => HEX.test(h)), all = [...own, ...roles.map((r) => r.hex)];
  if (!all.length) return [];
  const vivid = all.filter((h) => sat(h) > 0.45 && lum(h) > 0.12 && lum(h) < 0.85), main = vivid[0] || all[0], accent = [...roles.filter((r) => r.role === 'accent').map((r) => r.hex), ...vivid].find((h) => vivid.includes(h) && far(h, main)) || null;
  const darkest = [...all].sort((x, y) => lum(x) - lum(y))[0], dark = lum(darkest) < 0.16 ? darkest : mix(main, '#000000', 0.82), deep = mix(main, dark, 0.62), glow = (c, at) => `radial-gradient(circle at ${at}, ${c} 0%, ${mix(c, dark, 0.62)} 30%, ${dark} 68%)`;
  const listed = (ds.gradients || []).filter((g) => typeof g === 'string' && solid(g)).map((css, i) => ({ name: i ? `Brand gradient ${i + 1}` : 'Brand gradient', css }));
  const made = [
    ...(listed.length ? [] : [{ name: 'Brand color', css: `linear-gradient(160deg, ${main} 0%, ${deep} 100%)` }]),
    { name: 'Corner glow', css: glow(main, '85% 10%') }, ...(listed.length > 1 ? [] : [{ name: 'Low glow', css: glow(main, '50% 105%') }]),
    ...(accent ? [{ name: 'Accent glow', css: glow(accent, '12% 90%') }, { name: 'Two colors', css: `linear-gradient(135deg, ${main} 0%, ${mix(main, accent, 0.5)} 50%, ${accent} 100%)` }] : []),
    { name: 'Dark', css: `linear-gradient(160deg, ${dark} 0%, ${mix(dark, main, 0.22)} 100%)` }, { name: 'Light', css: `linear-gradient(160deg, #ffffff 0%, ${mix('#ffffff', main, 0.14)} 100%)` },
  ];
  const seen = new Set(); return [...listed, ...made].filter((x) => { const k = x.css.toLowerCase().replace(/\s+/g, ''); return !seen.has(k) && seen.add(k); }).slice(0, 8);
}
/** Different enough to be a second colour, not a shade of the first */
function far(a, b) { const x = rgb(a), y = rgb(b), hue = ([r, g, bl]) => { const m = Math.max(r, g, bl), n = m - Math.min(r, g, bl) || 1; return (m === r ? ((g - bl) / n + 6) % 6 : m === g ? (bl - r) / n + 2 : (r - g) / n + 4) * 60; }, d = Math.abs(hue(x) - hue(y)); return Math.min(d, 360 - d) > 28; }

/** The page with `css` as its background: the colour under everything. Any background put there before (brand, AI, a plain full-page shape) goes; the content stays */
export function withFill(layers, css, [W, H], make) {
  const L = layers.filter((l) => !l.bgOf && !l.aiBg), f = L[0];
  const plain = f && !f.pid && ['rect', 'shape'].includes(f.type) && f.x <= 1 && f.y <= 1 && f.x + f.w >= W - 1 && f.y + f.h >= H - 1 && !L.some((x) => x.pid === f.id);
  return [plain ? { ...f, fill: css, name: 'Background', locked: true } : make(W, H, css), ...L.slice(plain ? 1 : 0)];
}
