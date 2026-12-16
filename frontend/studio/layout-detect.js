/* ============================================================
   Layouts found in several designs (pure). Designs of one size whose texts, pictures and shapes stand at the same places are
   one layout. Comparing them says what changes (words, a background, a photo) and what never does, so nobody has to mark it.
   What differs in look (another presenter, light or dark, Arabic) becomes a version.
   ============================================================ */
import { PICTURE, pictureOf } from './ai-image.js';
import { LIMIT, candidates, fieldsOf, withFields, hasArabic, coversPage } from './layouts.js';

const words = (l) => String(l.text || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(), low = (s) => String(s || '').trim().toLowerCase();
const kindOf = (l) => (l.type === 'text' ? 'text' : pictureOf(l) ? 'pic' : 'shape'), sizeOf = (r) => ({ '1:1': [1080, 1080], '4:5': [1080, 1350], '9:16': [1080, 1920] }[r] || String(r).split('x').map(Number));
const parts = (layers) => layers.filter((l) => !l.hidden && l.type !== 'group' && (l.type !== 'text' || words(l)));

/** Each part of A with the part of B that stands in its place */
function match(A, B, [W, H]) {
  const left = new Set(B), out = new Map();
  A.forEach((a) => {
    let best = null, at = kindOf(a) === 'pic' ? 0.25 : 0.35;
    left.forEach((b) => {
      const k = kindOf(a); if (k !== kindOf(b)) return; const r = k === 'text' ? Math.abs(Math.log((a.size || 40) / (b.size || 40))) : Math.abs(a.h - b.h) / H;
      const cost = (Math.abs(a.x - b.x) + Math.abs(a.w - b.w) * 0.5) / W + Math.abs(a.y - b.y) / H + r - (low(a.name) && low(a.name) === low(b.name) ? (k === 'pic' ? 0.1 : 0.3) : 0); if (cost < at) { at = cost; best = b; }
    });
    if (best) { left.delete(best); out.set(a, best); }
  });
  return out;
}
const full = (d) => d.parts.some((l) => kindOf(l) === 'pic' && coversPage(l, d.size));
/** The same layout: both with or without a full-page picture, and most texts, most pictures and most shapes are in both */
function alike(a, b) {
  if (a.ratio !== b.ratio || full(a) !== full(b)) return false; const m = match(a.parts, b.parts, a.size);
  return ['text', 'pic', 'shape'].every((k) => { const n = a.parts.filter((l) => kindOf(l) === k).length + b.parts.filter((l) => kindOf(l) === k).length, hit = [...m.keys()].filter((l) => kindOf(l) === k).length * 2; return !n || hit / n >= (k === 'shape' ? 0.6 : 0.66); });
}
/** The fields of marked layers, on the parts of another design that stand in their places */
function carry(marked, from, d) {
  const L = new Map(marked.map((l) => [l.id, l])), m = match(parts(marked), d.parts, from.size), boxes = new Map(candidates(d.page.layers.map(bare), d.size).map((c) => [c.layer, c.box]));
  return withFields(d.page.layers, fieldsOf(marked).map((f) => { const x = m.get(L.get(f.layer)), b = f.box && m.get(L.get(f.box)); return x && { ...f, layer: x.id, box: f.box ? (b ? b.id : boxes.get(x.id) || null) : null }; }).filter(Boolean));
}
const bare = ({ fld, fk, fbox, fvn, ...l }) => l;
const main = (d) => [...d.parts].filter((l) => l.type === 'text').sort((x, y) => (y.size || 0) - (x.size || 0) || x.y - y.y)[0];
/** A colour or gradient without its decimals; a picture by its address */
const paint = (l) => (kindOf(l) === 'text' ? String(l.color || '') : String(l.fill || '').replace(/(\d+)\.\d+/g, '$1').replace(/\s+/g, '')).toLowerCase();
const url = (l) => (l ? (PICTURE.exec(String(l.fill || '')) || [])[2] || '' : '');
const distinct = (a) => new Set(a.filter((x) => x != null)).size;
/** Light or dark: the colour of the lowest shape over half of the page (an imported background may be turned), else the page's */
function light(d) { const [W, H] = d.size, c = [...d.parts.filter((l) => kindOf(l) === 'shape' && Math.max(0, Math.min(W, l.x + l.w) - Math.max(0, l.x)) * Math.max(0, Math.min(H, l.y + l.h) - Math.max(0, l.y)) > W * H * 0.5).map((l) => l.fill), d.page.bg].map((f) => /#([0-9a-f]{6})/i.exec(String(f || ''))).find(Boolean); if (!c) return null; const n = parseInt(c[1], 16); return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) / 255 > 0.6; }

/** What changes between designs of one layout, seen from its model `m` */
function compare(m, group) {
  const of = group.map((d) => (d === m ? new Map(m.parts.map((l) => [l, l])) : match(m.parts, d.parts, m.size))), head = main(m), heads = of.map((x) => (x.get(head) ? words(x.get(head)) : '')), arabic = heads.map(hasArabic);
  const texts = m.parts.filter((l) => l.type === 'text'), pics = m.parts.filter((l) => kindOf(l) === 'pic'), value = (l) => of.map((x) => (x.get(l) ? (l.type === 'text' ? words(x.get(l)) : url(x.get(l))) : null));
  /** Two values that always change together */
  const tied = (a, b) => { const A = value(a), B = value(b); return distinct(A) > 1 && distinct(A) === distinct(B) && distinct(A.map((v, i) => v + '\u0000' + B[i])) === distinct(A); };
  const labels = texts.filter((l) => l !== head && value(l).every((v) => v == null || v.length <= 24)), look = new Set(), fields = [];
  let bg = null;
  pics.forEach((p) => {
    const v = value(p); if (distinct(v) < 2) return; if (coversPage(p, m.size)) { if (!bg) { bg = p; fields.push({ l: p, kind: 'ai' }); } return; }
    // the same picture with other words, or with a name tag that follows it, is part of the look (a presenter); else it goes with the words (a news photo)
    const again = v.some((x, i) => v.some((y, j) => j > i && x === y && heads[i] !== heads[j] && arabic[i] === arabic[j])), tag = labels.find((l) => tied(l, p)); if (tag) look.add(tag);
    if (tag || again) look.add(p); else fields.push({ l: p, kind: 'own' });
  });
  texts.forEach((l) => { if (l !== head && !look.has(l) && !/disclaimer|risk|legal/i.test(l.name || '') && distinct(of.map((x, i) => (x.get(l) ? (arabic[i] ? 'ar:' : '') + words(x.get(l)) : null))) > 1 && !onlyTranslated(value(l), arabic)) fields.push({ l, kind: 'text' }); });
  const changes = new Set(fields.map((f) => f.l));
  /** The look of a design: everything that isn't filled */
  const looks = group.map((d, i) => JSON.stringify([arabic[i], m.parts.filter((l) => !changes.has(l)).map((l) => { const x = of[i].get(l); return !x ? 0 : look.has(l) ? (l.type === 'text' ? words(x) : url(x)) : kindOf(l) === 'pic' ? url(x) : paint(x); }), d.parts.length - of[i].size]));
  return { head, fields, looks, look, of, arabic };
}
/** A text that is the same in each language (a disclaimer) is not a field */
const onlyTranslated = (v, arabic) => distinct(v.filter((x, i) => arabic[i])) <= 1 && distinct(v.filter((x, i) => !arabic[i])) <= 1 && distinct(arabic) > 1;

function versionName(d, i, c, group, base) {
  const tag = [...c.look].find((l) => l.type === 'text'), x = tag && c.of[i].get(tag), L = group.map(light);
  if (x) return words(x).slice(0, 60); if (c.arabic[i] !== c.arabic[base]) return c.arabic[i] ? 'Arabic' : 'English';
  if (distinct(L) > 1 && L[i] != null) return L[i] ? 'Light' : 'Dark'; return low(d.name) === low(words(main(d))) ? 'Version' : String(d.name || 'Version').slice(0, 60);
}
const free = (name, used) => { let n = name; for (let k = 2; used.has(low(n)); k++) n = `${name} ${k}`; used.add(low(n)); return n; };
const SHAPE = (s) => { const r = s[0] / s[1]; return r > 1.2 ? (s[0] <= 1280 ? 'Thumbnail' : 'Landscape') : r > 0.9 ? 'Square post' : r > 0.7 ? 'Portrait post' : 'Story'; };

/**
 * designs: [{ name, ratio, page: { bg, layers } }]. layouts: those of the brand (layoutsIn); taken: names already used.
 * size(ratio) → [width, height].
 * → [{ name, ratio, versions: [{ name, ratio, bg, layers }], from: the designs' indexes, into?: the layout they belong to }]
 * An `into` without versions: that layout holds these designs already.
 */
export function detectLayouts(designs, { layouts = [], taken = [], size = sizeOf } = {}) {
  const read = (d, i) => { const p = parts(d.page.layers || []), x = { ...d, i, parts: p, size: size(d.ratio) }; return main(x) && x; }, all = designs.map(read).filter(Boolean), out = [], used = new Set(taken.map(low)), groups = [];
  const known = layouts.map((l) => ({ l, has: l.versions.map((v) => read({ name: v.name, ratio: v.ratio, page: v })).filter(Boolean), from: [], fresh: [] })).filter((k) => k.has.length);
  all.forEach((d) => {
    const k = known.find((x) => alike(x.has[0], d)); if (k) { k.from.push(d); return; }
    const g = groups.find((x) => alike(x[0], d)); if (g) g.push(d); else groups.push([d]);
  });
  known.filter((k) => k.from.length).forEach((k) => {
    // only the look counts here: what changes is already decided by the layout
    const m = k.has[0], set = new Set(fieldsOf(m.page.layers).map((f) => f.layer)), names = new Set(k.has.map((h) => low(h.name))), group = [...k.has, ...k.from], of = group.map((d) => match(m.parts, d.parts, m.size)), versions = [];
    const c = compare(m, group), sig = group.map((d, i) => JSON.stringify([hasArabic(words(main(d))), m.parts.filter((l) => !set.has(l.id) && (kindOf(l) === 'pic' ? !coversPage(l, m.size) : kindOf(l) === 'shape')).map((l) => { const x = of[i].get(l); return x ? (kindOf(l) === 'pic' ? url(x) : paint(x)) : 0; })])), seen = new Set(sig.slice(0, k.has.length));
    group.forEach((d, i) => { if (i < k.has.length || seen.has(sig[i])) return; seen.add(sig[i]); versions.push({ name: free(versionName(d, i, c, group, 0), names), ratio: d.ratio, bg: d.page.bg, layers: carry(m.page.layers, m, d) }); });
    out.push({ into: k.l.id, name: k.l.name, ratio: m.ratio, versions, from: k.from.map((d) => d.i) });
  });
  groups.forEach((g) => {
    const lines = (d) => { const h = main(d); return h.h / ((h.size || 40) * (h.lh || 1.2)); }, m = [...g].sort((a, b) => (hasArabic(words(main(a))) - hasArabic(words(main(b)))) || lines(b) - lines(a) || words(main(b)).length - words(main(a)).length || a.i - b.i)[0], c = compare(m, g), cands = candidates(m.page.layers.map(bare), m.size), by = (l) => cands.find((x) => x.layer === l.id);
    let fields = g.length > 1 && c.fields.some((f) => f.kind === 'text') || distinct(g.map((d, i) => words(c.of[i].get(c.head) || {}))) > 1 ? [{ l: c.head, kind: 'text' }, ...c.fields].map((f) => by(f.l) && { ...by(f.l), kind: f.kind }).filter(Boolean) : cands.filter((x) => x.on);
    fields = [...fields.filter((f) => f.kind === 'text').slice(0, LIMIT.text), ...fields.filter((f) => f.kind !== 'text').slice(0, LIMIT.picture)]; if (!fields.length) return;
    const layers = withFields(m.page.layers, fields), versions = [], names = new Set(), seen = new Set(), at = g.indexOf(m), order = [...g.keys()].sort((a, b) => (b === at) * 0 + a - b);
    const first = order.find((i) => c.looks[i] === c.looks[at]);
    order.forEach((i) => { if (seen.has(c.looks[i])) return; seen.add(c.looks[i]); const d = i === first ? m : g[i]; versions.push({ name: free(versionName(d, g.indexOf(d), c, g, at), names), ratio: d.ratio, bg: d.page.bg, layers: d === m ? layers : carry(layers, m, d) }); });
    const said = words(main(m)), own = g.length === 1 && (low(m.name) !== low(said) && !/^(\d+|(frame|group|slide|page|artboard) \d+|screenshot.*|untitled.*|img.*|youtube)$/i.test(String(m.name || '').trim()) ? m.name : said.split(' ').slice(0, 4).join(' ').slice(0, 40));
    out.push({ name: free(String(own || SHAPE(m.size)).slice(0, 80), used), ratio: m.ratio, versions, from: g.map((d) => d.i) });
  });
  return out;
}
