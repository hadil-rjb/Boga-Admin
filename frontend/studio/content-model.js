/* ============================================================
   Studio Content: the model behind the Content calendar and the content page, with no DOM.
   A Content is one piece of writing (brief, copy, carousel slides) that moves Idea → Writing → (In review →)
   Approved → In design and is then sent to a design. It may carry a planned date (c.date, 'YYYY-MM-DD') for the
   calendar: onDay, unplanned, inMonth, matches and planDate (an invalid date counts as unplanned). canMove(),
   statusMoves() and readyToSend() give the status rules (Owners approve, viewers read only), carouselSlides() the
   slide texts with the first and last slide following hook and CTA until edited, and migrateIdeas()/ideasFrom() keep the old idea list and contents
   in step (contents are the source of truth). Pure, unit-tested (content-model.test.js).
   ============================================================ */

export const STATUSES = ['Idea', 'Writing', 'In review', 'Approved', 'In design'];
export const SLIDE_TYPES = ['hook', 'point', 'quote', 'stat', 'cta'];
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
  if (to === 'In design') return { ok: false, reason: 'Use Send to Studio' };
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

/** The slides with fresh objects; a linked first slide shows the hook and a linked last slide the CTA */
export function carouselSlides(c) {
  const slides = (c.slides || []).map((s) => ({ ...s }));
  const hook = c.copy && c.copy.hook, cta = c.copy && c.copy.cta;
  if (slides.length && slides[0].linked) slides[0].title = str(hook);
  const last = slides.length - 1;
  if (last >= 0 && slides[last].linked) slides[last].title = str(cta);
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
export function newSlide(type = 'point', o = {}) {
  return { id: sid(), type, title: '', body: '', ...o };
}

/** The slides a carousel starts with: the hook (linked), two points and the CTA (linked) */
export function starterSlides() {
  return [newSlide('hook', { linked: true }), newSlide('point'), newSlide('point'), newSlide('cta', { linked: true })];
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
    if (!s.linked) return s;
    const keeps = (s === first && i === 0) || (s === last && i === next.length - 1);
    if (keeps) return s;
    const was = shown[before.indexOf(s)];
    return { ...s, linked: false, title: was ? was.title : str(s.title) };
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

export const SLIDE_TITLE_MAX = 60;
export const SLIDE_BODY_MAX = 220;

/** A soft hint when a slide's text is long for a 4:5 canvas, else '' */
export function slideHint(s) {
  const t = chars(s && s.title), b = chars(s && s.body), out = [];
  if (t > SLIDE_TITLE_MAX) out.push(`title ${t}/${SLIDE_TITLE_MAX}`);
  if (b > SLIDE_BODY_MAX) out.push(`body ${b}/${SLIDE_BODY_MAX}`);
  return out.length ? `Long for a 4:5 slide (${out.join(', ')} characters)` : '';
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
