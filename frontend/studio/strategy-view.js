/* ============================================================
   Studio Strategy View helpers: the pure part of the Strategy inbox (#/content/strategy), with no DOM. groupByWeek()
   lays proposals out by week, whyChips() cleans a proposal's sources for its "Why" line, reconcile() links an approved
   proposal to the content made from it, decideApproval() and undoApprovals() are one approval (server first) and its
   undo (reopen first), planRange() turns Plan ▾ choices into a date
   window, and the label helpers write the dates and the last-run line. Dates are YYYY-MM-DD. Unit-tested
   (strategy-view.test.js).
   ============================================================ */
import { weekStart, followingWeek } from './strategy-model.js';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const KINDS = ['news', 'event', 'occasion', 'pillar'];
const pad2 = (n) => String(n).padStart(2, '0');
const utc = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const key = (dt) => `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
const shift = (k, n) => { const d = utc(k); d.setUTCDate(d.getUTCDate() + n); return key(d); };
const isDate = (k) => typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k) && key(utc(k)) === k;
const str = (v) => (typeof v === 'string' ? v : '');

/** 'Tue 15', or 'Tue 15 Dec' with the month */
export function dayLabel(date, month = false) {
  if (!isDate(date)) return '';
  const d = utc(date);
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()}${month ? ' ' + MONTHS[d.getUTCMonth()] : ''}`;
}
const shortDate = (date) => { const d = utc(date); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };

/** Weeks (Monday to Sunday) of pending and approved proposals, sorted by date. Rejected ones are left out; expired ones
 *  (and, when `today` is given, pending ones whose day has passed) are left out and counted in the array's `expired` */
export function groupByWeek(proposals, { today } = {}) {
  const weeks = new Map();
  let expired = 0;
  const list = (Array.isArray(proposals) ? proposals : []).filter((p) => p && isDate(p.date)).sort((a, b) => a.date.localeCompare(b.date));
  for (const p of list) {
    const status = p.status || 'pending';
    if (status === 'expired' || (status === 'pending' && isDate(today) && p.date < today)) { expired++; continue; }
    if (status !== 'pending' && status !== 'approved') continue;
    const week = weekStart(p.date);
    if (!weeks.has(week)) weeks.set(week, { week, from: week, to: shift(week, 6), items: [] });
    weeks.get(week).items.push(p);
  }
  return Object.assign([...weeks.values()], { expired });
}

/* Outlets of the news feeds by host, for chips whose source carries no outlet name */
const OUTLETS = { 'cnbc.com': 'CNBC', 'fxstreet.com': 'FXStreet', 'marketwatch.com': 'MarketWatch' };
const hostOf = (url) => { const m = /^https?:\/\/([^/?#:]+)/i.exec(url); return m ? m[1].toLowerCase().replace(/^www\./, '') : ''; };
/** The outlet a news source came from: its own outlet name, a known feed host, or the host without www */
const outletOf = (s, url) => str(s.outlet).trim() || (() => { const h = hostOf(url); return OUTLETS[h] || OUTLETS[h.split('.').slice(-2).join('.')] || h; })();

/** A proposal's or trend's sources as chips: known kinds (others count as news), a link only when it is an http(s) url.
 *  A linked news chip shows its outlet ("CNBC") with the headline as its title; an event also shows its day. Blank labels
 *  and repeats (the same outlet twice) are dropped */
export function whyChips(p) {
  const seen = new Set(), out = [];
  for (const s of (p && Array.isArray(p.sources) ? p.sources : [])) {
    if (!s || typeof s !== 'object') continue;
    const kind = KINDS.includes(s.kind) ? s.kind : 'news';
    const headline = str(s.label).replace(/\s+/g, ' ').trim();
    if (!headline) continue;
    const url = /^https?:\/\//i.test(str(s.url)) ? s.url : '';
    let label = headline;
    if (kind === 'news' && url) label = outletOf(s, url) || headline;
    if (kind === 'event' && isDate(s.date)) label += ' · ' + shortDate(s.date);
    const id = kind + '|' + label.toLowerCase();
    if (seen.has(id)) continue;
    seen.add(id);
    const chip = { kind, label };
    if (url) chip.url = url;
    if (kind === 'news' && label !== headline) chip.title = headline;
    out.push(chip);
  }
  return out;
}

/** An approved proposal the server sent without a content id links to the content made from it. A pending proposal
 *  stays pending even when a content made from it exists: only the server's approve counts */
export function reconcile(proposals, contents) {
  const made = new Map();
  for (const c of Array.isArray(contents) ? contents : []) { const id = c && c.strategy && c.strategy.proposalId; if (id) made.set(id, c.id); }
  return (Array.isArray(proposals) ? proposals : []).map((p) => (p && p.status === 'approved' && !p.contentId && made.has(p.id) ? { ...p, contentId: made.get(p.id) } : p));
}

/** A new nonce for one Approve click (12 base36 characters): the server takes the same nonce again as a retry */
export function approveNonce(rand = Math.random) {
  return Array.from({ length: 12 }, () => Math.floor(rand() * 36).toString(36)).join('');
}

const retryableError = (e) => !e || !e.status || e.status >= 500;
/**
 * One approval, server first. send() posts approve (same body and nonce each time); a network failure or a 5xx is
 * retried once. Only after the server said yes is the content saved: save(proposal it sent back). If that save throws,
 * reopen() puts the idea back to pending. Resolves { state: 'ok', proposal } | { state: 'conflict' } (409: someone
 * else decided, nothing saved) | { state: 'fail', msg, reopened?, proposal? }.
 */
export async function decideApproval({ send, save, reopen, retryable = retryableError }) {
  let proposal;
  try { proposal = await send().catch((e) => { if (retryable(e)) return send(); throw e; }); } catch (e) {
    if (e && e.status === 409) return { state: 'conflict' };
    return { state: 'fail', msg: (e && e.message) || 'Couldn’t approve it' };
  }
  try { await save(proposal); } catch (e) {
    let back = null;
    try { back = await reopen(); } catch (err) { /* the idea stays approved, with no content */ }
    return back
      ? { state: 'fail', reopened: true, proposal: back, msg: 'Couldn’t add it to the calendar, so the idea is back in the inbox' }
      : { state: 'fail', reopened: false, proposal, msg: 'Couldn’t add it to the calendar, and the idea stays approved: reopen it from the inbox' };
  }
  return { state: 'ok', proposal };
}

/**
 * Undo of approvals ({ id, contentId } each): every idea is reopened first, then only the contents whose reopen worked
 * are deleted (remove(ids), once). Resolves the ids { undone, failed }.
 */
export async function undoApprovals(items, { reopen, remove }) {
  const list = Array.isArray(items) ? items : [];
  const ok = await Promise.all(list.map(async (it) => { try { await reopen(it.id); return true; } catch (e) { return false; } }));
  const undone = list.filter((_, i) => ok[i]), failed = list.filter((_, i) => !ok[i]);
  const ids = undone.map((it) => it.contentId).filter(Boolean);
  if (ids.length) remove(ids);
  return { undone: undone.map((it) => it.id), failed: failed.map((it) => it.id) };
}

/** The date window of a Plan ▾ choice: next week (Monday to Sunday), the rest of this month, or all of next month */
export function planRange(range, today) {
  if (!isDate(today)) return null;
  const [y, m] = today.split('-').map(Number);
  const lastOf = (yy, mm) => key(new Date(Date.UTC(yy, mm, 0))); // mm is 1-based: day 0 of the next month
  if (range === 'next-week') return followingWeek(today);
  if (range === 'this-month') return { from: today, to: lastOf(y, m) };
  if (range === 'next-month') { const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1; return { from: `${ny}-${pad2(nm)}-01`, to: lastOf(ny, nm) }; }
  return null;
}

/** Where a pillar (its id, or its name as the planner writes it) sits in the strategy's list; -1 when it isn't there */
export function pillarIndex(strategy, pillar) {
  const v = str(pillar).trim().toLowerCase();
  if (!v) return -1;
  const list = strategy && Array.isArray(strategy.pillars) ? strategy.pillars : [];
  const byId = list.findIndex((p) => p && str(p.id).toLowerCase() === v);
  return byId >= 0 ? byId : list.findIndex((p) => p && str(p.name).trim().toLowerCase() === v);
}

/** Contents with their pillar as the pillar's id (a pillar written by name is matched), for pillarDeficits() */
export function withPillarIds(contents, strategy) {
  const list = strategy && Array.isArray(strategy.pillars) ? strategy.pillars : [];
  return (Array.isArray(contents) ? contents : []).map((c) => {
    if (!c || !c.pillar) return c;
    const i = pillarIndex(strategy, c.pillar);
    return i >= 0 && list[i].id !== c.pillar ? { ...c, pillar: list[i].id } : c;
  });
}

/** 'This week', 'Next week' or 'Week of 14 Dec' for the week starting on `monday` */
export function weekTitle(monday, today) {
  const cur = weekStart(today);
  if (monday === cur) return 'This week';
  if (monday === shift(cur, 7)) return 'Next week';
  return 'Week of ' + shortDate(monday);
}

/** The last planning run, for the line under the Strategy header */
export function runLine(run, auto) {
  const at = run && typeof run.at === 'string' && isDate(run.at.slice(0, 10)) ? dayLabel(run.at.slice(0, 10), true) : '';
  const what = run && at ? `${run.kind === 'weekly' ? 'Weekly run' : 'Last plan'}: ${at}${run.error ? ' failed: ' + run.error : `, ${run.proposed || 0} proposed`}` : '';
  if (!auto) return 'Weekly planning is off' + (what ? ' · ' + what : '');
  return what || 'Weekly planning is on: the first run is next Monday';
}

/**
 * Drafts `items` (content ids) one after another. Ids that are no longer draftable are skipped (a Retry passes the
 * previous failures). `draft(id)` resolves { ok } or rejects; either way a failure is collected and the run goes on.
 * When stillActive() turns false the rest count as failed without calling draft. onProgress(i, n) runs before each.
 */
export async function runDraftBatch(items, { draft, isDraftable = () => true, stillActive = () => true, onProgress = () => {} } = {}) {
  const ids = (items || []).filter((id) => isDraftable(id)), done = [], failed = [];
  for (let i = 0; i < ids.length; i++) {
    if (!stillActive()) { failed.push(...ids.slice(i)); break; }
    onProgress(i + 1, ids.length);
    let r; try { r = await draft(ids[i]); } catch (e) { r = null; }
    (r && r.ok ? done : failed).push(ids[i]);
  }
  return { done, failed };
}
