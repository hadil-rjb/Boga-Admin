/* Filling templates from Content, pure: which text layer gets which text, which template each
   carousel page uses, and whether text overflows its box. No DOM. */
import { carouselSlides } from './content-model.js';

export const ROLES = ['hook', 'title', 'body', 'cta', 'kicker', 'handle'];
const NAME_ROLES = [[/^(headline|title|heading)$/i, 'title'], [/^(body|subtitle|text|description)$/i, 'body'], [/^(cta|button)$/i, 'cta'], [/^kicker$/i, 'kicker'], [/^(handle|footer)$/i, 'handle']];

export function layerRole(layer) {
  if (!layer || layer.type !== 'text') return null;
  if (layer.role) return layer.role;
  const n = String(layer.name || '').trim();
  for (const [re, role] of NAME_ROLES) if (re.test(n)) return role;
  return null;
}

export function pageTemplates(n, tpl) {
  const t = typeof tpl === 'string' ? { cover: tpl } : tpl || {};
  const cover = t.cover, middle = t.middle || cover, end = t.end || cover;
  return Array.from({ length: n }, (_, i) => (i === 0 ? cover : i === n - 1 ? end : middle));
}

const TARGETS = { hook: ['hook', 'title'], title: ['title', 'hook'], body: ['body'], cta: ['cta'] };

export function fillPage(layers, texts, place) {
  const unplaced = [], filled = new Set(), wrote = [];
  for (const field of ['hook', 'title', 'body', 'cta']) {
    if (texts[field] == null) continue;
    const text = String(texts[field]);
    let layer = null;
    for (const r of TARGETS[field]) { layer = layers.find((l) => layerRole(l) === r); if (layer) break; }
    /* the CTA may borrow the body layer on an end page, but only with real text and never over text filled in this pass */
    if (!layer && field === 'cta' && place === 'end' && text) {
      const body = layers.find((l) => layerRole(l) === 'body');
      if (body && !filled.has(body)) layer = body;
    }
    if (layer) { layer.text = text; if (text) { filled.add(layer); wrote.push({ field, layerId: layer.id }); } }
    else if (text) unplaced.push({ field, text });
  }
  return { unplaced, filled: wrote };
}

export function fillDesign(d, content) {
  const unplaced = [], filled = [];
  const run = (i, texts, place) => {
    const page = d.pages[i];
    if (!page) return;
    const r = fillPage(page.layers, texts, place);
    for (const u of r.unplaced) unplaced.push({ slide: i, ...u });
    for (const f of r.filled) filled.push({ slide: i, ...f });
  };
  if (content.brief.format === 'carousel') {
    const slides = carouselSlides(content), last = d.pages.length - 1;
    d.pages.forEach((_, i) => {
      const s = slides[i] || { title: '', body: '' };
      const place = i === 0 ? 'cover' : i === last ? 'end' : 'middle';
      const texts = { title: s.title, body: s.body };
      if (place === 'end') texts.cta = (content.copy || {}).cta || '';
      run(i, texts, place);
    });
  } else {
    const c = content.copy || {};
    run(0, { hook: c.hook, body: c.body, cta: c.cta }, 'single');
  }
  /* filled: the layers given non-empty text ({ slide, layerId, field }), the only ones worth an overflow check */
  return { unplaced, filled };
}

export function overflows(layer, measure) {
  const text = String(layer.text || '');
  if (!text) return false;
  const size = layer.size || 40, ls = layer.ls || 0, font = `${layer.weight || 400} ${size}px ${layer.font || 'sans-serif'}`;
  const width = (s) => measure(s, font) + ls * Math.max(0, s.length - 1);
  let lines = 0;
  for (const para of text.split('\n')) {
    let cur = '';
    lines++;
    for (const word of para.split(' ')) {
      const t = cur ? cur + ' ' + word : word;
      if (cur && width(t) > layer.w) { lines++; cur = word; } else cur = t;
    }
  }
  return lines * size * (layer.lh || 1.15) > layer.h + 1;
}

export function textLayers(layers) {
  return layers.filter((l) => l.type === 'text').map((l) => ({ id: l.id, name: l.name, text: l.text, role: layerRole(l) }));
}

/** The layers of each page of a new design: page i comes from the template for its place (cover / middle / end) */
export function buildPages(n, tpl, TPL, w, h) {
  return pageTemplates(n, tpl).map((k) => TPL[k].fn(w, h));
}
