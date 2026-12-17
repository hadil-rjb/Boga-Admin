/* ============================================================
   Layouts found in several designs (pure). Designs of one size whose texts, pictures and shapes stand at the same places are
   one layout. Comparing them says what changes (words, a background, a photo) and what never does, so nobody has to mark it.
   What differs in look (another presenter, light or dark, Arabic) becomes a version.
   ============================================================ */
import { PICTURE, pictureOf } from './ai-image.js';
import { LIMIT, candidates, fieldsOf, withFields, coversPage } from './layouts.js';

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
/** A picture behind everything: most of the page, or far bigger than it. It changes with a colour, so it says nothing of the layout */
const behind = (l, [W, H]) => kindOf(l) === 'pic' && (l.w * l.h > W * H * 1.2 || Math.max(0, Math.min(W, l.x + l.w) - Math.max(0, l.x)) * Math.max(0, Math.min(H, l.y + l.h) - Math.max(0, l.y)) > W * H * 0.75);
const WEIGHT = { text: 2, pic: 1, shape: 1 };
/**
 * How much two designs are the same layout, 0 to 1, from what stands in front: texts first, then pictures and shapes.
 * 0 when they can't be. Versions of one design (family), or designs of one name, need less to be told apart from chance.
 */
function likeness(a, b) {
  if (a.ratio !== b.ratio) return 0; const A = a.parts.filter((l) => !behind(l, a.size)), B = b.parts.filter((l) => !behind(l, b.size)), m = match(A, B, a.size), kin = (a.family && a.family === b.family) || (a.stem && low(a.stem) === low(b.stem)); let sum = 0, of = 0, least = 1;
  Object.keys(WEIGHT).forEach((k) => { const n = [...A, ...B].filter((l) => kindOf(l) === k).length; if (!n) return; const r = ([...m.keys()].filter((l) => kindOf(l) === k).length * 2) / n; sum += r * WEIGHT[k]; of += WEIGHT[k]; least = Math.min(least, k === 'text' ? r : r + 0.06); });
  const score = of ? sum / of : 0; if (kin) return score >= 0.5 ? score + 1 : 0; return least >= 0.66 && score >= (full(a) === full(b) ? 0.7 : 0.9) ? score : 0;
}

/* ---------- names ---------- */
const SIZES = /\b(\d{1,2}:\d{1,2}|\d{3,4} ?[x×] ?\d{3,4})\b|(?<=[·|–—-]\s?)(square|portrait|story|landscape|reel)(?=\s*($|[·|–—-]))/gi, EDGE = /^[\s·\-–—_/|,.]+|[\s·\-–—_/|,.]+$/g;
const tidy = (n) => String(n || '').replace(SIZES, '').replace(/\(copy\)/gi, '').replace(/([·\-–—_/|])(\s*[·\-–—_/|])+/g, '$1').replace(EDGE, '').trim();
/** "Q&A 1 · White · 4:5" → { stem: "Q&A 1", variant: "White" } */
function nameParts(name) { const n = tidy(name), m = /^(.*?\S)\s*(?:\s[·|–—]\s|\s-\s|-(?=[A-Z]))\s*([^·|–—-]{1,24})$/.exec(n); return m ? { stem: m[1].replace(EDGE, ''), variant: /^\d+$/.test(m[2].trim()) ? '' : m[2].trim() } : { stem: n, variant: '' }; }
const NOTHING = /^(\d+|(frame|group|slide|page|artboard) ?\d*|screenshot.*|untitled.*|img.*|youtube|post|design|copy)?$/i;

/** The parts of m in d, their main texts together wherever they stand */
function pair(m, d) { const x = match(m.parts, d.parts, m.size), h = main(m), t = main(d); if (x.get(h) !== t) { [...x].forEach(([a, b]) => { if (b === t) x.delete(a); }); x.set(h, t); } return x; }
/** Most of its words are Arabic */
function isArabic(d) { const t = d.parts.filter((l) => l.type === 'text').map(words).join(''), a = (t.match(/[\u0600-\u06ff]/g) || []).length; return a > 0 && a >= (t.match(/[a-z]/gi) || []).length * 0.5; }
/** The fields of marked layers, on the parts of another design that stand in their places */
function carry(marked, from, d) {
  const L = new Map(marked.map((l) => [l.id, l])), m = pair({ ...from, parts: parts(marked) }, d), boxes = new Map(candidates(d.page.layers.map(bare), d.size).map((c) => [c.layer, c.box]));
  return withFields(d.page.layers, fieldsOf(marked).map((f) => { const x = m.get(L.get(f.layer)), b = f.box && m.get(L.get(f.box)); return x && { ...f, layer: x.id, box: f.box ? (b ? b.id : boxes.get(x.id) || null) : null }; }).filter(Boolean));
}
const bare = ({ fld, fk, fbox, fvn, ...l }) => l;
const main = (d) => [...d.parts].filter((l) => l.type === 'text').sort((x, y) => (y.size || 0) - (x.size || 0) || x.y - y.y)[0];
/** A colour or gradient without its decimals; a picture by its address */
const paint = (l) => (kindOf(l) === 'text' ? String(l.color || '') : String(l.fill || '').replace(/(\d+)\.\d+/g, '$1').replace(/\s+/g, '')).toLowerCase();
const url = (l) => (l ? (PICTURE.exec(String(l.fill || '')) || [])[2] || '' : '');
const distinct = (a) => new Set(a.filter((x) => x != null)).size;
const hex = (f) => { const c = /#([0-9a-f]{6})\b/i.exec(String(f || '')); return c && parseInt(c[1], 16); };
/** A colour in a word; greys are Dark, Gray or Light */
function colourName(n) {
  if (n == null) return null; const c = [n >> 16, (n >> 8) & 255, n & 255], hi = Math.max(...c), lo = Math.min(...c), [r, g, b] = c, lum = (r * 0.3 + g * 0.59 + b * 0.11) / 255; if (hi < 48 || hi - lo < 28) return lum < 0.3 ? 'Dark' : lum > 0.7 ? 'Light' : 'Gray';
  const d = hi - lo, hue = ((hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60); if (lum > 0.88) return 'Light'; return hue < 10 || hue >= 345 ? 'Red' : hue < 42 ? 'Orange' : hue < 68 ? 'Yellow' : hue < 165 ? 'Green' : hue < 200 ? 'Cyan' : hue < 255 ? 'Blue' : hue < 290 ? 'Purple' : 'Pink';
}
/** The colour of a design: its lowest shape over half of the page (an imported background may be turned), else the page's */
function ground(d) { const [W, H] = d.size, c = [...d.parts.filter((l) => kindOf(l) === 'shape' && Math.max(0, Math.min(W, l.x + l.w) - Math.max(0, l.x)) * Math.max(0, Math.min(H, l.y + l.h) - Math.max(0, l.y)) > W * H * 0.5).map((l) => l.fill), d.page.bg].map(hex).find((x) => x != null); return colourName(c); }

/** What changes between designs of one layout, seen from its model `m` */
function compare(m, group) {
  const of = group.map((d) => (d === m ? new Map(m.parts.map((l) => [l, l])) : pair(m, d))), head = main(m), heads = of.map((x) => (x.get(head) ? words(x.get(head)) : '')), arabic = group.map(isArabic);
  const texts = m.parts.filter((l) => l.type === 'text'), pics = m.parts.filter((l) => kindOf(l) === 'pic'), value = (l) => of.map((x) => (x.get(l) ? (l.type === 'text' ? words(x.get(l)) : url(x.get(l))) : null));
  /** Two values that always change together */
  const tied = (a, b) => { const A = value(a), B = value(b); return distinct(A) > 1 && distinct(A) === distinct(B) && distinct(A.map((v, i) => v + '\u0000' + B[i])) === distinct(A); };
  const labels = texts.filter((l) => l !== head && value(l).every((v) => v == null || v.length <= 24)), look = new Set(), fields = [];
  /** The colours of a design, without its pictures: what makes "the blue one" */
  const tint = group.map((d, i) => JSON.stringify([d.page.bg && String(d.page.bg).toLowerCase(), m.parts.filter((l) => kindOf(l) === 'shape').map((l) => (of[i].get(l) ? colourName(hex(of[i].get(l).fill)) : ''))]));
  /** Two designs of one colour with other words show another picture: it goes with the words */
  const said = of.map((x) => texts.map((l) => (x.get(l) ? words(x.get(l)) : '')).join('|')), follows = (v) => v.some((x, i) => v.some((y, j) => j > i && x && y && x !== y && tint[i] === tint[j] && said[i] !== said[j]));
  let bg = null; const page = m.size[0] * m.size[1], small = (l) => l.w * l.h < page * 0.015;
  pics.forEach((p) => {
    const v = value(p); if (distinct(v) < 2 || small(p)) return; if (behind(p, m.size)) { if (follows(v)) { if (!bg && coversPage(p, m.size)) { bg = p; fields.push({ l: p, kind: 'ai' }); } else fields.push({ l: p, kind: 'own' }); } return; }
    // the same picture with other words, or with a name tag that follows it, is part of the look (a presenter); else it goes with the words (a news photo)
    const again = v.some((x, i) => v.some((y, j) => j > i && x === y && heads[i] !== heads[j] && arabic[i] === arabic[j])), tag = labels.find((l) => tied(l, p)); if (tag) look.add(tag);
    if (tag || again || !follows(v)) look.add(p); else fields.push({ l: p, kind: 'own' });
  });
  texts.forEach((l) => { if (l !== head && !look.has(l) && !/disclaimer|risk|legal/i.test(l.name || '') && distinct(of.map((x, i) => (x.get(l) ? (arabic[i] ? 'ar:' : '') + words(x.get(l)) : null))) > 1 && !onlyTranslated(value(l), arabic)) fields.push({ l, kind: 'text' }); });
  const changes = new Set(fields.map((f) => f.l));
  /** The look of a design: everything that isn't filled */
  const looks = group.map((d, i) => JSON.stringify([arabic[i], ground(d), m.parts.filter((l) => !behind(l, m.size)).map((l) => { const x = of[i].get(l); return look.has(l) ? (x ? (l.type === 'text' ? words(x) : url(x)) : 0) : l === head && x ? colourName(hex(x.color)) : kindOf(l) === 'shape' && l.w * l.h > page * 0.008 && x ? colourName(hex(x.fill)) : ''; })]));
  return { head, fields, looks, look, of, arabic, proof: heads.some((x, i) => heads.some((y, j) => j > i && x !== y && arabic[i] === arabic[j])), still: pics.filter((p) => behind(p, m.size) && p !== bg && distinct(value(p)) > 1) };
}
/** A text that is the same in each language (a disclaimer) is not a field */
const onlyTranslated = (v, arabic) => distinct(v.filter((x, i) => arabic[i])) <= 1 && distinct(v.filter((x, i) => !arabic[i])) <= 1 && distinct(arabic) > 1;

function versionName(d, i, c, group, base) {
  const tag = [...c.look].find((l) => l.type === 'text'), x = tag && c.of[i].get(tag); if (x) return words(x).slice(0, 60);
  const said = group.map((y) => nameParts(y.name).variant || null), same = group.map((y, j) => c.looks[j] === c.looks[i] && said[j]).find(Boolean), tone = group.map(ground); if (same && distinct(said) > 1) return same;
  if (c.arabic[i] !== c.arabic[base]) return c.arabic[i] ? 'Arabic' : 'English'; if (distinct(c.arabic) > 1 && distinct(tone) < 2) return 'English'; if (tone[i] && distinct(tone) > 1) return tone[i];
  const n = tidy(d.name); return NOTHING.test(n) || low(n) === low(words(main(d))) || low(n) === low(group[base].stem) ? 'Version' : n.slice(0, 60);
}
const free = (name, used) => { let n = name; for (let k = 2; used.has(low(n)); k++) n = `${name} ${k}`; used.add(low(n)); return n; };
const SHAPE = (s) => { const r = s[0] / s[1]; return r > 1.2 ? (s[0] <= 1280 ? 'Thumbnail' : 'Landscape') : r > 0.9 ? 'Square post' : r > 0.7 ? 'Portrait post' : 'Story'; };

/**
 * designs: [{ name, ratio, page: { bg, layers }, family?, also? }]. family: designs that are versions of one another; also: other
 * versions of the same template, only to compare with. layouts: those of the brand (layoutsIn); taken: names already used.
 * size(ratio) → [width, height].
 * → [{ name, ratio, versions: [{ name, ratio, bg, layers }], from: the designs' indexes, into?: the layout they belong to }]
 * An `into` without versions: that layout holds these designs already.
 */
export function detectLayouts(designs, { layouts = [], taken = [], size = sizeOf } = {}) {
  const read = (d, i) => { const p = parts(d.page.layers || []), x = { ...d, i, parts: p, size: size(d.ratio), stem: NOTHING.test(nameParts(d.name).stem) ? '' : nameParts(d.name).stem }; return main(x) && x; }, all = designs.map(read).filter(Boolean), out = [], used = new Set(taken.map(low)), groups = [];
  const known = layouts.map((l) => ({ l, has: l.versions.map((v) => read({ name: v.name, ratio: v.ratio, page: v })).filter(Boolean), from: [], fresh: [] })).filter((k) => k.has.length);
  all.forEach((d) => {
    const best = (list, of) => list.map((x) => [x, Math.max(...of(x).map((y) => likeness(y, d)))]).sort((a, b) => b[1] - a[1]).find((x) => x[1] > 0);
    const k = best(known, (x) => x.has); if (k) { k[0].from.push(d); return; } const g = best(groups, (x) => x); if (g) g[0].push(d); else groups.push([d]);
  });
  known.filter((k) => k.from.length).forEach((k) => {
    // only the look counts here: what changes is already decided by the layout
    const m = k.has[0], set = new Set(fieldsOf(m.page.layers).map((f) => f.layer)), names = new Set(k.has.map((h) => low(h.name))), group = [...k.has, ...k.from], of = group.map((d) => pair(m, d)), versions = [];
    const c = compare(m, group), shown = m.parts.filter((l) => !set.has(l.id) && !behind(l, m.size)), sig = group.map((d, i) => JSON.stringify([isArabic(d), ground(d), shown.map((l) => { const x = of[i].get(l); return !x ? '' : kindOf(l) === 'pic' ? (l.w * l.h < m.size[0] * m.size[1] * 0.015 ? '' : url(x)) : kindOf(l) === 'shape' && l.w * l.h > m.size[0] * m.size[1] * 0.008 ? colourName(hex(x.fill)) : ''; })])), seen = new Set(sig.slice(0, k.has.length));
    group.forEach((d, i) => { if (i < k.has.length || seen.has(sig[i])) return; seen.add(sig[i]); versions.push({ name: free(versionName(d, i, c, group, 0), names), ratio: d.ratio, bg: d.page.bg, layers: carry(m.page.layers, m, d) }); });
    out.push({ into: k.l.id, name: k.l.name, ratio: m.ratio, versions, from: k.from.map((d) => d.i) });
  });
  groups.forEach((g) => {
    const lines = (d) => { const h = main(d); return h.h / ((h.size || 40) * (h.lh || 1.2)); }, m = [...g].sort((a, b) => (isArabic(a) - isArabic(b)) || lines(b) - lines(a) || words(main(b)).length - words(main(a)).length || a.i - b.i)[0], c = compare(m, g), more = g.flatMap((d) => (d.also || []).map((x) => read(x, -1)).filter((x) => x && likeness(m, { ...x, family: 'also' }) >= 0 && x.ratio === m.ratio)), still = new Set((more.length ? compare(m, [...g, ...more]) : c).still.map((l) => l.id)), cands = candidates(m.page.layers.map(bare), m.size), by = (l) => cands.find((x) => x.layer === l.id);
    let fields = g.length > 1 && c.fields.some((f) => f.kind === 'text') || c.proof ? [{ l: c.head, kind: 'text' }, ...c.fields].map((f) => by(f.l) && { ...by(f.l), kind: f.kind }).filter(Boolean) : cands.filter((x) => x.on && !still.has(x.layer));
    fields = [...fields.filter((f) => f.kind === 'text').slice(0, LIMIT.text), ...fields.filter((f) => f.kind !== 'text').slice(0, LIMIT.picture)]; if (!fields.length) return;
    const count = new Map(), place = new Map(cands.map((x, n) => [x.layer, n])); fields = [...fields].sort((x, y) => place.get(x.layer) - place.get(y.layer)).map((f) => { const b = f.name.replace(/ \d+$/, ''), n = (count.get(b) || 0) + 1; count.set(b, n); return { ...f, name: n > 1 ? `${b} ${n}` : b }; });
    const layers = withFields(m.page.layers, fields), versions = [], names = new Set(), seen = new Set(), at = g.indexOf(m), order = [...g.keys()].sort((a, b) => c.arabic[a] - c.arabic[b] || a - b);
    const first = order.find((i) => c.looks[i] === c.looks[at]);
    order.forEach((i) => { if (seen.has(c.looks[i])) return; seen.add(c.looks[i]); const d = i === first ? m : g[i]; versions.push({ name: free(versionName(d, g.indexOf(d), c, g, at), names), ratio: d.ratio, bg: d.page.bg, layers: d === m ? layers : carry(layers, m, d) }); });
    const said = words(main(m)), stems = g.map((d) => d.stem).filter((x) => x && low(x) !== low(said)), top = [...new Set(stems)].map((x) => [x, stems.filter((y) => low(y) === low(x)).length]).sort((a, b) => b[1] - a[1])[0], own = top && top[1] > g.length * 0.5 ? (g.length === 1 ? tidy(m.name) : top[0]) : g.length === 1 && said.split(' ').slice(0, 4).join(' ').slice(0, 40), full1 = String(own || SHAPE(m.size)).slice(0, 70);
    out.push({ name: free(own && used.has(low(full1)) ? `${full1} · ${SHAPE(m.size).split(' ')[0]}` : full1, used), ratio: m.ratio, versions, from: g.map((d) => d.i) });
  });
  return out;
}
