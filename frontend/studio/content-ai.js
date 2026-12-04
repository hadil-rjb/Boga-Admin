/* ============================================================
   Studio Content AI: pure helpers for the AI rail (no DOM). Builds the POST /ai/social-content body from the content
   and the brand, validates what comes back (it is untrusted text) and works out what Use / Insert / Fix would write,
   so the UI never overwrites a field without a visible, undoable step. Unit-tested (content-ai.test.js).
   ============================================================ */
import { carouselSlides, newSlide, migrateSlideType, sourceOk, VALUE_TYPES, Q_TYPES } from './content-model.js';

const str = (v) => (v == null ? '' : String(v));
const clip = (v, n) => str(v).slice(0, n);
const NETS = ['ig', 'li', 'x', 'fb', 'tt', 'tg', 'yt'];

/** Field label (rail and menu) -> content path; the server names fields hook/body/cta/caption/slides */
export const AI_FIELDS = { hook: 'copy.hook', body: 'copy.body', cta: 'copy.cta', caption: 'copy.caption' };
export const AI_FIELD_LABEL = { hook: 'Hook', body: 'Body', cta: 'Call to action', caption: 'Caption', slides: 'Slides', coverQ: 'Cover question', closeQ: 'Closing question' };
/** The question helper's fields (rail cards) -> content path */
export const Q_FIELDS = { coverQ: 'formula.coverQ', closeQ: 'formula.closeQ' };
/** Field ✦ menu: label and what it sends (`style` set means action 'improve') */
export const FIELD_STYLES = [['suggest', 'Suggest'], ['improve', 'Improve'], ['shorter', 'Shorter'], ['punchier', 'Punchier'], ['voice', 'Match brand voice']];
/** Only body and caption take Insert (append on a new line) */
export const canInsert = (field) => field === 'body' || field === 'caption';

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

/** The field menu choice as a request: Suggest asks for options for that field, the rest improve the typed text */
export function fieldRequest(field, mode, content, brand) {
  const path = Object.hasOwn(AI_FIELDS, field) ? AI_FIELDS[field] : null; if (!path) return null;
  const text = path.split('.').reduce((x, k) => (x == null ? x : x[k]), content) || '';
  if (mode === 'suggest') return aiRequest(field === 'hook' ? 'hooks' : field, content, brand);
  return aiRequest('improve', content, brand, { field, text, style: mode });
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

/** The six gem patterns of the Content Formula (each value slide carries one) */
export const GEM_PATTERNS = { last: 'The last time it happened', number: 'The number made real', daily: 'The link to daily life', why: 'The simple why', turn: 'The turning point', who: 'Who is behind it' };

/** Gems from a response: known pattern and some text, at most 5 */
export function cleanGems(r) {
  return ((r && r.gems) || []).filter((g) => g && typeof g === 'object' && Object.hasOwn(GEM_PATTERNS, g.pattern) && str(g.text).trim())
    .map((g) => ({ pattern: g.pattern, text: str(g.text).trim() })).slice(0, 5);
}

/** The 'gems' request: the normal body plus the content's sources (label and link) as facts to build on */
export function gemsRequest(content, brand) {
  const body = aiRequest('gems', content, brand);
  const sources = ((content && content.sources) || []).filter(sourceOk).map((s) => clip(`${str(s.label).trim()} ${str(s.url).trim()}`.trim(), 200)).slice(0, 8);
  if (sources.length) body.sources = sources;
  return body;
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

/**
 * The slide list with a gem placed: { slides, index }. It goes into the body of the first empty value slide
 * (why/story/timeline/didyouknow/comparison), else a new Did you know slide before a closing take (or at the end).
 * Other slides stay the same objects.
 */
export function placeGem(list, text) {
  const L = (list || []).slice(), t = str(text).trim();
  const empty = (s) => !str(s.title).trim() && !str(s.body).trim();
  const i = L.findIndex((s) => s && VALUE_TYPES.includes(migrateSlideType(s.type)) && empty(s));
  if (i >= 0) { L[i] = { ...L[i], body: t }; return { slides: L, index: i }; }
  const last = L[L.length - 1], at = last && migrateSlideType(last.type) === 'take' ? L.length - 1 : L.length;
  L.splice(at, 0, newSlide('didyouknow', { body: t }));
  return { slides: L, index: at };
}

/** Issues from a response; `fixable` when the field is a text field and a fix is given (slides: shown without Fix) */
export function cleanIssues(r) {
  return ((r && r.issues) || []).filter((i) => i && typeof i === 'object' && str(i.problem).trim()).map((i) => {
    const field = str(i.field), fix = str(i.fix).trim();
    return { field, problem: str(i.problem).trim(), fix, fixable: Object.hasOwn(AI_FIELDS, field) && !!fix };
  });
}

/** The text a field gets from Use (replace) or Insert (append on a new line); `prev` stays for Undo */
export function applyText(current, text, mode) {
  const cur = str(current), t = str(text);
  if (mode === 'insert') return cur.trim() ? cur.replace(/\s+$/, '') + '\n' + t : t;
  return t;
}

/** A user-facing message for a failed call; a missing key points to Settings → AI */
export function aiError(e) {
  const m = (e && e.message) || 'The AI could not answer';
  return /api key|settings → ai/i.test(m) ? 'No AI key yet. Add a key in Settings → AI assistant to use suggestions.' : m;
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

/**
 * What the Studio Agent is asked when content is sent to Studio with AI: design the post from scratch on a blank
 * canvas, in the brand's style, with the content's words exactly (the caption stays out: it is the post text).
 */
export function agentDesignPrompt(content, brand = {}, { ratio = '4:5', note = '' } = {}) {
  const c = content || {}, b = (c.brief || {}), cp = (c.copy || {}), q = (v) => `“${str(v).trim()}”`;
  const carousel = b.format === 'carousel', slides = carousel ? carouselSlides(c).filter((s) => str(s.title).trim() || str(s.body).trim()) : [];
  const what = carousel && slides.length > 1 ? `a ${slides.length}-slide carousel` : 'a single post';
  const lines = [
    `Design ${what} (${ratio}) for ${str(brand.name).trim() || 'our brand'} from scratch on this blank canvas: no template.`,
    'Use our brand style: apply the brand background, our colours, fonts and logo from the design system, and a clear hierarchy with plenty of space.',
    'Use this text exactly as written (fix nothing, add no claims):',
  ];
  if (slides.length > 1) slides.forEach((s, i) => lines.push(`Slide ${i + 1}${s.type ? ` (${s.type})` : ''}: ${q(s.title)}${str(s.body).trim() ? ` — ${q(s.body)}` : ''}`));
  else {
    if (str(cp.hook).trim()) lines.push(`Headline: ${q(cp.hook)}`);
    if (str(cp.body).trim()) lines.push(`Body: ${q(cp.body)}`);
    if (str(cp.cta).trim()) lines.push(`Call to action: ${q(cp.cta)}`);
  }
  const ctx = [b.objective && `Goal: ${str(b.objective)}`, b.audience && `Audience: ${str(b.audience).slice(0, 200)}`, b.message && `Key message: ${str(b.message).slice(0, 200)}`].filter(Boolean);
  if (ctx.length) lines.push(ctx.join('. ') + '.');
  if (str(note).trim()) lines.push(`Style note: ${str(note).trim().slice(0, 300)}`);
  lines.push('When done, look at each slide (view_slide) and run check_design, then fix anything that is cut off, too small, low in contrast or off-brand.');
  return lines.join('\n');
}
