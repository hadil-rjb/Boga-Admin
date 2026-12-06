/* ============================================================
   Studio Formula check: the Content Formula's 10 checks before a post is scheduled, with no DOM. checkContent(content,
   { brand, others }) returns { score, total, checks } where each check is pass | warn | fail | na with a one-line
   reason (why), where it is (where) and, when the AI can rewrite it, the field to fix (fix: hook, body, cta, caption,
   coverQ or closeQ). A single post skips the carousel-only checks (na, not counted in total). The risk warning and the
   swipe cue are only checked when the brand turns them on (brand.strategy.riskWarning / swipeCue). The phrase lists
   are ported from the content-formula skill's lint_post.py (EN/FR/AR/Darija). Form only: it cannot judge whether a gem
   is good or a fact true. Pure, unit-tested (formula-check.test.js).
   ============================================================ */
import { carouselSlides, coverRotation, slideWords, sourceOk, VALUE_TYPES, SLIDE_WORDS } from './content-model.js';

const str = (v) => (v == null ? '' : String(v));

/* Python's \b is Unicode-aware (é, ع are word characters); JS's is ASCII-only, so \b becomes a Unicode word boundary */
const W = '[\\p{L}\\p{M}\\p{N}_]';
const B = `(?:(?<=${W})(?!${W})|(?<!${W})(?=${W}))`;
const rx = (src, flags = 'iu') => new RegExp(src.replace(/\\b/g, B), flags);

/** [regex, label, severity]: 'fail' is a red line, 'warn' needs a human look */
export const BANNED = [
  [String.raw`\b(buy|sell)\s+(now|today|gold|oil|bitcoin|btc|eth|the dip|this)\b`, 'buy/sell call', 'fail'],
  [String.raw`\b(go long|go short|enter (a|the) trade|open a (position|trade))\b`, 'trade instruction', 'fail'],
  [String.raw`\bwould you (buy|sell|trade|invest|go long|short)\b`, 'trading-intent question', 'fail'],
  [String.raw`\b(are|will) you (buying|selling|trading|investing)\b`, 'trading-intent question', 'fail'],
  [String.raw`\bcomment\s+['"]?(yes|no|1|🔥|me)\b`, 'engagement bait', 'fail'],
  [String.raw`\b(tag a friend who|like if you|double tap if)\b`, 'engagement bait', 'fail'],
  [String.raw`\b(guaranteed?|risk[- ]free|no risk|sure profit|easy money|can'?t lose)\b`, 'profit/guarantee claim', 'fail'],
  [String.raw`\b(profits?|returns?|gains?)\s+(of|up to)\s+\d`, 'profit claim', 'fail'],
  [String.raw`\b(don'?t miss|act now|last chance|before it'?s too late|hurry|limited time)\b`, 'urgency', 'fail'],
  [String.raw`\bwill (hit|reach|rise|fall|drop|crash|soar|surge|climb)\b`, 'forecast', 'fail'],
  [String.raw`\b(is going to|set to|poised to|expected to) (hit|reach|rise|fall|drop|crash|soar|surge)\b`, 'forecast', 'warn'],
  [String.raw`\b(price target|target price|next stop)\b`, 'forecast', 'fail'],
  [String.raw`\b(keep an eye on|watch|don'?t sleep on|check out|look at)\s+\$[A-Z]{1,5}\b`, 'ticker next to a call to action', 'fail'],
  // French
  [String.raw`\b(achetez|vendez|achète|vends)\b`, 'buy/sell call (FR)', 'fail'],
  [String.raw`\b(garanti|sans risque|profit assuré|ne ratez pas|dernière chance)\b`, 'guarantee/urgency (FR)', 'fail'],
  // Arabic / Darija
  ['(ربح مضمون|بلا مخاطر|بدون مخاطر|فلوس ساهلة|مضمون)', 'guarantee (AR/Darija)', 'fail'],
  ['(شري دابا|اشري دابا|بيع دابا|اشتر الآن|بع الآن)', 'buy/sell call (AR/Darija)', 'fail'],
].map(([src, label, sev]) => ({ re: rx(src, 'giu'), label, sev }));

export const PRICE_PRED_Q = rx(String.raw`\b(will|could|can)\b[^?]{0,60}\b(hit|reach|break|top|go above|go below|record|rise|fall)\b[^?]*\?`);
const TRADE_Q = rx(String.raw`\b(would you (buy|sell|trade|invest|go long|short)|(are|will) you (buying|selling|trading|investing))\b`);
export const SENSITIVE = rx(String.raw`\b(war|invasion|sanction|election|ceasefire|missile|strike on|coup)\b`);
export const SIDE_Q = rx(String.raw`\b(who is right|who'?s right|which side|do you support|are you with|who should win)\b`);
export const SWIPE = /(swipe|→|➡|>>|next slide|glisse|اسحب)/iu;
export const RISK = /(risk warning|risk disclaimer|high risk|cfds? are complex|avertissement|تحذير|مخاطر)/iu;
/**
 * A concrete detail for the gem check (single posts): any number, a month, a weekday or a year. Broader than NUMBER,
 * which only flags facts that need a source; "3 things on screen" or "every January" is a concrete detail too.
 */
const MONTHS = String.raw`jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sep(t(ember)?)?|oct(ober)?|nov(ember)?|dec(ember)?|janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[uû]t|septembre|octobre|novembre|d[ée]cembre`;
const DAYS = String.raw`monday|tuesday|wednesday|thursday|friday|saturday|sunday|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche`;
const GEM_DETAIL = new RegExp(String.raw`\d|[٠-٩]|\b(${MONTHS}|${DAYS})\b`, 'i');
export const hasGemDetail = (t) => GEM_DETAIL.test(str(t));
export const NUMBER = rx(String.raw`(\$\s?\d|\d[\d,.]*\s?%|\b(1[89]|20)\d{2}\b|\b\d[\d,.]{2,}\b|\b\d+(\.\d+)?\s?(metres|meters|m|km|kg|tonnes|tons|ounces|oz|million|billion|trillion|bn|mn|x)\b)`);
const GUESS = rx(String.raw`\bguess\b|\bdevine[zr]?\b|خمن`);
const OPTIONS = rx(String.raw`\b[abc]\)|\b(or|ou)\b|أو|,|/`);
const ANSWER = /(answer|réponse|reponse|الجواب|الإجابة)/iu;

const hasQ = (t) => /[?؟]/.test(str(t));
/** The first question sentence in a text, or '' */
const firstQ = (t) => { const m = str(t).match(/[^.!?؟\n]*[?؟]/u); return m ? m[0].trim() : ''; };
const questions = (t) => str(t).match(/[^.!?؟\n]*[?؟]/gu) || [];
const norm = (t) => str(t).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const text = (s) => `${str(s && s.title)} ${str(s && s.body)}`.trim();
const STOP = new Set(['the', 'and', 'for', 'with', 'from', 'this', 'that', 'what', 'why', 'how', 'les', 'des', 'une', 'pour', 'avec', 'dans']);

/** The labels the Checks panel shows, by check number */
export const CHECK_LABELS = {
  1: 'Cover question', 2: 'Guess is revealed', 3: 'Slide 2 headline', 4: 'A gem', 5: 'Words per slide',
  6: 'Closing question', 7: 'Sources', 8: 'Banned phrases', 9: 'Caption starts with the question', 10: 'Carousel first',
};
/**
 * The cover question checks 1 and 9 use: the cover question field, else the first question in the hook (single post)
 * or slide 1 (carousel); '' when there is none. Generate's auto-fix puts it first in the caption.
 */
export function coverQuestion(content) {
  const c = content || {}, f = c.formula || {};
  const first = (c.brief || {}).format === 'carousel' ? text(carouselSlides(c)[0]) : str((c.copy || {}).hook);
  return str(f.coverQ).trim() || firstQ(first);
}
/** Caption line 1 repeats the cover question (check 9) */
export const captionStartsWithQ = (caption, q) => { const line1 = str(caption).trim().split('\n')[0].trim(); return !!str(q).trim() && hasQ(line1) && norm(line1).includes(norm(q)); };

const IDS = { 1: 'cover', 2: 'guess', 3: 'slide2', 4: 'gem', 5: 'words', 6: 'closer', 7: 'sources', 8: 'banned', 9: 'caption', 10: 'reel' };

/**
 * The Content Formula checks for one piece of content. `brand.strategy.riskWarning` (a non-empty wording) turns the
 * risk-warning check on, `brand.strategy.swipeCue` the swipe cue; `others` (the brand's other contents) feeds the
 * cover hook-type rotation. Returns { score, total, checks } (score = passes out of the applicable checks).
 */
export function checkContent(content, { brand, others } = {}) {
  const c = content || {}, copy = c.copy || {}, f = c.formula || {}, st = (brand && brand.strategy) || {};
  const carousel = (c.brief || {}).format === 'carousel';
  const slides = carousel ? carouselSlides(c) : [];
  const n = slides.length, last = slides[n - 1];
  const risk = str(st.riskWarning).trim(), swipeOn = st.swipeCue === true;
  const out = [];
  const add = (num, status, why, o = {}) => out.push({ id: IDS[num], n: num, label: CHECK_LABELS[num], status, why, ...o });

  /* 1. Cover question, and hook types rotating */
  const coverText = carousel ? `${text(slides[0])} ${str(f.coverQ)}` : `${str(copy.hook)} ${str(f.coverQ)}`;
  const coverQ = coverQuestion(c);
  if (!hasQ(coverText)) add(1, 'fail', carousel ? 'Slide 1 has no question. Quick readers have nothing to answer.' : 'The hook has no question. Quick readers have nothing to answer.', { where: carousel ? 'Slide 1' : 'Hook', fix: 'coverQ' });
  else {
    const rot = coverRotation(others || [], c);
    if (rot) add(1, 'warn', rot, { where: 'Cover question', fix: 'coverQ' });
    else add(1, 'pass', 'The cover asks a question people can answer without swiping.');
  }

  /* 2. A guess cover has options and a later slide reveals the answer (warn only) */
  const guess = f.coverType === 'guess' || GUESS.test(coverText);
  if (!carousel) add(2, 'na', 'Single post: no later slide to reveal a guess.');
  else if (!guess) add(2, 'na', 'The cover is not a guess.');
  else {
    const opts = OPTIONS.test(coverQ || coverText), reveal = slides.slice(1).some((s) => ANSWER.test(text(s)));
    if (!opts) add(2, 'warn', 'Guess cover: give the options (A, B or C).', { where: 'Slide 1', fix: 'coverQ' });
    else if (!reveal) add(2, 'warn', 'Guess cover: label the answer on a later slide ("The answer: …").', { where: 'Slides' });
    else add(2, 'pass', 'The guess has options and a later slide reveals it.');
  }

  /* 3. Slide 2 stands on its own: a headline naming the subject */
  if (!carousel) add(3, 'na', 'Single post: no slide 2.');
  else if (n < 2) add(3, 'fail', 'Add slide 2: Instagram often re-serves a carousel from it.', { where: 'Slide 2' });
  else {
    const h2 = str(slides[1].title).trim();
    const keys = norm(c.title).split(' ').filter((k) => k.length > 2 && !STOP.has(k));
    if (!h2) add(3, 'fail', 'Slide 2 has no headline. It must stand on its own: name the subject.', { where: 'Slide 2' });
    else if (keys.length && !keys.some((k) => norm(`${h2} ${slides[1].body}`).includes(k))) add(3, 'warn', `Slide 2's headline doesn't name the subject (${str(c.title).trim()}).`, { where: 'Slide 2' });
    else add(3, 'pass', 'Slide 2 has its own headline.');
  }

  /* 4. A gem: a value slide, or a body with a number or date (warn) */
  const vals = slides.filter((s) => VALUE_TYPES.includes(s.type) && text(s));
  const factual = !carousel && hasGemDetail(copy.body);
  if (vals.length) add(4, 'pass', `${vals.length} value slide${vals.length > 1 ? 's' : ''}. Make sure each carries a real gem.`);
  else if (factual) add(4, 'pass', 'The body has a concrete detail (a number or a date). Make sure it is a gem worth saving.');
  else add(4, 'warn', carousel ? 'No value slide (why, story, timeline, did you know, comparison): add one with a gem.' : 'No gem yet: add one concrete detail with a number or a date (written in digits) to the body.', carousel ? { where: 'Slides' } : { where: 'Body', fix: 'body' });

  /* 5. Words per slide (15–25, 40 max); risk warning and swipe cue when the brand turns them on */
  const strip = (t) => (risk ? str(t).split(risk).join(' ') : str(t));
  const units = carousel ? slides.map((s, i) => ({ where: `Slide ${i + 1}`, s, i })) : [{ where: 'Hook', s: { title: copy.hook, body: '' }, i: 0, all: `${str(copy.hook)} ${str(copy.body)} ${str(copy.cta)}` }];
  if (carousel && !n) add(5, 'fail', 'No slides yet.', { where: 'Slides' });
  else {
    const fails = [], warns = [];
    for (const u of units) {
      const w = slideWords({ title: strip(u.s.title), body: strip(u.s.body) }).n;
      if (w > SLIDE_WORDS.max) fails.push(`${u.where}: ${w} words (40 max)`);
      else if (w > SLIDE_WORDS.aim) warns.push(`${u.where}: ${w} words (aim for 15–25)`);
      const t = u.all || text(u.s);
      if (risk && !t.toLowerCase().includes(risk.toLowerCase()) && !RISK.test(t)) fails.push(`${u.where}: no risk warning`);
      if (carousel && swipeOn && u.i < n - 1 && !SWIPE.test(t)) warns.push(`${u.where}: no swipe cue`);
      if (carousel && swipeOn && u.i === n - 1 && n > 1 && SWIPE.test(t)) warns.push(`${u.where}: remove the swipe cue from the last slide`);
    }
    const L = fails.length ? fails : warns, more = L.length > 1 ? ` (+${L.length - 1} more)` : '';
    if (L.length) add(5, fails.length ? 'fail' : 'warn', L[0] + more, { where: L[0].split(':')[0], ...(!carousel && /words/.test(L[0]) ? { fix: 'hook' } : {}) });
    else add(5, 'pass', carousel ? 'Every slide holds one idea in 40 words or fewer.' : 'The headline is short enough.');
  }

  /* 6. The last slide asks about the story, never a trade or a price */
  const closer = carousel ? text(last) : `${str(copy.cta)} ${str(f.closeQ)}`;
  const closeWhere = carousel ? `Slide ${n || 1}` : 'Call to action';
  const tradeOrPrice = (t) => questions(t).some((q) => PRICE_PRED_Q.test(q) || TRADE_Q.test(q));
  if (carousel && !n) add(6, 'fail', 'No slides yet: the last slide asks an opinion question about the story.', { where: closeWhere, fix: 'closeQ' });
  else if (tradeOrPrice(closer)) add(6, 'fail', 'The closing question asks about a trade or a price. Ask about the story.', { where: closeWhere, fix: carousel ? 'closeQ' : (str(f.closeQ).trim() ? 'closeQ' : 'cta') });
  else if (carousel && !hasQ(closer)) add(6, 'fail', 'The last slide has no question. Ask an opinion question about the story.', { where: closeWhere, fix: 'closeQ' });
  else add(6, 'pass', carousel ? 'The last slide asks about the story.' : 'No trade or price question.');

  /* 7. Facts with numbers or dates have a source (warn) */
  const facts = [...slides.slice(1).filter((s) => s.type !== 'take').map(text), str(copy.body), str(copy.caption)].some((t) => NUMBER.test(t));
  const srcs = (c.sources || []).filter(sourceOk).length;
  if (facts && !srcs) add(7, 'warn', 'Numbers or dates but no source: add the link under Copy → Sources.', { where: 'Sources' });
  else add(7, 'pass', facts ? `${srcs} source${srcs > 1 ? 's' : ''} for the facts.` : 'No numbers or dates to source.');

  /* 8. Banned phrases, price-prediction questions and taking sides on sensitive news, everywhere */
  const corpus = [['Hook', copy.hook, 'hook'], ['Cover question', f.coverQ, 'coverQ'], ['Body', copy.body, 'body'], ['Call to action', copy.cta, 'cta'],
    ['Closing question', f.closeQ, 'closeQ'], ['Caption', copy.caption, 'caption'], ...slides.map((s, i) => [`Slide ${i + 1}`, text(s)])].filter(([, t]) => str(t).trim());
  const hits = [];
  for (const [where, t, fld] of corpus) {
    for (const b of BANNED) for (const m of str(t).matchAll(b.re)) hits.push({ sev: b.sev, why: `${b.label}: “${m[0].trim()}”`, where, fix: fld });
    for (const q of questions(t)) if (PRICE_PRED_Q.test(q)) hits.push({ sev: 'fail', why: `price-prediction question: “${q.trim()}”`, where, fix: fld });
  }
  if (SENSITIVE.test(corpus.map(([, t]) => str(t)).join(' '))) {
    for (const [where, t, fld] of corpus) { const m = str(t).match(SIDE_Q); if (m) hits.push({ sev: 'fail', why: `takes a side on sensitive news: “${m[0]}”. Ask about a date, number or parallel`, where, fix: fld }); }
  }
  const bad = hits.filter((h) => h.sev === 'fail'), first = bad[0] || hits[0];
  if (first) {
    const all = bad.length ? bad : hits, more = all.length > 1 ? ` (+${all.length - 1} more)` : '';
    add(8, bad.length ? 'fail' : 'warn', first.why.charAt(0).toUpperCase() + first.why.slice(1) + more, { where: first.where, ...(first.fix ? { fix: first.fix } : {}) });
  } else add(8, 'pass', 'No buy/sell calls, forecasts, urgency, guarantees or bait.');

  /* 9. Caption line 1 repeats the cover question */
  const cap = str(copy.caption).trim();
  if (!cap) add(9, 'fail', 'No caption yet: start it with the cover question.', { where: 'Caption', fix: 'caption' });
  else if (!coverQ) add(9, 'fail', 'Add a cover question, then start the caption with it.', { where: 'Caption' });
  else if (!captionStartsWithQ(cap, coverQ)) add(9, 'fail', `Caption line 1 should repeat the cover question: “${coverQ}”`, { where: 'Caption', fix: 'caption' });
  else add(9, 'pass', 'The caption starts with the cover question.');

  /* 10. Static carousel approved before any Reel (info) */
  if (!carousel) add(10, 'na', 'Single post.');
  else add(10, 'pass', 'Approve the carousel first; cut any Reel at 2–3 s beats.');

  const applicable = out.filter((x) => x.status !== 'na');
  return { score: applicable.filter((x) => x.status === 'pass').length, total: applicable.length, checks: out };
}

/** The ring colour for a score: 'ok' at 90% and up, 'mid' from 60%, 'low' below */
export function scoreLevel(score, total) {
  if (!total) return 'ok';
  const p = score / total;
  return p >= 0.9 ? 'ok' : p >= 0.6 ? 'mid' : 'low';
}

/** How many checks fail (the calendar's red dot); 0 for an Idea, which is not planned yet */
export function failCount(content, opts) {
  if (!content || content.status === 'Idea') return 0;
  return checkContent(content, opts).checks.filter((x) => x.status === 'fail').length;
}
