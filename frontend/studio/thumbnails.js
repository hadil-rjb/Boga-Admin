/* ============================================================
   Thumbnails from titles, pure (no DOM; thumbnails-ui.js draws the window): the pasted titles, what a layout is made of,
   a page built from layout + title + picture (so every change is a rebuild), and the queue that makes the pictures.
   ============================================================ */
import { PICTURE, pictureOf } from './ai-image.js';

export const CATEGORY = 'Thumbnails', RATIO = '1280x720', MAX_TITLES = 10;
const AT_ONCE = 3, MAX_LINES = 3, MIN_SIZE = 0.7;

const MARK = /^\s*(?:[•*]\s*|[-–]\s+|[\d٠-٩]{1,2}(?:[.)]\s*(?![\d٠-٩])|\s*[-–]\s+))/, INVISIBLE = /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
/** One title per line, without list marks, blank lines and repeats. rest: the titles past the 10 taken, extra: how many */
export function parseTitles(text) {
  const all = [...new Set(String(text || '').split('\n').map((l) => l.replace(INVISIBLE, '').replace(MARK, '').replace(/\s+/g, ' ').trim().slice(0, 160)).filter((l) => l.length > 2))];
  const rest = all.slice(MAX_TITLES); return { titles: all.slice(0, MAX_TITLES), rest, extra: rest.length };
}

/* ---------- layouts: which layer is the title (role 'title'), the background ('thumb-bg') and the box ('thumb-box') ---------- */
const ROLE = { title: 'title', bg: 'thumb-bg', box: 'thumb-box' };
const plain = (l) => String(l.text || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const overlap = (l, [W, H]) => Math.max(0, Math.min(W, l.x + l.w) - Math.max(0, l.x)) * Math.max(0, Math.min(H, l.y + l.h) - Math.max(0, l.y));
const fillsPage = (l, size) => overlap(l, size) >= size[0] * size[1] * 0.9;
const texts = (layers) => layers.filter((l) => l.type === 'text' && !l.hidden && plain(l));
/** Layers a person may choose for each role */
export const choices = (layers) => ({ title: texts(layers), bg: layers.filter((l) => !l.hidden && pictureOf(l)), box: layers.filter((l) => !l.hidden && !['text', 'group'].includes(l.type) && !l.icon && !l.mask && !pictureOf(l)) });

export function detectRoles(layers, size) {
  const c = choices(layers), title = [...c.title].sort((a, b) => plain(b).length - plain(a).length)[0] || null;
  const bg = c.bg.find((l) => fillsPage(l, size)) || null, seen = (l) => l.bbl > 0 || (l.fill && !/^(transparent|none)$/.test(l.fill));
  const cx = title && title.x + title.w / 2, cy = title && title.y + title.h / 2;
  const box = title && c.box.filter((l) => seen(l) && !fillsPage(l, size) && l.x <= cx && l.x + l.w >= cx && l.y <= cy && l.y + l.h >= cy && l.w >= title.w * 0.9 && l.h >= title.h * 0.9).sort((a, b) => a.w * a.h - b.w * b.h)[0];
  return { title: title && title.id, bg: bg && bg.id, box: box ? box.id : null };
}
export function withRoles(layers, ids) {
  const mine = Object.values(ROLE);
  return layers.map((l) => { const k = Object.keys(ROLE).find((x) => ids[x] === l.id), n = { ...l }; if (k) n.role = ROLE[k]; else if (mine.includes(n.role)) delete n.role; return n; });
}
export const rolesOf = (layers) => Object.fromEntries(Object.entries(ROLE).map(([k, r]) => [k, (layers.find((l) => l.role === r) || {}).id || null]));
export function missing(layers) { const r = rolesOf(layers); return [...(r.title ? [] : ['title']), ...(r.bg ? [] : ['background picture'])]; }
/** The presenter's name, from the name tag: the first short text that isn't the title */
export function presenterName(layers, titleId) { const l = texts(layers).find((x) => x.id !== titleId && plain(x).length <= 40); return l ? plain(l) : ''; }

/* ---------- a page ---------- */
/** The engine remembers each container's last box to move its content along: forgotten, or a new box would move it twice */
const forget = (l) => { ['_x', '_y', '_w', '_h'].forEach((k) => delete l[k]); return l; };
/** What the engine's fitPage leaves at the old size when a page is scaled by k: mixed text sizes, and pictures placed in px (a crop) */
export function rescale(layers, k) {
  const r = (n) => Math.round(n * k * 100) / 100;
  return layers.map((l) => {
    const n = forget({ ...l });
    if (Array.isArray(n.runs)) n.runs = n.runs.map((x) => ({ ...x, ...(x.size ? { size: r(x.size) } : {}), ...(x.ls ? { ls: r(x.ls) } : {}) }));
    if (typeof n.fill === 'string') n.fill = n.fill.replace(/url\([^)]*\)|(-?\d+(?:\.\d+)?)px/g, (m, v) => (v == null ? m : `${r(+v)}px`));
    return n;
  });
}
/**
 * The title in its box: its top stays, its size too up to 3 lines, then it shrinks (to 70%). The box follows its height.
 * measure(layer) → the height of its text. In an auto layout frame the engine sizes the box (syncTree). `text`: a new title.
 */
export function fitTitle(layers, measure, size, text) {
  const H = size[1];
  const r = rolesOf(layers), t0 = layers.find((l) => l.id === r.title); if (!t0) return { layers, ok: false };
  const h0 = Math.min(t0.h, measure(t0)), t = { ...t0 }, lh = t.lh || 1.2, min = Math.ceil((t0.size || 40) * MIN_SIZE); // a text box taller than its text: the empty part doesn't count
  if (text != null) { t.text = text; delete t.rt; delete t.runs; if (/[֐-ࣿ]/.test(text)) t.dir = 'rtl'; else delete t.dir; }
  if (t.va === 'middle') t.y += (t0.h - h0) / 2; else if (t.va === 'bottom') t.y += t0.h - h0; // where its first line is drawn
  t.size = t0.size || 40; const lines = () => Math.round(measure(t) / (t.size * lh));
  while (lines() > MAX_LINES && t.size > min) t.size--;
  t.h = measure(t);
  const box = layers.find((l) => l.id === r.box), par = layers.find((l) => l.id === t.pid), auto = par && par.al, grow = t.h - h0, near = (a, b) => Math.abs(a - b) <= 2;
  const same = (l) => box && !auto && l.type !== 'text' && !pictureOf(l) && near(l.x, box.x) && near(l.y, box.y) && near(l.w, box.w) && near(l.h, box.h);
  const out = layers.map((l) => (l === t0 ? t : auto && l === par && !fillsPage(l, size) ? { ...l, al: { ...l.al, hh: true } } : same(l) ? { ...l, h: Math.max(1, l.h + grow) } : l)), end = box && !auto ? box.y + box.h + grow : t.y + t.h;
  return { layers: out, ok: lines() <= MAX_LINES && end <= H };
}
/** layout: a template ({ bg, layers }) with its roles. url null: the layout's own picture stays. sync(page): the engine's auto layout */
export function buildThumb(layout, { title, url }, measure, size, sync) {
  let layers = JSON.parse(JSON.stringify(layout.layers)).map(forget); const bg = layers.find((l) => l.role === ROLE.bg);
  if (bg && url) {
    Object.assign(bg, { x: 0, y: 0, w: size[0], h: size[1], fill: shades(String(bg.fill), `url(${url}) center/cover no-repeat`) });
    delete bg.rot;
  }
  const fit = fitTitle(layers, measure, size, title); layers = fit.layers;
  const page = { bg: layout.bg || '#0b1220', layers }; if (sync) sync(page);
  const inside = page.layers.every((l) => ![ROLE.title, ROLE.box].includes(l.role) || l.y + l.h <= size[1] + 1);
  return { page, ok: fit.ok && inside };
}
/** The fills of a layer with its picture replaced; a shade drawn over it stays */
function shades(fill, picture) {
  const parts = []; let depth = 0, from = 0;
  [...fill].forEach((c, i) => { if (c === '(') depth++; else if (c === ')') depth--; else if (c === ',' && !depth) { parts.push(fill.slice(from, i).trim()); from = i + 1; } });
  parts.push(fill.slice(from).trim());
  return parts.map((p) => (PICTURE.test(p) ? picture : p)).join(', ');
}

/* ---------- the pictures: every title's option A first, then the B's ---------- */
let seq = 0;
/** scenes(titles, avoid) → [[a, b]]; makePicture(scene) → { url }. items change in place, then onChange() */
export function createRun({ titles, presenter, scenes, makePicture, onChange }) {
  const items = titles.map((title) => ({ id: 'th' + ++seq, title, presenter, pick: 0, options: [0, 1].map(() => ({ state: 'wait', url: null, error: '' })) }));
  const inner = new Map(items.map((it) => [it.id, { picked: false, forTitle: [it.title, it.title], scene: [null, null], turn: [0, 0] }])), queue = []; let busy = 0, stopped = false;
  const find = (id) => items.find((x) => x.id === id);
  const changed = () => { items.forEach((it) => { if (!inner.get(it.id).picked && it.options[0].state === 'error' && it.options[1].state === 'done') it.pick = 1; }); onChange(); };
  /** A failure leaves the picture that was there */
  const failed = (it, i, e) => Object.assign(it.options[i], { state: it.options[i].url ? 'done' : 'error', error: (e && e.message) || 'This image could not be made' });
  function pump() {
    while (!stopped && busy < AT_ONCE && queue.length) {
      const { it, i, turn } = queue.shift(), me = inner.get(it.id); if (me.turn[i] !== turn) continue;
      busy++; it.options[i].state = 'busy';
      Promise.resolve().then(() => makePicture(me.scene[i])).then((p) => { if (me.turn[i] === turn) Object.assign(it.options[i], { state: 'done', url: p.url, error: '' }); }, (e) => { if (me.turn[i] === turn) failed(it, i, e); })
        .then(() => { busy--; if (stopped) return; pump(); changed(); });
    }
  }
  const add = (it, i) => queue.push({ it, i, turn: inner.get(it.id).turn[i] });
  return {
    items,
    async start() {
      const turns = items.map((it) => [...inner.get(it.id).turn]);
      const mine = (n, i) => inner.get(items[n].id).turn[i] === turns[n][i];
      try { const s = await scenes(items.map((it) => it.title), []); items.forEach((it, n) => { inner.get(it.id).scene = [...s[n]]; }); [0, 1].forEach((i) => items.forEach((it, n) => { if (mine(n, i)) add(it, i); })); } catch (e) { items.forEach((it, n) => [0, 1].forEach((i) => { if (mine(n, i)) failed(it, i, e); })); }
      if (stopped) return; pump(); changed();
    },
    /** Another picture for one option: a new scene when this one was drawn (or the title changed), else the same again */
    async retry(id, i) {
      const it = find(id); if (!it || it.options[i].state === 'busy' || it.options[i].state === 'wait') return;
      const me = inner.get(id), turn = ++me.turn[i], again = me.scene[i] && !it.options[i].url && me.forTitle[i] === it.title;
      Object.assign(it.options[i], { state: 'wait', error: '' }); changed();
      if (!again) {
        const title = it.title;
        try { const s = await scenes([title], me.scene.filter(Boolean)); if (me.turn[i] !== turn) return; me.scene[i] = s[0][i]; me.forTitle[i] = title; } catch (e) { if (me.turn[i] === turn) { failed(it, i, e); changed(); } return; }
      }
      add(it, i); pump(); changed();
    },
    /** The person's own picture */
    setPicture(id, i, url) { const it = find(id); if (!it) return; inner.get(id).turn[i]++; Object.assign(it.options[i], { state: 'done', url, error: '' }); changed(); },
    set(id, p) { const it = find(id); if (!it) return; if (p.pick != null) inner.get(id).picked = true; Object.assign(it, p); changed(); },
    stop() { stopped = true; queue.length = 0; },
  };
}
