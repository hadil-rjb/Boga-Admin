/* ============================================================
   Studio Content AI: pure helpers for the content modal's AI (no DOM). Builds the POST /ai/social-content body from the
   content and the brand, validates what comes back (it is untrusted text) and works out what Generate / Regenerate and
   a formula check's Fix write, so every AI change is one visible, undoable step. Unit-tested (content-ai.test.js).
   ============================================================ */
import { carouselSlides, newSlide, migrateSlideType, Q_TYPES } from './content-model.js';
import { coverQuestion, captionStartsWithQ, hasGemDetail } from './formula-check.js';
import { LANG_NAME } from './content-lang.js';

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
    lang: LANG_NAME[c.__lang] || LANG_NAME[c.lang] || clip(b.lang, 40) || 'English', audience: clip(b.audience, 300), cta: clip(b.cta, 200), hashtags: clip(b.hashtags, 400),
    networks: ((c.brief || {}).pf || []).filter((k) => NETS.includes(k)).slice(0, 7),
    brief: { ...Object.fromEntries(['idea', 'objective', 'audience', 'message', 'format', 'inspo', 'risk'].map((k) => [k, clip((c.brief || {})[k], 2000)])), type: clip((c.formula || {}).type, 20) },
    copy: Object.fromEntries(['hook', 'body', 'cta', 'caption'].map((k) => [k, clip((c.copy || {})[k], 2200)])),
    slides: carouselSlides(c).slice(0, 30).map((s) => ({ type: str(s.type), title: clip(s.title, 300), body: clip(s.body, 1000) })),
  };
  if (extra.field) body.field = extra.field;
  if (extra.text != null) body.text = clip(extra.text, 2200);
  if (extra.style) body.style = extra.style;
  return body;
}

/** Translate: the main copy (with its cover and closing questions) and slide texts, to be written in language `to` */
export function translateRequest(content, brand = {}, to = 'ar') {
  const c = { ...(content || {}), __lang: to }; // the language the answer is written in
  const body = aiRequest('translate', c, brand || {}), f = c.formula || {};
  body.copy = { ...body.copy, coverQ: clip(f.coverQ, 200), closeQ: clip(f.closeQ, 200) };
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

/**
 * What Undo after Generate / Regenerate puts back: the copy, the slides, the brief's audience / key message, the cover
 * and closing questions (the formula auto-fix may write them) and the status
 */
export function copySnapshot(content) {
  const c = content || {}, b = c.brief || {}, f = c.formula || {};
  return { copy: { ...(c.copy || {}) }, slides: (c.slides || []).map((s) => ({ ...s })), audience: b.audience, message: b.message, coverQ: f.coverQ, closeQ: f.closeQ, status: c.status };
}
/** A copy of the content with a snapshot put back (Writing goes back to Idea only when the snapshot was an Idea) */
export function restoreCopy(content, snap) {
  const c = { ...content, brief: { ...(content.brief || {}), audience: snap.audience, message: snap.message }, copy: { ...snap.copy }, slides: snap.slides.map((s) => ({ ...s })) };
  if ('coverQ' in snap || 'closeQ' in snap) {
    const f = { ...(content.formula || {}) };
    for (const k of ['coverQ', 'closeQ']) { if (snap[k] === undefined) delete f[k]; else f[k] = snap[k]; }
    c.formula = f;
  }
  if (snap.status === 'Idea' && c.status === 'Writing') c.status = 'Idea';
  return c;
}

/* ---------- Generate to the formula: deterministic fixes, then at most 2 AI fixes, one Undo ---------- */
const NUM_WORDS = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const NUM_RX = new RegExp(String.raw`(?<![\p{L}\p{N}-])(${Object.keys(NUM_WORDS).join('|')})(?![\p{L}\p{N}-])`, 'iu');

/**
 * The safe, meaning-keeping fixes after Generate: the caption gets the cover question (the same one check 9 reads) as
 * line 1, moved up rather than repeated; a single post's body with no concrete detail gets its first spelled-out number
 * (two to twelve) in digits. Returns { content, fixed } (fixed: the fields changed; the same content when none).
 */
export function autoFormula(content) {
  let c = content || {}; const fixed = [];
  const q = coverQuestion(c), cap = str((c.copy || {}).caption).trim();
  if (q && cap && !captionStartsWithQ(cap, q)) {
    const rest = cap.split('\n').map((l) => (l.includes(q) ? l.replace(q, '').trim() || null : l)).filter((l) => l !== null);
    c = { ...c, copy: { ...c.copy, caption: [q, ...rest].join('\n') } }; fixed.push('caption');
  }
  const body = str((c.copy || {}).body);
  if ((c.brief || {}).format !== 'carousel' && body.trim() && !hasGemDetail(body) && NUM_RX.test(body)) {
    c = { ...c, copy: { ...c.copy, body: body.replace(NUM_RX, (w) => String(NUM_WORDS[w.toLowerCase()])) } }; fixed.push('body');
  }
  return { content: c, fixed };
}

/** A copy of the content with an AI fix written into its field (copy field or cover / closing question); unknown field: unchanged */
export function applyFix(content, field, text) {
  const path = AI_FIELDS[field] || Q_FIELDS[field]; if (!path) return content;
  const [k1, k2] = path.split('.');
  return { ...content, [k1]: { ...(content[k1] || {}), [k2]: str(text) } };
}

/** The next check the AI should fix after Generate: failing before warning, with a fix field not tried yet; null when none */
export function nextFix(result, tried = new Set()) {
  const open = ((result && result.checks) || []).filter((x) => (x.status === 'fail' || x.status === 'warn') && x.fix && !tried.has(x.fix));
  return open.find((x) => x.status === 'fail') || open[0] || null;
}

/** The toast after Generate: "Copy generated · Formula 7/7", or "… · Formula 6/7 — 1 check left" */
export function formulaToast(regen, r) {
  const left = r.total - r.score;
  return `Copy ${regen ? 'regenerated' : 'generated'} · Formula ${r.score}/${r.total}${left > 0 ? ` — ${left} check${left > 1 ? 's' : ''} left` : ''}`;
}

/**
 * What the Studio Agent is asked when content is sent to Studio with AI: design the post from scratch on a blank
 * canvas, in the brand's style, with the content's words exactly (the caption stays out: it is the post text).
 */
/**
 * Creative directions for a design the agent makes from content: one is picked per send (pickDirection), never one of
 * the last ones, so two posts in a row never share a layout. Each fits inside any brand's rules.
 */
export const DIRECTIONS = [
  { id: 'poster', for: ['picture', 'graphic'], text: 'Poster: the focal visual fills the top two thirds; headline and supporting line stacked at the bottom, big and tight.' },
  { id: 'split', for: ['picture', 'graphic'], text: 'Split: the text on one side, a bold visual (a card, an icon cluster or a picture) on the other, filling its half.' },
  { id: 'giant', for: ['graphic', 'text'], text: 'Giant word or number: one oversized figure or word from the message as the focal point, the headline beside or under it.' },
  { id: 'card', for: ['picture', 'graphic', 'text'], text: 'Floating card: the message inside a card or panel over the background, with depth (shadow, a slight angle or a crop off the edge).' },
  { id: 'chart', for: ['graphic'], data: true, text: 'Chart story: a simple drawn chart (bars, a line or candles) that shows the hook at a glance, the headline above it.' },
  { id: 'type', for: ['text'], text: 'Type poster: no illustration; a very large headline set in two weights or sizes, one key word in the accent colour, strong negative space.' },
  { id: 'diagonal', for: ['picture', 'graphic'], text: 'Diagonal: the focal visual and the text on a diagonal, an angled crop or band that gives motion.' },
  { id: 'frame', for: ['picture', 'graphic', 'text'], text: 'Framed: a thin frame, bracket or highlight shape around the key visual or word, the headline under it, centred.' },
];
/**
 * A direction not among the recent ones (ids, newest first); `rand` in [0, 1). visual: 'picture' | 'graphic' | 'text', only the
 * directions made for it; a chart only when the content has figures; full: a picture that covers the page. An element is placed like a picture.
 */
export function pickDirection(recent = [], rand = Math.random, { visual, content, full } = {}) {
  const c = content || {}, cp = c.copy || {}, figures = /\d/.test([cp.hook, cp.body, (c.brief || {}).message].join(' '));
  const kind = visual === 'element' ? 'picture' : visual, fit = DIRECTIONS.filter((d) => (!visual || d.for.includes(kind)) && (!visual || !d.data || figures) && (!full || ['poster', 'card', 'frame'].includes(d.id)));
  const used = new Set((recent || []).slice(0, 4)), pool = fit.filter((d) => !used.has(d.id)), list = pool.length ? pool : fit;
  return list[Math.min(list.length - 1, Math.floor(rand() * list.length))];
}

/** How a design in Arabic is laid out: right to left, like a native Arabic post (not an English layout with Arabic words) */
export const ARABIC_LAYOUT = [
  'This post is in Arabic: lay it out right to left, like a native Arabic post.',
  '- Every Arabic text layer: dir "rtl", align "right" (or "center" for a centred composition), anchored on the right margin; the eye starts top right.',
  '- Use the brand\'s Arabic font (or Cairo / Tajawal), letter spacing 0, line height about 1.3 for headlines and 1.5 for small text. Arabic needs a slightly larger size than Latin to read the same.',
  '- Mirror the layout: the headline block and the visual focus sit on the right; the risk line (disclaimer) at the bottom right, right aligned, with a line break after each sentence; the link or handle at the bottom left, left aligned.',
  '- Keep Latin words (brand names, tickers, links) inside the Arabic text as they are; never put the period of an Arabic sentence at the start of a line.',
].join('\n');

/**
 * The Studio Agent's brief for a design from content. The texts that go on the image are given word for word: the
 * headline (the hook), the supporting line (the body), a small call to action, and the risk line exactly as written as
 * the disclaimer. `visual`: the kind chosen ('element', 'picture', 'graphic', 'text'), `layer`: the id of a full picture
 * already on the canvas, `layers`: those of elements, `back`: the name of the brand background already there, `inspo`: how many inspiration pictures go with the message. `direction` (from DIRECTIONS) and `avoid` (background ids used lately) keep every design different.
 */
export function agentDesignPrompt(content, brand = {}, { ratio = '4:5', note = '', direction = null, avoid = [], visual = '', layer = '', layers = [], back = '', inspo = 0 } = {}) {
  const c = content || {}, b = (c.brief || {}), cp = (c.copy || {}), q = (v) => `“${str(v).trim()}”`;
  const words = (v) => str(v).trim().split(/\s+/).filter(Boolean).length;
  const carousel = b.format === 'carousel', slides = carousel ? carouselSlides(c).filter((s) => str(s.title).trim() || str(s.body).trim()) : [];
  const what = carousel && slides.length > 1 ? `a ${slides.length}-slide carousel` : 'a single post';
  const risk = str(b.risk).trim();
  const lines = [
    `Design ${what} (${ratio}) for ${str(brand.name).trim() || 'our brand'} from scratch on this blank canvas: no template.`,
    'Use our brand style: the brand colours, fonts and logo from the design system. Write every text in the language it is given in (Arabic reads right to left).',
    'Keep the image simple and bold: one focal visual, one big headline, lots of empty space. No paragraphs on the image.',
  ];
  const topic = [str(c.title).trim() && !/^untitled/i.test(str(c.title).trim()) && `What it is about: ${q(str(c.title).slice(0, 160))}`, str(b.idea).trim() && `the idea: ${q(str(b.idea).slice(0, 300))}`].filter(Boolean).join('; ');
  if (topic) lines.push(`${topic}. Someone who scrolls past must get that topic at first sight, from the visual and the headline together.`);
  if (slides.length > 1) {
    lines.push('Slide text (one idea per slide; a title of 8 words or fewer and at most 20 words in all per slide — shorten longer text, keep the meaning, add no claims):');
    slides.forEach((s, i) => lines.push(`Slide ${i + 1}${s.type ? ` (${s.type})` : ''}: ${q(s.title)}${str(s.body).trim() ? ` — ${q(s.body)}` : ''}${words(s.title) + words(s.body) > 20 ? ' (shorten)' : ''}`));
  } else {
    const hook = str(cp.hook).trim(), body = str(cp.body).trim();
    if (hook) lines.push(words(hook) <= 10 ? `Headline (word for word): ${q(hook)}` : `Headline: shorten this to 10 words or fewer for the image, keep the meaning and the brand voice, add no claims: ${q(hook)}`);
    else lines.push('Headline: none written yet. Write one of 6 words or fewer about this very topic, in the brand voice, without any claim or figure that is not given here.');
    if (body) lines.push(words(body) <= 16 ? `Supporting line under the headline, smaller and lighter (word for word): ${q(body)}` : `Supporting line under the headline, smaller and lighter: shorten this to 16 words or fewer, keep the meaning: ${q(body.slice(0, 600))}`);
    else if (str(b.message).trim()) lines.push(`Supporting line under the headline, 12 words or fewer, from the key message: ${q(str(b.message).slice(0, 200))}`);
    if (hook && words(hook) >= 3) lines.push('Put the one key word of the headline in the brand accent colour.');
    if (str(cp.cta).trim()) lines.push(`Call to action or link (small, in a corner): ${q(cp.cta)}`);
  }
  if (risk) lines.push(`Risk line (the disclaimer), small and readable at the bottom of ${slides.length > 1 ? 'every slide' : 'the image'}, exactly as written — no other disclaimer text, replace any the brand usually shows: ${q(risk.slice(0, 300))}`);
  const onImage = [cp.hook, cp.body, cp.cta, b.risk, ...slides.flatMap((x) => [x.title, x.body])].map(str).join(' ');
  if ((onImage.match(/[\u0600-\u06FF]/g) || []).length > (onImage.match(/[A-Za-z]/g) || []).length) lines.push(ARABIC_LAYOUT);
  const ctx = [b.objective && `Goal: ${str(b.objective)}`, b.audience && `Audience: ${str(b.audience).slice(0, 200)}`, b.message && `Key message: ${str(b.message).slice(0, 200)}`].filter(Boolean);
  if (ctx.length) lines.push(ctx.join('. ') + '.');
  if (back) lines.push(`The brand's own background “${back}” is on the canvas already${slides.length > 1 ? ', on every slide' : ''}: keep it, don't apply another one and don't cover it with a full-size shape.`);
  else if (visual === 'element') lines.push("Start with one of the brand's own backgrounds (apply_brand_background) whose theme and mood fit the message; the element goes on it, so that the post is clearly this brand's.");
  if (visual === 'element' && layers.length) {
    lines.push(`The focal visual is ready: ${layers.length > 1 ? `${layers.length} cut-out elements without a background, layers ${layers.join(', ')} (the first is the hero)` : `a cut-out element without a background, layer ${layers[0]}`}${slides.length > 1 ? ', on slide 1' : ''}. Keep ${layers.length > 1 ? 'them' : 'it'}: the hero large (about half of the canvas or more), scaled in proportion, whole or boldly cropped by an edge; let it overlap the headline or stand behind a word when it stays readable. Add a soft shadow or a glow in the brand's colour so that it belongs to the background. Never put it in a box, hide, stretch or recolour it. Don't use generate_image${slides.length > 1 ? ' for slide 1' : ''}.`);
  } else if (visual === 'element') {
    lines.push(`The focal visual is an object without a background: make it with generate_image, cutout true, place "new", before you place the texts. In the prompt, describe one solid object, or one compact group, that names this topic at once for this brand and audience: what it is, its materials and colours, the angle, the light. No setting, no floor, no smoke or glow. Then set it large on the brand background, with a soft shadow. ${slides.length > 1 ? 'One for slide 1, at most one more for a slide that needs it.' : 'One is enough.'} If it comes out weak or off topic, make it once more with a clearer prompt; if none can be made, draw the visual with shapes and say so.`);
  } else if (visual === 'picture' && layer) {
    lines.push(`The focal visual is chosen already: it is on ${slides.length > 1 ? 'slide 1' : 'the canvas'} as layer ${layer} and covers the page. Keep it as the hero: you may move, scale or crop it, never hide, replace or recolour it. Don't make another picture${slides.length > 1 ? ' for slide 1' : ''} and don't apply a brand background over it. Put the texts where it is calm, over a soft gradient in the brand's dark or light colour when they need contrast, and the logo where it reads well.`);
    if (slides.length > 1) lines.push('Other slides: same colours and light as that picture, with the brand background or simple shapes.');
  } else if (visual === 'picture') {
    lines.push(`The focal visual is a picture: make it with generate_image (place "background", or "new" for an object on a brand background) before you place the texts. In the prompt, describe concrete things that show this topic at once, for this brand and audience: the main subject, one or two details, the setting, the light, and where it stays empty for the texts. Not a generic scene. ${slides.length > 1 ? 'One for slide 1, at most one more for a slide that needs it.' : 'One picture is enough.'} If it comes out weak or off topic, make it once more with a clearer prompt. If no picture can be made, draw the visual with shapes and say so.`);
  } else if (visual === 'graphic') lines.push("The focal visual is drawn: compose it from shapes, icons or a simple chart that show this very topic (several parts that make one clear object or idea, not a lone icon), large, in the brand colours. Don't use generate_image.");
  else if (visual === 'text') lines.push("Words only: the headline is the visual, set large with contrast in size and weight. No picture and no illustration. Don't use generate_image.");
  if (inspo) lines.push(`${inspo > 1 ? `${inspo} inspiration pictures are` : '1 inspiration picture is'} attached. Look first: take the kind of subject, the composition, the depth and the mood, and make them this brand's. Never copy words, logos or the exact picture.`);
  if (str(b.inspo).trim()) lines.push(`Inspiration (composition and mood only): ${str(b.inspo).trim().slice(0, 300)}`);
  if (direction && direction.text) lines.push(`Creative direction for this design (it wins over the brand's usual layout pattern, inside its colours, fonts and rules): ${direction.text}`);
  const av = (avoid || []).filter(Boolean).slice(0, 4);
  if (av.length && visual !== 'picture' && !back) lines.push(`Recent designs used these brand backgrounds: ${av.join(', ')}. Pick a different one (another theme if the brand has one) so this post looks new.`);
  if (str(note).trim()) lines.push(`Style note: ${str(note).trim().slice(0, 300)}`);
  lines.push('When done, look at each slide (view_slide) and run check_design, then fix anything that is cut off, too small, crowded, low in contrast or off-brand. If a slide feels busy, remove decoration rather than shrinking the text.');
  return lines.join('\n');
}
