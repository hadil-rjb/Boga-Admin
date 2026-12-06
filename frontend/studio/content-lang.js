/* ============================================================
   A content's second language (English + Arabic), pure: no DOM. The main copy (copy, slides, cover / closing
   question) is in the brand's language; the other language lives in content.tr[lang] = { copy, slides, coverQ,
   closeQ, base }, where `base` is a fingerprint of the main copy it was made from (so the modal can say "the main
   copy changed since"). The brief, status, sources and comments are shared by both languages.

   The modal edits the second language through a view: the content with that language's copy, slides and questions
   in their usual places (langView), so every field, check and AI action works unchanged; fromView writes a view back
   into the real content before it is saved. Unit-tested (content-lang.test.js).
   ============================================================ */
import { newSlide, carouselSlides } from './content-model.js';

const str = (v) => (v == null ? '' : String(v));
export const LANG_NAME = { en: 'English', ar: 'Arabic' };
export const LANG_SHORT = { en: 'EN', ar: 'AR' };
export const isRtl = (l) => l === 'ar';

/** The brand's language as a code ('ar' when its language is Arabic, else 'en') */
export const mainLang = (brand) => (/arab/i.test(str(brand && brand.lang)) ? 'ar' : 'en');
/** The other language a content can add */
export const otherLang = (brand) => (mainLang(brand) === 'ar' ? 'en' : 'ar');
/** Whether the brand's settings ask for both languages on every new content ("English + Arabic") */
export const bothByDefault = (exLang) => /english\s*\+\s*arabic/i.test(str(exLang));

export const hasLang = (c, l) => !!(c && c.tr && c.tr[l] && typeof c.tr[l] === 'object');

/** A fingerprint of the main copy (djb2, base36): hook, body, CTA, caption, questions and slide texts */
export function copyHash(c) {
  const x = c || {}, cp = x.copy || {}, f = x.formula || {};
  const s = [cp.hook, cp.body, cp.cta, cp.caption, f.coverQ, f.closeQ, ...(x.slides || []).flatMap((y) => [y.type, y.title, y.body])].map(str).join('␞');
  let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
/** The main copy changed since this language was made (translated or started) */
export const langStale = (c, l) => hasLang(c, l) && !!c.tr[l].base && c.tr[l].base !== copyHash(c);

/** True when a language's copy has any text */
export function langFilled(c, l) {
  if (!hasLang(c, l)) return false;
  const t = c.tr[l], cp = t.copy || {};
  return [cp.hook, cp.body, cp.cta, cp.caption, t.coverQ, t.closeQ, ...(t.slides || []).flatMap((s) => [s.title, s.body])].some((v) => str(v).trim());
}

/** The content with language `l` started empty: the same slide plan (types, links), no text */
export function startLang(c, l) {
  const slides = (c.slides || []).map((s) => newSlide(s.type, { linked: !!s.linked, ...(s.qlink === false ? { qlink: false } : {}) }));
  return { ...c, tr: { ...(c.tr || {}), [l]: { copy: { hook: '', body: '', cta: '', caption: '' }, slides, coverQ: '', closeQ: '', base: copyHash(c) } } };
}

/** The content without language `l` */
export function dropLang(c, l) {
  const tr = { ...(c.tr || {}) }; delete tr[l];
  return { ...c, tr };
}

/**
 * The content with language `l` from a translation answer ({ copy: { hook, body, cta, caption, coverQ, closeQ },
 * slides: [{ title, body }] }, untrusted): slide i keeps the main slide i's type and links; missing texts stay empty.
 */
export function applyTranslation(c, l, ans) {
  const a = ans && typeof ans === 'object' ? ans : {}, cp = a.copy && typeof a.copy === 'object' ? a.copy : {}, got = Array.isArray(a.slides) ? a.slides : [];
  const t = (v, n) => str(v).trim().slice(0, n);
  const slides = (c.slides || []).map((s, i) => { const g = got[i] && typeof got[i] === 'object' ? got[i] : {};
    return newSlide(s.type, { title: s.linked ? '' : t(g.title, 120), body: t(g.body, 400), linked: !!s.linked, ...(s.qlink === false ? { qlink: false } : {}) }); });
  const lang = { copy: { hook: t(cp.hook, 150), body: t(cp.body, 400), cta: t(cp.cta, 150), caption: t(cp.caption, 2200) }, slides, coverQ: t(cp.coverQ, 200), closeQ: t(cp.closeQ, 200), base: copyHash(c) };
  return { ...c, tr: { ...(c.tr || {}), [l]: lang } };
}

/** The content as language `l` reads it: that language's copy, slides and questions where the main ones are */
export function langView(c, l) {
  const t = c.tr[l], f = c.formula || {};
  return { ...c, copy: t.copy || {}, slides: t.slides || [], formula: { ...f, coverQ: str(t.coverQ), closeQ: str(t.closeQ) }, __lang: l };
}
/** A view (possibly changed, or a copy of one) written back into the real content: the language part to tr[l], the rest as is */
export function fromView(v, real) {
  const { copy, slides, formula, tr: _tr, __lang: l, ...rest } = v, f = formula || {}, rf = (real && real.formula) || {};
  const base = (real && real.tr && real.tr[l]) || {};
  const lang = { ...base, copy: copy || {}, slides: slides || [], coverQ: str(f.coverQ), closeQ: str(f.closeQ) };
  return { ...real, ...rest, formula: { ...f, coverQ: str(rf.coverQ), closeQ: str(rf.closeQ) }, tr: { ...((real && real.tr) || {}), [l]: lang } };
}
/** The content as the other language with only its copy marked up to date with the main one (after a review) */
export function markCurrent(c, l) {
  return hasLang(c, l) ? { ...c, tr: { ...c.tr, [l]: { ...c.tr[l], base: copyHash(c) } } } : c;
}

/** Main text → the same text in language `l`, for a design made from this content (copy, questions, slide texts as shown) */
export function contentPairs(c, l) {
  if (!hasLang(c, l)) return [];
  const a = carouselSlides(c), b = carouselSlides(langView(c, l)), cp = c.copy || {}, tp = c.tr[l].copy || {}, f = c.formula || {}, t = c.tr[l];
  const out = [[cp.hook, tp.hook], [cp.body, tp.body], [cp.cta, tp.cta], [cp.caption, tp.caption], [f.coverQ, t.coverQ], [f.closeQ, t.closeQ]];
  a.forEach((s, i) => { const o = b[i] || {}; out.push([s.title, o.title], [s.body, o.body]); });
  return out.map(([x, y]) => [str(x).trim(), str(y).trim()]).filter(([x, y]) => x && y);
}
/** Text as design texts are matched to the content: lowercase, spaces collapsed, no surrounding quotes */
export const pairKey = (s) => str(s).toLowerCase().replace(/\s+/g, ' ').replace(/^["“”'‘’«»\s]+|["“”'‘’«»\s]+$/g, '').trim();

/* ---------- the content's languages: English, Arabic or both ---------- */
export const otherOf = (l) => (l === 'ar' ? 'en' : 'ar');
/** Arabic when the main copy is written mostly in Arabic letters, English when mostly Latin, else null */
export function detectLang(c) {
  const x = c || {}, cp = x.copy || {}, f = x.formula || {};
  const t = [cp.hook, cp.body, cp.cta, cp.caption, f.coverQ, f.closeQ, ...(x.slides || []).flatMap((s) => [s.title, s.body])].map(str).join(' ');
  const ar = (t.match(/[؀-ۿ]/g) || []).length, lat = (t.match(/[A-Za-z]/g) || []).length;
  return ar || lat ? (ar > lat ? 'ar' : 'en') : null;
}
/** The content's main language: the one picked (content.lang), else what its copy is written in, else the brand's */
export const contentLang = (c, brand) => (c && (c.lang === 'en' || c.lang === 'ar') ? c.lang : detectLang(c) || mainLang(brand));
/** 'en', 'ar' or 'both' (the main language with the other one added) */
export const langMode = (c, brand) => { const m = contentLang(c, brand); return hasLang(c, otherOf(m)) ? 'both' : m; };

/**
 * The content in English, Arabic or both. Both: the other language is added empty (the modal offers to translate it).
 * One language: the other one is removed; picking the added language promotes its copy to the main copy when it has text
 * (the old main copy is dropped), else the main copy just takes that language.
 */
export function setLangMode(c, pick, brand) {
  const m = contentLang(c, brand), o = otherOf(m);
  if (pick === 'both') return hasLang(c, o) ? { ...c, lang: m } : startLang({ ...c, lang: m }, o);
  if (pick !== 'en' && pick !== 'ar') return c;
  if (pick === o && langFilled(c, o)) {
    const t = c.tr[o], tr = { ...c.tr }; delete tr[o];
    return { ...c, lang: o, copy: { ...t.copy }, slides: (t.slides || []).map((s) => ({ ...s })), formula: { ...(c.formula || {}), coverQ: str(t.coverQ), closeQ: str(t.closeQ) }, tr };
  }
  return { ...dropLang(c, o), lang: pick };
}
