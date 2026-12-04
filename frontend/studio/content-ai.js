/* ============================================================
   Studio Content AI: pure helpers for the content modal's AI (no DOM). Builds the POST /ai/social-content body from the
   content and the brand, validates what comes back (it is untrusted text) and works out what Generate / Regenerate and
   a formula check's Fix write, so every AI change is one visible, undoable step. Unit-tested (content-ai.test.js).
   ============================================================ */
import { carouselSlides, newSlide, migrateSlideType, Q_TYPES } from './content-model.js';

const str = (v) => (v == null ? '' : String(v));
const clip = (v, n) => str(v).slice(0, n);
const NETS = ['ig', 'li', 'x', 'fb', 'tt', 'tg', 'yt'];

/** Copy field -> content path; the server names fields hook/body/cta/caption/slides */
export const AI_FIELDS = { hook: 'copy.hook', body: 'copy.body', cta: 'copy.cta', caption: 'copy.caption' };
export const AI_FIELD_LABEL = { hook: 'Hook', body: 'Body', cta: 'Call to action', caption: 'Caption', slides: 'Slides', coverQ: 'Cover question', closeQ: 'Closing question' };
/** The cover / closing question fields -> content path */
export const Q_FIELDS = { coverQ: 'formula.coverQ', closeQ: 'formula.closeQ' };

/** The request body. `field`/`text`/`style` are only for 'improve'; slides are the ones the page shows (links resolved) */
export function aiRequest(action, content, brand = {}, extra = {}) {
  const c = content || {}, b = brand || {};
  const body = {
    action,
    // clipped to the server's SocialContentDto limits so long content never fails validation
    brand: clip(b.name, 120).trim() || 'Brand', voice: clip(b.voice, 2000), dos: clip(b.dos, 1000), donts: clip(b.donts, 1000),
    lang: clip(b.lang, 40) || 'English', audience: clip(b.audience, 300), cta: clip(b.cta, 200), hashtags: clip(b.hashtags, 400),
    networks: ((c.brief || {}).pf || []).filter((k) => NETS.includes(k)).slice(0, 7),
    brief: { ...Object.fromEntries(['idea', 'objective', 'audience', 'message', 'format'].map((k) => [k, clip((c.brief || {})[k], 2000)])), type: clip((c.formula || {}).type, 20) },
    copy: Object.fromEntries(['hook', 'body', 'cta', 'caption'].map((k) => [k, clip((c.copy || {})[k], 2200)])),
    slides: carouselSlides(c).slice(0, 30).map((s) => ({ type: str(s.type), title: clip(s.title, 300), body: clip(s.body, 1000) })),
  };
  if (extra.field) body.field = extra.field;
  if (extra.text != null) body.text = clip(extra.text, 2200);
  if (extra.style) body.style = extra.style;
  return body;
}

/**
 * "Fix with AI" on a failing formula check: { field, body } for the field the check names (check.fix), with the failing
 * reason first in the brand's dos so the rewrite fixes it. Hook, body, CTA and caption are improved (or suggested when
 * empty); the cover and closing questions ask for 3 questions of their hook type. null when the check has no fix.
 */
export function fixRequest(check, content, brand = {}) {
  const field = check && check.fix, b = brand || {};
  if (!field || !(Object.hasOwn(AI_FIELDS, field) || Object.hasOwn(Q_FIELDS, field))) return null;
  const note = `Fix this (${str(check.label) || 'formula check'}): ${clip(check.why, 400).trim()}`;
  const fixed = { ...b, dos: str(b.dos).trim() ? `${note}. ${str(b.dos)}` : note };
  if (field === 'coverQ' || field === 'closeQ') {
    const f = (content && content.formula) || {};
    return { field, body: questionsRequest(content, fixed, field === 'coverQ' ? 'cover' : 'close', field === 'coverQ' ? f.coverType : f.closeType) };
  }
  const text = AI_FIELDS[field].split('.').reduce((x, k) => (x == null ? x : x[k]), content) || '';
  return { field, body: str(text).trim() ? aiRequest('improve', content, fixed, { field, text, style: 'improve' }) : aiRequest(field === 'hook' ? 'hooks' : field, content, fixed) };
}

/** Suggestion strings from a response, cleaned (strings only, trimmed, no blanks) */
export function cleanSuggestions(r) {
  return ((r && r.suggestions) || []).map((s) => str(s).trim()).filter(Boolean);
}

/** Slides from a response: formula types (old ones mapped, unknown → why), never linked (AI text is not mirrored from hook/CTA) */
export function cleanSlides(r) {
  return ((r && r.slides) || []).filter((s) => s && typeof s === 'object').map((s) => ({
    type: migrateSlideType(s.type), title: str(s.title).trim(), body: str(s.body).trim(), linked: false,
  })).filter((s) => s.title || s.body);
}

/**
 * The 'questions' request for the cover or closing question (field cover|close): 3 questions of the hook type `qtype`
 * when it is allowed for that field (else any allowed type), built on the question typed so far.
 */
export function questionsRequest(content, brand, field, qtype) {
  if (!Object.hasOwn(Q_TYPES, field)) return null;
  const f = (content && content.formula) || {}, text = str(field === 'cover' ? f.coverQ : f.closeQ).trim();
  const body = aiRequest('questions', content, brand, { field, ...(text ? { text } : {}) });
  if (Q_TYPES[field].some(([k]) => k === qtype)) body.qtype = qtype;
  return body;
}

/** A user-facing message for a failed call; a missing key points to Settings → AI */
export function aiError(e) {
  const m = (e && e.message) || 'The AI could not answer';
  return /api key|settings → ai/i.test(m) ? 'No AI key yet. Add a key in Settings → AI assistant to use the AI.' : m;
}

/** One source of a proposal as a short line: a string stays, a { kind, label } becomes its label */
const sourceLine = (s) => (s && typeof s === 'object' ? str(s.label || s.kind) : str(s)).trim();

/** The 'draft' request: the normal body plus the proposal's angle, why and sources, clipped to the server's limits */
export function draftRequest(content, brand) {
  const body = aiRequest('draft', content, brand), st = (content && content.strategy) || {};
  const angle = clip(st.angle, 400).trim(), why = clip(st.why, 400).trim();
  const sources = (Array.isArray(st.sources) ? st.sources : []).map((s) => clip(sourceLine(s), 200)).filter(Boolean).slice(0, 8);
  if (angle) body.angle = angle;
  if (why) body.why = why;
  if (sources.length) body.sources = sources;
  return body;
}

/** A copy of the content with the draft filled into empty fields only (typed text stays); Idea becomes Writing */
export function applyDraft(content, draft) {
  const c = { ...content, brief: { ...(content.brief || {}) }, copy: { ...(content.copy || {}) } }, d = draft || {};
  const fill = (o, k, v) => { const t = str(v).trim(); if (t && !str(o[k]).trim()) o[k] = t; };
  for (const k of ['audience', 'message']) fill(c.brief, k, (d.brief || {})[k]);
  for (const k of ['hook', 'body', 'cta', 'caption']) fill(c.copy, k, (d.copy || {})[k]);
  if (!(content.slides || []).length) {
    const slides = cleanSlides(d).map((s) => newSlide(s.type, { title: s.title, body: s.body, linked: false }));
    if (slides.length) c.slides = slides;
  }
  if (c.status === 'Idea') c.status = 'Writing';
  return c;
}

const COPY_KEYS = ['hook', 'body', 'cta', 'caption'];
/** Hook, body, CTA and caption all empty (a CTA that is only the brand's default counts as empty): Generate, else Regenerate */
export function copyEmpty(content, brandCta = '') {
  const cp = (content && content.copy) || {}, def = str(brandCta).trim();
  return COPY_KEYS.every((k) => { const t = str(cp[k]).trim(); return !t || (k === 'cta' && !!def && t === def); });
}

/**
 * Generate / Regenerate: a copy of the content with the 'draft' answer in it. Hook, body, CTA and caption are replaced
 * (a field the AI left empty keeps its text), a carousel's slides are replaced by the new ones (when it sent some), an
 * empty key message / audience is filled; Idea becomes Writing. null when the answer has no copy at all.
 */
export function applyGenerated(content, draft) {
  const d = draft && typeof draft === 'object' ? draft : {}, dc = d.copy && typeof d.copy === 'object' ? d.copy : {};
  const next = Object.fromEntries(COPY_KEYS.map((k) => [k, str(dc[k]).trim()]));
  if (!COPY_KEYS.some((k) => next[k])) return null;
  const c = { ...content, brief: { ...(content.brief || {}) }, copy: { ...(content.copy || {}) } };
  for (const k of COPY_KEYS) if (next[k]) c.copy[k] = next[k];
  for (const k of ['audience', 'message']) { const t = str((d.brief || {})[k]).trim(); if (t && !str(c.brief[k]).trim()) c.brief[k] = t; }
  if (c.brief.format === 'carousel') {
    const slides = cleanSlides(d).map((s) => newSlide(s.type, { title: s.title, body: s.body, linked: false }));
    if (slides.length) c.slides = slides;
  }
  if (c.status === 'Idea') c.status = 'Writing';
  return c;
}

/** What Undo after Generate / Regenerate puts back: the copy, the slides, the brief's audience / key message, the status */
export function copySnapshot(content) {
  const c = content || {}, b = c.brief || {};
  return { copy: { ...(c.copy || {}) }, slides: (c.slides || []).map((s) => ({ ...s })), audience: b.audience, message: b.message, status: c.status };
}
/** A copy of the content with a snapshot put back (Writing goes back to Idea only when the snapshot was an Idea) */
export function restoreCopy(content, snap) {
  const c = { ...content, brief: { ...(content.brief || {}), audience: snap.audience, message: snap.message }, copy: { ...snap.copy }, slides: snap.slides.map((s) => ({ ...s })) };
  if (snap.status === 'Idea' && c.status === 'Writing') c.status = 'Idea';
  return c;
}

/**
 * What the Studio Agent is asked when content is sent to Studio with AI: design the post from scratch on a blank
 * canvas, in the brand's style, with the content's words exactly (the caption stays out: it is the post text).
 */
export function agentDesignPrompt(content, brand = {}, { ratio = '4:5', note = '' } = {}) {
  const c = content || {}, b = (c.brief || {}), cp = (c.copy || {}), q = (v) => `“${str(v).trim()}”`;
  const words = (v) => str(v).trim().split(/\s+/).filter(Boolean).length;
  const carousel = b.format === 'carousel', slides = carousel ? carouselSlides(c).filter((s) => str(s.title).trim() || str(s.body).trim()) : [];
  const what = carousel && slides.length > 1 ? `a ${slides.length}-slide carousel` : 'a single post';
  const lines = [
    `Design ${what} (${ratio}) for ${str(brand.name).trim() || 'our brand'} from scratch on this blank canvas: no template.`,
    'Use our brand style: the brand background, colours, fonts and logo from the design system.',
    'Keep the image simple and bold: one focal visual, one big headline (8 words or fewer), lots of empty space. At most 3 text blocks (headline, one short line, a small call to action) plus the logo. No paragraphs on the image.',
  ];
  if (slides.length > 1) {
    lines.push('Slide text (one idea per slide; a title of 8 words or fewer and at most 20 words in all per slide — shorten longer text, keep the meaning, add no claims):');
    slides.forEach((s, i) => lines.push(`Slide ${i + 1}${s.type ? ` (${s.type})` : ''}: ${q(s.title)}${str(s.body).trim() ? ` — ${q(s.body)}` : ''}${words(s.title) + words(s.body) > 20 ? ' (shorten)' : ''}`));
  } else {
    const hook = str(cp.hook).trim();
    if (hook) lines.push(words(hook) <= 8 ? `Headline: ${q(hook)}` : `Headline: shorten this to 8 words or fewer for the image, keep the meaning and the brand voice, add no claims: ${q(hook)}`);
    if (str(b.message).trim() || str(cp.body).trim()) lines.push('Optional supporting line (12 words or fewer), only if it helps: take it from the key message, not the whole body.');
    if (str(cp.cta).trim()) lines.push(`Call to action (small, optional): ${q(cp.cta)}`);
    if (str(cp.body).trim()) lines.push(`Context only, not on the image (it goes in the caption): ${q(str(cp.body).slice(0, 600))}`);
  }
  const ctx = [b.objective && `Goal: ${str(b.objective)}`, b.audience && `Audience: ${str(b.audience).slice(0, 200)}`, b.message && `Key message: ${str(b.message).slice(0, 200)}`].filter(Boolean);
  if (ctx.length) lines.push(ctx.join('. ') + '.');
  if (str(note).trim()) lines.push(`Style note: ${str(note).trim().slice(0, 300)}`);
  lines.push('When done, look at each slide (view_slide) and run check_design, then fix anything that is cut off, too small, crowded, low in contrast or off-brand. If a slide feels busy, remove text rather than shrinking it.');
  return lines.join('\n');
}
