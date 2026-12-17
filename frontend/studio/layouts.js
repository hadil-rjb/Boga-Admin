/* ============================================================
   Layouts (pure, no DOM; layouts-ui.js draws the window): a brand template whose changing parts are marked on its layers, a
   page built from layout + row (so every change is a rebuild), and the queue that makes the pictures.
   Marks on a layer: fld, the field's name; fk, 'text' | 'ai' (a picture made for each design) | 'own' (uploaded for each);
   fbox, the names of the text fields whose box it is (it follows their height); fvn, on one layer: the first version's name.
   ============================================================ */
import { PICTURE, pictureOf } from './ai-image.js';

export const THUMBS = 'Thumbnails', LIMIT = { text: 8, picture: 4 }, MAX_ROWS = { ai: 10, text: 30 };
const AT_ONCE = 3, MAX_LINES = 3, MIN_SIZE = 0.7;
const ARABIC = /[֐-ࣿ]/;

/* ---------- geometry ---------- */
const plain = (l) => String(l.text || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const overlap = (l, [W, H]) => Math.max(0, Math.min(W, l.x + l.w) - Math.max(0, l.x)) * Math.max(0, Math.min(H, l.y + l.h) - Math.max(0, l.y));
const fillsPage = (l, size) => overlap(l, size) >= size[0] * size[1] * 0.9;
export const coversPage = fillsPage, hasArabic = (t) => ARABIC.test(String(t || ''));
const isText = (l) => l.type === 'text' && !l.hidden && !!plain(l);
const isShape = (l) => !l.hidden && !['text', 'group'].includes(l.type) && !l.icon && !l.mask && !pictureOf(l);
const drawn = (l) => l.bbl > 0 || (l.fill && !/^(transparent|none)$/.test(l.fill));
/** The box a text sits in: the smallest visible shape around it, not the page's own background */
function boxOf(layers, t, size) {
  const cx = t.x + t.w / 2, cy = t.y + t.h / 2;
  const b = layers.filter((l) => isShape(l) && drawn(l) && !fillsPage(l, size) && l.x <= cx && l.x + l.w >= cx && l.y <= cy && l.y + l.h >= cy && l.w >= t.w * 0.9 && l.h >= t.h * 0.9).sort((a, c) => a.w * a.h - c.w * c.h)[0];
  return b ? b.id : null;
}
/** The shapes a person may choose as a text's box */
export const boxesFor = (layers) => layers.filter((l) => isShape(l) && drawn(l));

/* ---------- fields ---------- */
/** The biggest text first, the other texts from top to bottom, then the pictures */
function inOrder(fields, layers) {
  const L = new Map(layers.map((l) => [l.id, l])), at = (f) => L.get(f.layer), texts = fields.filter((f) => f.kind === 'text'), main = [...texts].sort((a, b) => (at(b).size || 0) - (at(a).size || 0) || at(a).y - at(b).y)[0];
  return [...(main ? [main] : []), ...texts.filter((f) => f !== main).sort((a, b) => at(a).y - at(b).y || at(a).x - at(b).x), ...fields.filter((f) => f.kind !== 'text')];
}
/** → [{ name, kind, layer, box }]. Thumbnail layouts made before fields existed are read by their roles */
export function fieldsOf(layers) {
  const L = layers || [], box = (n) => (L.find((l) => (l.fbox || []).includes(n)) || {}).id || null, marked = L.filter((l) => l.fld);
  if (marked.length) return inOrder(marked.map((l) => ({ name: l.fld, kind: l.fk || (l.type === 'text' ? 'text' : 'own'), layer: l.id, box: box(l.fld) })), L);
  const by = (r) => L.find((l) => l.role === r), bg = by('thumb-bg'), t = by('title'), b = by('thumb-box');
  return bg && t ? [{ name: 'Title', kind: 'text', layer: t.id, box: b ? b.id : null }, { name: 'Background', kind: 'ai', layer: bg.id, box: null }] : [];
}
export function withFields(layers, fields) {
  return layers.map((l) => {
    const { fld, fk, fbox, ...n } = l, f = fields.find((x) => x.layer === l.id), boxes = fields.filter((x) => x.box === l.id).map((x) => x.name);
    if (/^thumb-/.test(n.role || '')) delete n.role;
    return { ...n, ...(f ? { fld: f.name.trim(), fk: f.kind } : {}), ...(boxes.length ? { fbox: boxes.map((x) => x.trim()) } : {}) };
  });
}
/** Layer names that say what a layer is for; any other is often its first words, or Figma's */
const PART = /^(sub ?)?(head(line|er|ing)?|title|line|body|summary|caption|quote|author|date|time|cta|button|kicker|tag ?line|eyebrow|price|name|role|counter|description|intro|text body|supporting (line|text)|stat|number|label|location|city|event)( \d)?$/i, PIC = /^(photo|picture|portrait|avatar|product|logo|cover|flag|illustration)( \d)?$/i, LEGAL = /disclaimer|risk|legal|copyright/i;
/** A background that is decoration (a texture, a glow, a layer rendered by Figma), not a photo someone would replace */
const DECOR = /^bg ?\d*\b|texture|pattern|gradient|noise|grain|glow|light|flare|blur|wave|backdrop/i, stretched = (l) => /center\/100% 100%/.test(String(l.fill));
/** What a text is for, from its place around the main one */
function roleOf(l, main, layers, [W, H]) {
  const b = layers.find((x) => x.id === boxOf(layers, l, [W, H])), above = l.y + l.h / 2 < main.y, pill = b && b.h < H * 0.12 && !(b.y <= main.y && b.y + b.h >= main.y + main.h);
  if (pill) return above ? 'Label' : 'Button'; if (above) return 'Intro'; return l.y + l.h / 2 < main.y + main.h ? '' : plain(l).length > 110 ? 'Body' : 'Subtitle';
}
/** Everything that could change, with a name; `on`: the layout's own choices, or a first suggestion */
export function candidates(layers, size) {
  const saved = fieldsOf(layers), texts = layers.filter(isText), pics = layers.filter((l) => !l.hidden && !l.mask && pictureOf(l)), bg = pics.find((l) => fillsPage(l, size));
  const own = (l) => { const n = String(l.name || '').trim(); return l.type === 'text' ? (n.length <= 24 && PART.test(n) ? n : '') : PIC.test(n) && n.length <= 24 ? n[0].toUpperCase() + n.slice(1) : ''; };
  const list = inOrder([...texts.map((l) => ({ kind: 'text', layer: l.id, box: boxOf(layers, l, size) })), ...pics.map((l) => ({ kind: l === bg ? 'ai' : 'own', layer: l.id, box: null }))], layers), used = new Set(saved.map((f) => f.name.toLowerCase())); let nt = 0, np = 0; const head = layers.find((l) => list[0] && l.id === list[0].layer);
  return list.map((c, i) => {
    const f = saved.find((x) => x.layer === c.layer), l = layers.find((x) => x.id === c.layer); if (c.kind === 'text') nt++; else if (l !== bg) np++;
    if (f) return { ...f, on: true };
    let name = c.kind === 'text' ? (i ? own(l) || roleOf(l, head, layers, size) || `Text ${nt}` : 'Title') : l === bg ? 'Background' : own(l) || (np > 1 ? `Photo ${np}` : 'Photo'); const base = name; for (let k = 2; used.has(name.toLowerCase()); k++) name = `${base} ${k}`; used.add(name.toLowerCase());
    const words = plain(l), fixed = words.split(' ').length < 3 || (words.length <= 24 && roleOf(l, head, layers, size) === 'Label') || (l.size || 40) < Math.min(...size) * 0.017 || /@|www\.|https?:|\.(com|net|org|ae|io)\b/i.test(words) || l.role === 'risk' || LEGAL.test(l.name || '');
    return { ...c, name, on: saved.length ? false : c.kind === 'text' ? !i || (!fixed && nt <= LIMIT.text) : l === bg && !DECOR.test(l.name || '') && !stretched(l) && pics.filter((x) => fillsPage(x, size)).length === 1 };
  });
}
export function problems(fields) {
  const t = fields.filter((f) => f.kind === 'text'), p = fields.filter((f) => f.kind !== 'text'), names = fields.map((f) => f.name.trim().toLowerCase()), twice = fields.find((f, i) => names.indexOf(names[i]) !== i);
  return [!t.length && 'Tick at least one text that changes', names.includes('') && 'Every field needs a name', twice && twice.name.trim() && `Two fields are called “${twice.name.trim()}”`, names.includes('version') && '“Version” is taken: choose another name',
    p.filter((f) => f.kind === 'ai').length > 1 && 'Only one picture can be made by AI', t.length > LIMIT.text && `A layout takes ${LIMIT.text} texts at most`, p.length > LIMIT.picture && `A layout takes ${LIMIT.picture} pictures at most`].filter(Boolean);
}
/** The fields of one page marked on another version of it: the layer of the same name, else the one at the same place in the order */
export function transfer(from, to) {
  const kind = (L, text) => (text ? L.filter(isText) : L.filter((l) => !l.hidden && pictureOf(l))), taken = new Set(), name = (l) => String((l && l.name) || '').trim().toLowerCase(), out = [];
  const pairs = fieldsOf(from).map((f) => { const src = from.find((l) => l.id === f.layer), A = kind(from, f.kind === 'text'), B = kind(to, f.kind === 'text'), twin = B.filter((l) => name(l) && name(l) === name(src))[A.filter((l) => name(l) === name(src)).indexOf(src)]; if (twin) taken.add(twin.id); return { f, A, B, src, l: twin }; });
  pairs.forEach(({ f, A, B, src, l }) => {
    const x = l || (A.length === B.length ? B[A.indexOf(src)] : null); if (!x || (!l && taken.has(x.id))) return; taken.add(x.id);
    const fb = from.find((y) => y.id === f.box), twin = fb && to.find((y) => isShape(y) && name(y) && name(y) === name(fb)), i = fb ? boxesFor(from).indexOf(fb) : -1;
    out.push({ ...f, layer: x.id, box: fb ? (twin || boxesFor(to)[i] || {}).id || null : null });
  });
  return withFields(to, out);
}

const COLORS = /^(light|dark|gray|black|white|red|orange|yellow|green|cyan|blue|purple|pink|gold|silver)( \d+)?$/i;
/** What tells a layout's versions apart, as the name of their column: the presenter, a label, the color, the language */
function axisOf(versions) {
  if (versions.length < 2) return 'Version'; const low = (s) => String(s || '').trim().toLowerCase(), names = versions.map((v) => v.raw);
  if (versions.every((v) => v.layers.some((l) => isText(l) && !l.fld && low(plain(l)) === low(v.raw)))) return versions.some((v) => v.layers.some((l) => pictureOf(l) && l.h > v.layers.reduce((n, x) => (x.type === 'rect' ? Math.max(n, x.h) : n), 0) * 0.6 && !l.fld)) ? 'Presenter' : 'Label';
  return names.every((n) => COLORS.test(n)) ? 'Color' : names.every((n) => /^(english|arabic)$/i.test(n)) ? 'Language' : 'Version';
}
/** A brand's layouts: its templates with fields. Those filed under "Thumbnails" are one layout, each a version (a presenter) */
export function layoutsIn(brand) {
  const of = (t, v, name) => ({ raw: v ? v.name : ((t.layers || []).find((l) => l.fvn) || {}).fvn || t.name, id: `${t.id}:${v ? v.id : ''}`, tid: t.id, vid: v ? v.id : '', name, ratio: (v && v.ratio) || t.ratio, bg: (v || t).bg, layers: (v || t).layers || [] }), out = []; let th = null;
  ((brand && brand.templates) || []).forEach((t) => {
    if (t.live) return; const fields = fieldsOf(t.layers), vs = (t.versions || []).filter((v) => !v.live && fieldsOf(v.layers).length);
    if (!fields.length) return;
    if (t.category === THUMBS) { if (!th) out.push((th = { id: 'thumbs', name: THUMBS, ratio: t.ratio, fields, versions: [] })); th.versions.push(of(t, null, t.name), ...vs.map((v) => of(t, v, `${t.name} · ${v.name}`))); return; }
    out.push({ id: t.id, name: t.name, ratio: t.ratio, fields, versions: [of(t, null, vs.length ? ((t.layers.find((l) => l.fvn) || {}).fvn || 'Original') : t.name), ...vs.map((v) => of(t, v, v.name))] });
  });
  // a version may have fields of its own: they get a column too
  out.forEach((l) => { const all = new Map(); l.versions.forEach((v) => fieldsOf(v.layers).forEach((f) => { if (!all.has(f.name)) all.set(f.name, f); })); const list = [...all.values()]; l.fields = [...list.filter((f) => f.kind === 'text'), ...list.filter((f) => f.kind !== 'text')]; l.axis = axisOf(l.versions); });
  return out;
}
export const lacking = (layout, version) => { const has = new Set(fieldsOf(version.layers).map((f) => f.name)); return layout.fields.filter((f) => !has.has(f.name)).map((f) => f.name); };
export const hasAi = (layout) => layout.fields.some((f) => f.kind === 'ai');
/** The words of a row, the main text first */
export const wordsOf = (values) => Object.values(values).map((v) => String(v || '').replace(/\s+/g, ' ').trim()).filter(Boolean).join('. ').slice(0, 300);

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
/** The fills of a layer with its picture replaced, fitted as it was; a shade drawn over it stays */
function swapPicture(fill, url) {
  const parts = []; let depth = 0, from = 0;
  [...fill].forEach((c, i) => { if (c === '(') depth++; else if (c === ')') depth--; else if (c === ',' && !depth) { parts.push(fill.slice(from, i).trim()); from = i + 1; } });
  parts.push(fill.slice(from).trim());
  return parts.map((p) => (PICTURE.test(p) ? `url(${url}) center/${/\bcontain\b/.test(p.replace(PICTURE, '')) ? 'contain' : 'cover'} no-repeat` : p)).join(', ');
}
/** Where a one-line text may widen to before it wraps: up to its box's padding, the page's margin or the next thing beside it */
function room(layers, t, box, [W], size) {
  const pad = box ? Math.max(0, Math.min(t.x - box.x, box.x + box.w - t.x - t.w)) : Math.min(W * 0.05, Math.max(0, t.x), Math.max(0, W - t.x - t.w)); let x0 = (box ? box.x : 0) + pad, x1 = (box ? box.x + box.w : W) - pad;
  layers.forEach((l) => {
    if (l === t || l === box || l.hidden || l.type === 'group' || fillsPage(l, size) || l.y >= t.y + t.h || l.y + l.h <= t.y || (l.x <= t.x && l.x + l.w >= t.x + t.w)) return;
    if (l.x >= t.x + t.w - 2) x1 = Math.min(x1, l.x - 16); else if (l.x + l.w <= t.x + 2) x0 = Math.max(x0, l.x + l.w + 16);
  });
  x0 = Math.min(x0, t.x); x1 = Math.max(x1, t.x + t.w); const a = t.align || (t.dir === 'rtl' ? 'right' : 'left');
  if (a === 'center') { const c = t.x + t.w / 2, half = Math.min(c - x0, x1 - c); return { x: c - half, w: half * 2 }; }
  return a === 'right' ? { x: x0, w: t.x + t.w - x0 } : { x: t.x, w: x1 - t.x };
}
/**
 * Boxes follow their texts. In the outermost box around a text, from top to bottom: each thing keeps its distance to what was
 * above it (what is beside it doesn't count), takes the place of what was hidden there, and each box keeps its bottom padding.
 * A box with nothing left is hidden. Inside an auto layout frame the engine does this: the frame's new height is foreseen.
 */
function flow(layers, was, fields, sized, size, skip = new Set(), only = new Map()) {
  const L = new Map(layers.map((l) => [l.id, l])), W = (l) => was.get(l.id), near = (a, b) => Math.abs(a - b) <= 6, area = (l) => W(l).w * W(l).h;
  const twins = (a, b) => near(W(a).x, W(b).x) && near(W(a).y, W(b).y) && near(W(a).w, W(b).w) && near(W(a).h, W(b).h), inside = (l, b) => l !== b && W(l).x >= W(b).x - 4 && W(l).y >= W(b).y - 4 && W(l).x + W(l).w <= W(b).x + W(b).w + 4 && W(l).y + W(l).h <= W(b).y + W(b).h + 4;
  const auto = (l) => { for (let p = L.get(l.pid), n = 0; p && n < 64; p = L.get(p.pid), n++) if (p.al) return p; return null; }, shape = (l) => isShape(l) && drawn(l) && !fillsPage(W(l), size);
  const chain = (b) => only.has(b.id) ? [b] : layers.filter((l) => l === b || (shape(l) && !auto(l) && inside(b, l))), roots = new Map();
  fields.forEach((f) => { const b = L.get(f.box), c = chain(b).filter((l) => !auto(l) && !l.al), root = c.sort((x, y) => area(y) - area(x))[0]; if (root) roots.set(root.id, new Set([...(roots.get(root.id) || []), ...c])); });
  roots.forEach((boxes, rid) => {
    const root = L.get(rid), grow = new Set(layers.filter((l) => l.type !== 'text' && !l.fld && [...boxes].some((b) => l === b || twins(l, b)))), top0 = (l) => (sized.get(l.id) || { top: W(l).y }).top, bot0 = (l) => { const z = sized.get(l.id); return z ? z.top + z.h0 : W(l).y + W(l).h; };
    const own = only.get(rid), els = layers.filter((l) => l.type !== 'group' && !skip.has(l) && (own ? own.has(l) : !only.has(l.id) && !twins(l, root) && inside(l, root)) && !auto(l) && (!l.hidden || sized.has(l.id))).sort((a, b) => top0(a) - top0(b) || area(b) - area(a)), newTop = new Map(), done = new Map();
    const within = (b) => els.filter((l) => !twins(l, b) && inside(l, b)), gone = (l) => !!l.hidden || (grow.has(l) && within(l).length > 0 && within(l).every(gone));
    const bottom = (l) => {
      if (done.has(l.id)) return done.get(l.id); let y; const z = sized.get(l.id);
      if (grow.has(l)) { const c = within(l), old = Math.max(...c.map(bot0)), left = c.filter((x) => !gone(x)); y = !c.length ? newTop.get(l.id) + W(l).h : left.length ? Math.max(...left.map(bottom)) + W(l).y + W(l).h - old : newTop.get(l.id); }
      else if (l.al) { const d = [...sized].filter(([id]) => auto(L.get(id)) === l).map(([id, s]) => (L.get(id).hidden ? -s.h0 - (l.al.g || 0) : s.h - s.h0)); y = newTop.get(l.id) + W(l).h + (d.length ? (l.al.d === 'h' ? Math.max(...d) : d.reduce((a, b) => a + b, 0)) : 0); } else y = newTop.get(l.id) + (z ? z.h : W(l).h);
      done.set(l.id, y); return y;
    };
    els.forEach((l) => {
      const above = els.filter((e) => e !== l && bot0(e) <= top0(l) + 2 && newTop.has(e.id)); let y = top0(l);
      if (above.length) { const ref = Math.max(...above.map(bot0)), left = above.filter((e) => !gone(e)), lost = above.filter((e) => gone(e) && bot0(e) >= ref - 2); y = Math.max(...left.map((e) => bottom(e) + top0(l) - ref), ...lost.map((e) => newTop.get(e.id))); }
      newTop.set(l.id, y);
    });
    newTop.set(rid, W(root).y); layers.filter((l) => !own && twins(l, root)).forEach((l) => newTop.set(l.id, W(l).y));
    els.forEach((l) => { l.y += newTop.get(l.id) - top0(l); });
    grow.forEach((l) => { if (gone(l)) { l.hidden = true; return; } l.h = Math.max(1, bottom(l) - newTop.get(l.id)); });
  });
}
/** A coloured bar behind one line of a text (a highlight): it goes where that line goes, counted from the end, as wide as the last line */
function highlights(layers, t, z, box, was) {
  const size0 = z.size0, lh = t.lh || 1.2, line = size0 * lh, at = layers.indexOf(t), o = was.get(t.id), a = t.align || (t.dir === 'rtl' ? 'right' : 'left');
  const holds = (l) => layers.some((x) => x !== t && x.type === 'text' && !x.hidden && x.x >= was.get(l.id).x - 2 && x.x + x.w <= was.get(l.id).x + was.get(l.id).w + 2 && x.y >= was.get(l.id).y - 2 && x.y + x.h <= was.get(l.id).y + was.get(l.id).h + 2);
  return layers.slice(0, at).filter((l) => { const p = was.get(l.id); return l !== box && isShape(l) && drawn(l) && p.h <= line * 1.4 && p.w >= size0 && p.y >= z.top - line * 0.4 && p.y + p.h <= z.top + z.h0 + line * 0.5 && p.x >= o.x - size0 && p.x + p.w <= o.x + o.w + size0 && !holds(l); }).map((l) => {
    const p = was.get(l.id), lines = Math.max(1, Math.round(z.h0 / line)), k = Math.max(0, Math.min(lines - 1, Math.round((p.y + p.h / 2 - z.top) / line - 0.5))), end = lines - 1 - k, pad = a === 'left' ? Math.max(0, o.x - p.x) : size0 * 0.1;
    return { l, move: (lastLine) => {
      if (t.hidden) { l.hidden = true; return; } const r = t.size / size0, n = Math.max(1, Math.round(z.h / (t.size * lh)));
      l.y = t.y + (Math.max(0, n - 1 - end) * line + p.y - z.top - k * line) * r; l.h = p.h * r; const w = !end && lastLine ? lastLine(t) : 0; if (!w) return;
      l.w = w + pad * 2; l.x = a === 'center' ? t.x + t.w / 2 - l.w / 2 : a === 'right' ? t.x + t.w - w - pad : t.x - pad;
    } };
  });
}
/** A text without a box and what follows closely under it (a subtitle, a button): they come closer together. A picture, a large shape and a footer further down stay */
function stacksOf(layers, was, texts, sized, size, skip) {
  const out = [], W = (l) => was.get(l.id), top = (l) => (sized.get(l.id) || { top: W(l).y }).top, bot = (l) => { const z = sized.get(l.id); return z ? z.top + z.h0 : W(l).y + W(l).h; }, managed = new Set(layers.filter((l) => l.al).map((l) => l.id)), free = (l) => !managed.has(l.pid);
  texts.filter(free).forEach((t) => {
    if (out.some((k) => k.own.has(t))) return; const own = new Set([t]), o = W(t); let end = bot(t);
    layers.filter((l) => l !== t && l.type !== 'group' && !skip.has(l) && free(l) && (!l.hidden || sized.has(l.id)) && !fillsPage(W(l), size) && top(l) >= bot(t) - 2 && W(l).x < o.x + o.w && W(l).x + W(l).w > o.x).sort((a, b) => top(a) - top(b)).every((l) => { if (top(l) - end > size[1] * 0.08 || pictureOf(l) || (l.type !== 'text' && W(l).h > size[1] * 0.12)) return false; own.add(l); end = Math.max(end, bot(l)); return true; });
    const L = [...own], x = Math.min(...L.map((l) => W(l).x)), w = Math.max(...L.map((l) => W(l).x + W(l).w)) - x; out.push({ own, box: { id: `stack:${t.id}`, type: 'rect', x, y: top(t), w, h: end - top(t) } });
    if (!t.hidden && L.length > 1) { t.y = top(t); t.h = sized.get(t.id).h; }
  });
  return out;
}
/**
 * version: { bg, layers } with its fields. values: { field: text } ('' hides it, none keeps the layout's words);
 * pictures: { field: url }. measure(layer) → the height of its text. sync(page): the engine's auto layout.
 * arabicFont: for Arabic words in a text designed in another script. lastLine(layer) → the width of its last line.
 * → { page, long: the texts that don't fit }
 */
export function buildPage(version, { values = {}, pictures = {} }, measure, size, sync, { arabicFont, lastLine } = {}) {
  const layers = JSON.parse(JSON.stringify(version.layers)).map(forget), L = new Map(layers.map((l) => [l.id, l])), fields = fieldsOf(layers), was = new Map(layers.map((l) => [l.id, { x: l.x, y: l.y, w: l.w, h: l.h }])), long = new Set();
  fields.filter((f) => f.kind !== 'text' && pictures[f.name]).forEach((f) => {
    const l = L.get(f.layer); if (f.kind === 'ai' && (l.role === 'thumb-bg' || fillsPage(l, size))) { Object.assign(l, { x: 0, y: 0, w: size[0], h: size[1] }); delete l.rot; } else if (fillsPage(l, size)) Object.assign(l, { x: 0, y: 0, w: size[0], h: size[1] });
    l.fill = swapPicture(String(l.fill), pictures[f.name]);
  });
  const texts = fields.filter((f) => f.kind === 'text' && values[f.name] != null).sort((a, b) => was.get(a.layer).y - was.get(b.layer).y), sized = new Map();
  texts.forEach((f) => {
    const t = L.get(f.layer), b = f.box && L.get(f.box), par = L.get(t.pid), auto = !!(par && par.al), lh = t.lh || 1.2, size0 = t.size || 40, o = was.get(t.id), text = String(values[f.name]).trim();
    const h0 = Math.min(o.h, measure(t)), n0 = Math.max(1, Math.round(h0 / (size0 * lh))), top = o.y + (t.va === 'middle' ? (o.h - h0) / 2 : t.va === 'bottom' ? o.h - h0 : 0), z = { top, h0, h: h0, size0 }; sized.set(t.id, z);
    if (auto && b && !fillsPage(par, size)) par.al = { ...par.al, hh: true }; // it follows its texts: the engine sizes it and moves them
    if (!text) { t.hidden = true; return; }
    const turned = ARABIC.test(text) && !ARABIC.test(t.text); t.text = text; delete t.rt; delete t.runs; if (ARABIC.test(text)) t.dir = 'rtl'; else delete t.dir;
    if (turned) { if ((t.align || 'left') === 'left') t.align = 'right'; if (arabicFont) t.font = arabicFont; }
    t.size = size0; const max = b ? Math.max(MAX_LINES, n0) : Math.max(n0, Math.floor((o.h + 1) / (size0 * lh))), min = Math.ceil(size0 * MIN_SIZE), lines = () => Math.round(measure(t) / (t.size * lh));
    if (n0 === 1 && !auto && lines() > 1) Object.assign(t, room(layers, t, b, size, size));
    while (lines() > max && t.size > min) t.size--;
    if (lines() > max) long.add(f.name);
    z.h = measure(t); if (b || t.ah) { t.y = top; t.h = z.h; }
  });
  const marks = texts.map((f) => highlights(layers, L.get(f.layer), sized.get(f.layer), L.get(f.box), was)).flat(), skip = new Set(marks.map((m) => m.l)), boxed = texts.filter((f) => f.box && L.get(f.box)), stacks = stacksOf(layers, was, texts.filter((f) => !boxed.includes(f)).map((f) => L.get(f.layer)), sized, size, skip);
  stacks.forEach((k) => was.set(k.box.id, { ...k.box }));
  flow([...layers, ...stacks.map((k) => k.box)], was, [...boxed, ...stacks.map((k) => ({ box: k.box.id }))], sized, size, skip, new Map(stacks.map((k) => [k.box.id, k.own])));
  marks.forEach((m) => m.move(lastLine));
  const page = { bg: version.bg || '#0b1220', layers }; if (sync) sync(page);
  const out = (id) => { const l = page.layers.find((x) => x.id === id); return l && !l.hidden && l.y + l.h > size[1] + 1; }, full = new Set();
  texts.forEach((f) => { if (out(f.layer)) long.add(f.name); else if (f.box && !full.has(f.box) && out(f.box)) { long.add(inOrder(texts.filter((x) => x.box === f.box), layers)[0].name); full.add(f.box); } });
  return { page, long: [...long] };
}

/* ---------- the pictures: every row's option A first, then the B's ---------- */
/** Places for image requests, shared by every run: the API takes 4 at once from a person */
export function createSlots(max = AT_ONCE) { const subs = new Set(); let n = 0; return { take: () => n < max && !!++n, free: () => { n--; subs.forEach((f) => f()); }, on: (f) => subs.add(f), off: (f) => subs.delete(f) }; }
export const renamed = (o, names) => Object.fromEntries(Object.entries(o).map(([k, v]) => [names.get(k) || k, v]));
let seq = 0;
/** rows: [{ values, version }]. options: 1 or 2 pictures to choose from. ai: false makes none. scenes(words, avoid) → [[a, b]]; makePicture(scene, item) → { url }. items change in place, then onChange() */
export function createRun({ rows, options = 2, ai = true, scenes, makePicture, onChange, slots = createSlots() }) {
  const items = rows.map((r) => ({ id: 'th' + ++seq, values: { ...r.values }, version: r.version, pick: 0, own: {}, options: Array.from({ length: options }, () => ({ state: ai && r.ai !== false ? 'wait' : 'done', url: null, error: '' })) })), all = Array.from({ length: options }, (_, i) => i);
  const inner = new Map(items.map((it) => [it.id, { picked: false, words: all.map(() => wordsOf(it.values)), scene: [null, null], turn: [0, 0] }])), queue = []; let stopped = false;
  const find = (id) => items.find((x) => x.id === id);
  const changed = () => { items.forEach((it) => { if (!inner.get(it.id).picked && options > 1 && it.options[0].state === 'error' && it.options[1].state === 'done') it.pick = 1; }); onChange(); };
  /** A failure leaves the picture that was there */
  const failed = (it, i, e) => Object.assign(it.options[i], { state: it.options[i].url ? 'done' : 'error', error: (e && e.message) || 'This image could not be made' });
  function pump() {
    while (!stopped && queue.length) {
      const { it, i, turn } = queue[0], me = inner.get(it.id); if (me.turn[i] !== turn) { queue.shift(); continue; }
      if (!slots.take()) return; queue.shift(); it.options[i].state = 'busy';
      Promise.resolve().then(() => makePicture(me.scene[i], it)).then((p) => { if (me.turn[i] === turn) Object.assign(it.options[i], { state: 'done', url: p.url, error: '' }); }, (e) => { if (me.turn[i] === turn) failed(it, i, e); })
        .then(() => { try { if (!stopped) changed(); } finally { slots.free(); } }).catch(() => {});
    }
  }
  slots.on(pump);
  const add = (it, i) => queue.push({ it, i, turn: inner.get(it.id).turn[i] });
  return {
    items,
    async start() {
      const go = items.filter((it) => it.options[0].state === 'wait'); if (!go.length) return changed();
      const turns = go.map((it) => [...inner.get(it.id).turn]);
      const mine = (n, i) => inner.get(go[n].id).turn[i] === turns[n][i];
      try { const s = await scenes(go.map((it) => wordsOf(it.values)), []); go.forEach((it, n) => { inner.get(it.id).scene = [...s[n]]; }); all.forEach((i) => go.forEach((it, n) => { if (mine(n, i)) add(it, i); })); } catch (e) { go.forEach((it, n) => all.forEach((i) => { if (mine(n, i)) failed(it, i, e); })); }
      if (stopped) return; pump(); changed();
    },
    /** Another picture for one option: a new scene when this one was drawn (or the words changed), else the same again */
    async retry(id, i) {
      const it = find(id); if (!ai || !it || it.options[i].state === 'busy' || it.options[i].state === 'wait') return;
      const me = inner.get(id), turn = ++me.turn[i], again = me.scene[i] && !it.options[i].url && me.words[i] === wordsOf(it.values);
      Object.assign(it.options[i], { state: 'wait', error: '' }); changed();
      if (!again) {
        const words = wordsOf(it.values);
        try { const s = await scenes([words], me.scene.filter(Boolean)); if (me.turn[i] !== turn) return; me.scene[i] = s[0][i]; me.words[i] = words; } catch (e) { if (me.turn[i] === turn) { failed(it, i, e); changed(); } return; }
      }
      add(it, i); pump(); changed();
    },
    /** The person's own picture */
    setPicture(id, i, url) { const it = find(id); if (!it) return; inner.get(id).turn[i]++; Object.assign(it.options[i], { state: 'done', url, error: '' }); changed(); },
    set(id, p) { const it = find(id); if (!it) return; if (p.pick != null) inner.get(id).picked = true; Object.assign(it, { ...p, values: { ...it.values, ...p.values } }); changed(); },
    /** The person's own picture for a field that AI doesn't make */
    setOwn(id, field, url) { const it = find(id); if (it) { it.own = { ...it.own, [field]: url }; changed(); } },
    /** names: old field name → new one */
    rename(names) { items.forEach((it) => { it.values = renamed(it.values, names); it.own = renamed(it.own, names); }); },
    stop() { stopped = true; queue.length = 0; slots.off(pump); },
  };
}
const PLACES = ['top left', 'top centre', 'top right', 'left', 'centre', 'right', 'bottom left', 'bottom centre', 'bottom right'];
/** The parts of a page (in thirds) where its background can be seen, the freest first, three at most. Glass hides half */
export function freeSpots(version, size) {
  const [W, H] = size, on = version.layers.filter((l) => !l.hidden && !l.mask && l.type !== 'group' && (l.type === 'text' || pictureOf(l) || drawn(l)) && !fillsPage(l, size)); if (!on.length) return [];
  const hides = (l) => (l.bbl > 0 || /rgba\([^)]*,\s*0?\.\d+\s*\)/.test(String(l.fill || '')) ? 0.6 : 1), n = 8;
  return PLACES.map((name, i) => {
    let seen = 0; for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) { const x = ((i % 3) + (a + 0.5) / n) * (W / 3), y = (Math.floor(i / 3) + (b + 0.5) / n) * (H / 3); seen += 1 - Math.max(0, ...on.filter((l) => x >= l.x && x <= l.x + l.w && y >= l.y && y <= l.y + l.h).map(hides)); }
    return { name, free: seen / (n * n) };
  }).filter((x) => x.free >= 0.5).sort((a, b) => b.free - a.free).slice(0, 3).map((x) => x.name);
}
