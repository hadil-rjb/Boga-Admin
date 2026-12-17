/* ============================================================
   Studio Content: the model behind the Content calendar and the content page, with no DOM.
   A Content is one piece of writing (brief, copy, carousel slides) that moves Idea → Writing → (In review →)
   Approved → In design and is then sent to a design. It may carry a planned date (c.date, 'YYYY-MM-DD') for the
   calendar: onDay, unplanned, inMonth, matches and planDate (an invalid date counts as unplanned). canMove(),
   statusMoves() and readyToSend() give the status rules (Owners approve, viewers read only), carouselSlides() the
   slide texts with the first and last slide following hook and CTA until edited, formulaPlan()/applyPlan() the Content
   Formula slide plans (old slide types map on load: migrateSlideType), and migrateIdeas()/ideasFrom() keep the old idea list and contents
   in step (contents are the source of truth). Pure, unit-tested (content-model.test.js).
   ============================================================ */

export const STATUSES = ['Idea', 'Writing', 'In review', 'Approved', 'In design'];
/** The Content Formula's modular slides: first Hook, last Your take, value slides in between */
export const SLIDE_TYPES = ['hook', 'news', 'why', 'story', 'timeline', 'didyouknow', 'comparison', 'next', 'take'];
export const SLIDE_LABELS = { hook: 'Hook', news: 'News', why: 'Why it matters', story: 'Story', timeline: 'Timeline', didyouknow: 'Did you know', comparison: 'Comparison', next: "What's next", take: 'Your take' };
/** The slides that carry a gem (post value) */
export const VALUE_TYPES = ['why', 'story', 'timeline', 'didyouknow', 'comparison'];
const OLD_TYPES = { point: 'why', stat: 'didyouknow', quote: 'story', cta: 'take' };
/** A slide type in the formula set: old point/stat/quote/cta map to why/didyouknow/story/take, anything unknown to why */
export function migrateSlideType(t) {
  return SLIDE_TYPES.includes(t) ? t : OLD_TYPES[t] || 'why';
}
/** The slides with formula types; the same list (and slide objects) when nothing changes */
export function migrateSlides(slides) {
  const L = slides || [];
  if (L.every((s) => !s || SLIDE_TYPES.includes(s.type))) return L;
  return L.map((s) => (!s || SLIDE_TYPES.includes(s.type) ? s : { ...s, type: migrateSlideType(s.type) }));
}
export const OBJECTIVES = ['Awareness', 'Engagement', 'Traffic', 'Leads', 'Sales'];

const str = (v) => (v == null ? '' : String(v));

/** A blank piece of content in Writing, seeded with the brand's audience and call to action */
export function newContent({ title = '', by, brand = {} } = {}) {
  const now = Date.now();
  return {
    id: 'c' + Math.random().toString(36).slice(2, 10),
    title, status: 'Writing',
    brief: { idea: '', objective: '', audience: str(brand.audience), message: '', format: 'single', pf: [] },
    copy: { hook: '', body: '', cta: str(brand.cta), caption: '' },
    slides: [], review: {}, comments: [],
    by, at: now, upd: now,
  };
}

const hasHook = (c) => !!str(c && c.copy && c.copy.hook).trim();
const hasMessage = (c) => !!str(c && c.brief && c.brief.message).trim();

/** Whether a card may move to a status: { ok: true } or { ok: false, reason } */
export function canMove(c, to, { role, approveRequired } = {}) {
  if (role === 'viewer') return { ok: false, reason: "Viewers can't change content" };
  if (to === 'In design') return { ok: false, reason: 'Use Design in Studio' };
  if (to === 'In review' && !approveRequired) return { ok: false, reason: 'Approval is off for this brand' };
  if (to === 'Approved') {
    if (approveRequired && role !== 'admin') return { ok: false, reason: 'Only Owners can approve content' };
    if (!hasHook(c)) return { ok: false, reason: 'Add a hook first' };
    if (!hasMessage(c)) return { ok: false, reason: 'Add the key message first' };
  }
  return { ok: true };
}

/** Whether the content can be sent to Studio: { ok: true } or { ok: false, missing } */
export function readyToSend(c, approveRequired) {
  if (!hasHook(c)) return { ok: false, missing: 'Add a hook first' };
  if (!hasMessage(c)) return { ok: false, missing: 'Add the key message first' };
  if (approveRequired && c.status !== 'Approved' && c.status !== 'In design') return { ok: false, missing: 'Needs approval from an Owner' };
  return { ok: true };
}

/**
 * The slides with fresh objects; a linked first slide shows the hook and a linked last slide the CTA. A first Hook
 * slide with an empty body shows the cover question and a last Your take slide the closing question, until its body
 * is typed in (qlink false); typed text is never replaced.
 */
export function carouselSlides(c) {
  const slides = (c.slides || []).map((s) => ({ ...s, type: migrateSlideType(s.type) }));
  const hook = c.copy && c.copy.hook, cta = c.copy && c.copy.cta, f = c.formula || {};
  if (slides.length && slides[0].linked) slides[0].title = str(hook);
  const last = slides.length - 1;
  if (last >= 0 && slides[last].linked) slides[last].title = str(cta);
  const q = (s, t, v) => { if (s && s.type === t && s.qlink !== false && !str(s.body).trim() && str(v).trim()) s.body = str(v).trim(); };
  q(slides[0], 'hook', f.coverQ);
  if (last > 0) q(slides[last], 'take', f.closeQ);
  return slides;
}

/** A stable id for an idea from its text (djb2, base36), so migrating twice adds nothing */
export function ideaId(text) {
  let h = 5381; const s = str(text);
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return 'ci' + h.toString(36);
}

/** The contents to add for ideas not yet migrated (matched by ideaId) */
export function migrateIdeas(ideas, contents) {
  const have = new Set((contents || []).map((c) => c.id));
  const now = Date.now(), out = [];
  for (const i of ideas || []) {
    const id = ideaId(i.t);
    if (have.has(id)) continue;
    have.add(id);
    out.push({
      id, title: i.t, status: 'Idea', cat: i.cat, p: i.p,
      brief: { idea: i.t, objective: '', audience: '', message: '', format: 'single', pf: [], tpl: i.tpl },
      copy: { hook: '', body: '', cta: '', caption: '' },
      slides: [], review: {}, comments: [], at: now, upd: now,
    });
  }
  return out;
}

/** The idea list (S.ideas) derived from contents still in status Idea */
export function ideasFrom(contents) {
  return (contents || []).filter((c) => c.status === 'Idea')
    .map((c) => ({ t: c.title, cat: c.cat, p: c.p ?? 50, tpl: c.brief && c.brief.tpl, cid: c.id }));
}

/** True when the content points at a design that no longer exists */
export function designGone(c, designs) {
  return !!c.designId && !(designs || []).some((d) => d.id === c.designId);
}

/* ---------- The content page (Task 7): slides, caption room, length hints and status moves ---------- */

const sid = () => 's' + Math.random().toString(36).slice(2, 10);

/** A blank slide of a type */
export function newSlide(type = 'why', o = {}) {
  return { id: sid(), type, title: '', body: '', ...o };
}

/** The slides a carousel starts with: the hook (linked), the news, why it matters and your take (linked, follows the CTA) */
export function starterSlides() {
  return [newSlide('hook', { linked: true }), newSlide('news'), newSlide('why'), newSlide('take', { linked: true })];
}

/**
 * Changes the slide list with `fn(copy) → list` and keeps links honest: a linked slide stays linked only while it keeps
 * its end (first stays first, last stays last); one that moves away keeps the text it showed and stops following.
 */
export function editSlides(c, fn) {
  const before = c.slides || [], shown = carouselSlides(c);
  const first = before[0], last = before[before.length - 1];
  const next = fn(before.slice());
  return next.map((s, i) => {
    const keeps = (s === first && i === 0) || (s === last && i === next.length - 1);
    if (keeps) return s;
    const was = shown[before.indexOf(s)];
    let o = s;
    if (s.linked) o = { ...o, linked: false, title: was ? was.title : str(s.title) };
    if (was && str(was.body) !== str(s.body) && !str(s.body).trim()) o = { ...o, body: was.body, qlink: false }; // a question it showed stays
    return o;
  });
}

/** Moves one slide from index `from` to index `to` (the index it ends up at) */
export function moveSlide(list, from, to) {
  const a = list.slice();
  if (from < 0 || from >= a.length) return a;
  const [s] = a.splice(from, 1);
  a.splice(Math.max(0, Math.min(to, a.length)), 0, s);
  return a;
}

const chars = (s) => [...str(s)].length;

/** The tightest caption limit of the chosen networks: { net, limit, left } (left < 0 when over), or null with no network */
export function captionRoom(caption, pf, limits) {
  const nets = (pf || []).filter((k) => limits && limits[k]);
  if (!nets.length) return null;
  const net = nets.reduce((a, k) => (limits[k] < limits[a] ? k : a));
  return { net, limit: limits[net], left: limits[net] - chars(caption) };
}

/** Words per slide (title + body): 15–25 is the aim; level 'warn' past 25, 'over' past 40 (the ceiling) */
export const SLIDE_WORDS = { min: 15, aim: 25, max: 40 };
export function slideWords(s) {
  const n = (str(s && s.title) + ' ' + str(s && s.body)).split(/\s+/).filter(Boolean).length;
  return { n, level: n > SLIDE_WORDS.max ? 'over' : n > SLIDE_WORDS.aim ? 'warn' : '' };
}

/** A soft hint when a slide has too many words, else '' */
export function slideHint(s) {
  const { n, level } = slideWords(s);
  if (level === 'over') return `${n} words · 40 max, split it or cut`;
  if (level === 'warn') return `${n} words · aim for 15–25`;
  return '';
}

/**
 * The statuses a user may move this content to from where it is (canMove decides). With approval on, content in
 * review is read-only for everyone but Owners, and an Owner either approves it or requests changes (with a note,
 * not a status move), so the only move offered from In review is Approved, to Owners.
 */
export function statusMoves(c, opts = {}) {
  if (opts.approveRequired && c.status === 'In review') {
    return opts.role === 'admin' && canMove(c, 'Approved', opts).ok ? ['Approved'] : [];
  }
  return STATUSES.filter((s) => s !== c.status && canMove(c, s, opts).ok);
}

/** The content with the brand's audience and call to action in its empty brief audience and CTA (never overwrites) */
export function withBrandDefaults(c, brand) {
  const b = brand || {}, brief = { ...(c.brief || {}) }, copy = { ...(c.copy || {}) };
  if (!str(brief.audience).trim() && str(b.audience).trim()) brief.audience = str(b.audience);
  if (!str(copy.cta).trim() && str(b.cta).trim()) copy.cta = str(b.cta);
  return { ...c, brief, copy };
}

/* ---------- The Content calendar (Task 10): planned dates, search and status filter ---------- */

/** The colour of each status: the calendar card tint and the filter dot */
export const CONTENT_COLORS = { Idea: '#94a3b8', Writing: '#3b82f6', 'In review': '#f59e0b', Approved: '#8b5cf6', 'In design': '#16a34a' };

const rank = (s) => { const i = STATUSES.indexOf(s); return i < 0 ? STATUSES.length : i; };
const byStatusTitle = (a, b) => rank(a.status) - rank(b.status) || str(a.title).localeCompare(str(b.title));

/** The content planned on a day ('YYYY-MM-DD'), sorted by status order then title */
export function onDay(contents, key) {
  return (contents || []).filter((c) => c && validDate(c.date) && c.date === key).sort(byStatusTitle);
}

/** The content with no planned date (a missing or invalid date counts as none) */
export function unplanned(contents) {
  return (contents || []).filter((c) => c && !validDate(c.date));
}

/** The content planned in a month ('YYYY-MM') */
export function inMonth(contents, ym) {
  return (contents || []).filter((c) => c && validDate(c.date) && c.date.slice(0, 7) === ym);
}

/** Whether content passes the search (title, idea, hook), the status filter and the pillar filter (a Set of pillar ids; empty or missing = all) */
export function matches(c, { q = '', statuses, pillars } = {}) {
  const st = statuses ? [...statuses] : [];
  if (st.length && !st.includes(c && c.status)) return false;
  if (pillars && pillars.size && !pillars.has(c && c.pillar)) return false;
  const t = str(q).trim().toLowerCase();
  if (!t) return true;
  return [c && c.title, c && c.brief && c.brief.idea, c && c.copy && c.copy.hook].some((x) => str(x).toLowerCase().includes(t));
}

/** True for a real calendar day written 'YYYY-MM-DD' */
export function validDate(d) {
  if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const [y, m, day] = d.split('-').map(Number), x = new Date(Date.UTC(y, m - 1, day));
  return x.getUTCFullYear() === y && x.getUTCMonth() === m - 1 && x.getUTCDate() === day;
}

/** A copy of the content planned on `date`, or with no date for null/''; throws on anything else */
export function planDate(c, date) {
  const { date: _old, ...rest } = c || {};
  if (date == null || date === '') return rest;
  if (!validDate(date)) throw new Error('Planned date must be YYYY-MM-DD: ' + date);
  return { ...rest, date };
}

/* ---------- The Content Formula: content type → format and slide plan, sources ---------- */

/** Post formats on the brief (brief.format): a static image, a carousel, a story or a reel (both vertical, 9:16) */
export const FORMATS = [['single', 'Static'], ['carousel', 'Carousel'], ['story', 'Story'], ['reel', 'Reel']];
export const formatOf = (b) => (FORMATS.some(([k]) => k === (b && b.format)) ? b.format : 'single');
export const formatLabel = (f) => (FORMATS.find(([k]) => k === f) || FORMATS[0])[1];
/** Story and reel are vertical: their Studio size is 9:16 */
export const verticalFormat = (f) => f === 'story' || f === 'reel';

/** Content types on the brief (formula.type) */
export const CONTENT_TYPES = [['news', 'News'], ['education', 'Education'], ['recap', 'Recap'], ['greeting', 'Greeting/quote'], ['calendar', 'Calendar/price alert']];

/**
 * The brief's one-line summary on the content page, in order: objective, format (always), networks (known ones, as
 * keys and names), audience (one line, clipped to `max` characters) and content type. Missing items are left out.
 * Items: { k, label, nets?, full? }.
 */
export function briefSummary(content, platforms = {}, max = 40) {
  const b = (content && content.brief) || {}, f = (content && content.formula) || {}, P = platforms || {}, out = [];
  const obj = str(b.objective).trim(); if (obj) out.push({ k: 'objective', label: obj });
  out.push({ k: 'format', label: formatLabel(formatOf(b)) });
  const nets = (Array.isArray(b.pf) ? b.pf : []).filter((k) => Object.hasOwn(P, k));
  if (nets.length) out.push({ k: 'networks', nets, label: nets.map((k) => str((P[k] || {}).n) || k).join(', ') });
  const a = str(b.audience).replace(/\s+/g, ' ').trim();
  if (a) out.push({ k: 'audience', label: a.length > max ? a.slice(0, max - 1).trimEnd() + '…' : a, full: a });
  const t = CONTENT_TYPES.find(([k]) => k === f.type); if (t) out.push({ k: 'type', label: t[1] });
  return out;
}

/**
 * The suggested format and slide plan for a content type: { format, slides, reason }, or null for an unknown type.
 * News: a big story (size 'big', the default) is 8 slides, a smaller update (size 'small') 5. A calendar is a single
 * post unless opts.why adds a "why it matters" slide.
 */
export function formulaPlan(type, opts = {}) {
  const car = (slides, reason) => ({ format: 'carousel', slides, reason });
  switch (type) {
    case 'news': return opts.size === 'small'
      ? car(['hook', 'news', 'why', 'next', 'take'], 'Smaller update: 5 slides, the news and why it matters')
      : car(['hook', 'news', 'why', 'story', 'story', 'timeline', 'next', 'take'], 'Big story: 8 slides, the story behind it carries the value');
    case 'education': return car(['hook', 'news', 'why', 'story', 'didyouknow', 'comparison', 'take'], 'Education: 7 slides around one vivid detail that makes it click');
    case 'recap': return car(['hook', 'news', 'why', 'story', 'timeline', 'comparison', 'next', 'take'], 'Recap: 8 slides, one thread across the items, not a list');
    case 'greeting': return { format: 'single', slides: [], reason: 'Greeting or quote: one striking visual is the whole post' };
    case 'calendar': return opts.why
      ? car(['hook', 'why'], 'Calendar: the key dates, then why it matters')
      : { format: 'single', slides: [], reason: 'Calendar or price alert: speed and clarity in one post' };
    default: return null;
  }
}

/**
 * The slide list with a plan applied: { slides, added }. Existing slides are matched to the plan by type, in order, and
 * kept as they are (same objects); missing plan slides are added empty; slides the plan has no place for stay, before
 * a newly added closing take. Never deletes or overwrites. A single-post plan leaves the list alone.
 */
export function applyPlan(list, plan) {
  const have = (list || []).slice();
  if (!plan || plan.format !== 'carousel') return { slides: have, added: 0 };
  const out = [], fresh = new Set();
  let i = 0;
  for (const t of plan.slides) {
    let k = i; while (k < have.length && migrateSlideType(have[k].type) !== t) k++;
    if (k < have.length) { out.push(...have.slice(i, k + 1)); i = k + 1; }
    else { const s = newSlide(t); fresh.add(s); out.push(s); }
  }
  const rest = have.slice(i), last = out[out.length - 1];
  if (rest.length && fresh.has(last) && last.type === 'take') out.splice(out.length - 1, 0, ...rest); else out.push(...rest);
  out.forEach((s, j) => { if (fresh.has(s) && ((s.type === 'hook' && j === 0) || (s.type === 'take' && j === out.length - 1))) s.linked = true; });
  return { slides: out, added: fresh.size };
}

/* ---------- The question helper: cover and closing questions, hook-type rotation, caption first line ---------- */

/** Hook types of the cover question (formula.coverType) and the closing question (formula.closeType) */
export const Q_TYPES = {
  cover: [['guess', 'Guess A/B/C'], ['personal', 'Personal experience'], ['side', 'Pick a side']],
  close: [['side', 'Pick a side'], ['personal', 'Personal experience']],
};
const Q_PLURAL = { guess: 'guesses', personal: 'Personal experience', side: 'Pick a side' };
const dayMs = (d) => { const [y, m, x] = d.split('-').map(Number); return Date.UTC(y, m - 1, x); };
/** When a content was (or will be) out: its planned date, else its last edit */
const when = (c) => (validDate(c.date) ? dayMs(c.date) : Number(c.upd) || 0);

/**
 * A note when the brand's last 3 other covers (by planned date, else last edit) all used the hook type the current
 * content uses, so covers rotate; '' otherwise.
 */
export function coverRotation(contents, current) {
  const t = current && current.formula && current.formula.coverType;
  if (!Q_PLURAL[t]) return '';
  const last = (contents || []).filter((c) => c && c.id !== current.id && c.formula && Q_PLURAL[c.formula.coverType])
    .sort((a, b) => when(b) - when(a)).slice(0, 3);
  if (last.length < 3 || last.some((c) => c.formula.coverType !== t)) return '';
  const others = Q_TYPES.cover.filter(([k]) => k !== t).map(([, l]) => l).join(' or ');
  return `Your last 3 covers were ${Q_PLURAL[t]}: try ${others}`;
}

/** The caption with the cover question as its first line (the rest kept; unchanged when it is already first) */
export function captionWithQ(caption, q) {
  const cap = str(caption), t = str(q).trim();
  if (!t) return cap;
  if (cap.split('\n')[0].trim().toLowerCase() === t.toLowerCase()) return cap;
  return cap.trim() ? t + '\n' + cap : t;
}

/** True for a source whose url is an http(s) link */
export function sourceOk(s) {
  const u = str(s && s.url).trim();
  if (!/^https?:\/\/[^\s/]+\S*$/i.test(u)) return false;
  try { return ['http:', 'https:'].includes(new URL(u).protocol); } catch (e) { return false; }
}
