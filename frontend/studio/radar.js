/* ============================================================
   Studio Events radar: the market and culture events a brand posts around, with no DOM.
   Per-brand `events` (S.data[brand].events, synced with the brand) are { id, title, date, end?, impact 1–5, cats[],
   cert, brief, angle, source, status: ''|post|maybe|skip|done, contentId? } and `stories` (running stories) are
   { id, title, brief, impact }. Auto events come from the economic calendar (econToEvents: high → 4, headline releases 5, medium → 3 on request) and
   are not stored until their status changes (storeStatus); mergeEvents() lays the stored ones over them.
   countdown(), prepInfo() (lead days by impact), upNext() (the side panel list), dayHeat() (the calendar tint) and
   eventToContent() (Make a post: a News content on the prep day). Pure, unit-tested (radar.test.js).
   ============================================================ */
import { newContent } from './content-model.js';

export const IMPACT = {
  5: { name: 'Huge', hint: 'Everyone will talk about it. Post for sure.' },
  4: { name: 'Big', hint: 'Strong for a markets audience.' },
  3: { name: 'Medium', hint: 'Worth it if it fits a client.' },
  2: { name: 'Small', hint: 'Niche. Optional.' },
  1: { name: 'Low', hint: 'Background only.' },
};
export const CATS = [
  { id: 'macro', name: 'Central banks & data' }, { id: 'stocks', name: 'Stocks & IPOs' }, { id: 'forex', name: 'Forex' }, { id: 'crypto', name: 'Crypto' },
  { id: 'commodities', name: 'Oil & gold' }, { id: 'ai', name: 'AI & tech' }, { id: 'trend', name: 'Pop culture' },
];
export const CERT = { confirmed: 'Confirmed date', expected: 'Expected date', estimate: 'Estimated date' };
export const STATUS = [{ id: 'post', name: 'Make a post' }, { id: 'maybe', name: 'Maybe' }, { id: 'skip', name: 'Skip' }, { id: 'done', name: 'Posted' }];
/** Days of lead time a post needs, by impact */
export const LEAD = { 5: 7, 4: 5, 3: 3, 2: 2, 1: 1 };
export const WINDOW = 60;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const str = (v) => (typeof v === 'string' ? v : '');
const pad2 = (n) => String(n).padStart(2, '0');
const utc = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const fromUtc = (dt) => `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
const isDate = (k) => typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k) && fromUtc(utc(k)) === k;
export const addDays = (k, n) => { const d = utc(k); d.setUTCDate(d.getUTCDate() + n); return fromUtc(d); };
const diffDays = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
/** "3 Dec" */
export const shortDay = (k) => `${Number(k.slice(8))} ${MONTHS[Number(k.slice(5, 7)) - 1]}`;

/** The impact, clamped to 1–5 */
export const imp = (e) => Math.min(5, Math.max(1, Math.round(Number(e && e.impact)) || 1));
/** The last day of an event (its end when after its date) */
export const endOf = (e) => (e.end && e.end > e.date ? e.end : e.date);
const isOn = (e, k) => e.date <= k && k <= endOf(e);
const byDate = (a, b) => a.date.localeCompare(b.date) || imp(b) - imp(a);
const bySize = (a, b) => imp(b) - imp(a) || a.date.localeCompare(b.date);

/** "Today", "Happening now", "Tomorrow", "In 5 days", "Yesterday", "4 days ago" */
export function countdown(e, today) {
  if (isOn(e, today)) return e.end && e.end > e.date ? 'Happening now' : 'Today';
  const d = diffDays(today, e.date);
  if (d === 1) return 'Tomorrow';
  if (d > 1) return `In ${d} days`;
  const ago = diffDays(endOf(e), today);
  return ago === 1 ? 'Yesterday' : `${ago} days ago`;
}

/** The day to start preparing: the event day minus the lead time */
export const prepDay = (e) => addDays(e.date, -LEAD[imp(e)]);
/** { now, text: 'Prep now' | 'Prep from 3 Dec', date }, or null once skipped, posted or over */
export function prepInfo(e, today) {
  if (!e || e.status === 'skip' || e.status === 'done' || endOf(e) < today) return null;
  const date = prepDay(e);
  return today >= date ? { now: true, text: 'Prep now', date } : { now: false, text: 'Prep from ' + shortDay(date), date };
}

/** Events still running or starting in the next `days`, not skipped or posted, at least `minImpact`; by date or by size */
export function upNext(events, today, { days = WINDOW, sort = 'date', minImpact = 1 } = {}) {
  const lim = addDays(today, days);
  return (events || []).filter((e) => e && isDate(e.date) && endOf(e) >= today && e.date <= lim && e.status !== 'skip' && e.status !== 'done' && imp(e) >= minImpact)
    .sort(sort === 'size' ? bySize : byDate);
}

/** The events on a day (multi-day ones included), biggest first */
export const eventsOnDay = (events, day) => (events || []).filter((e) => e && isDate(e.date) && isOn(e, day)).sort(bySize);
/** The top impact on a day, 0 when there is none */
export const dayHeat = (events, day) => eventsOnDay(events, day).reduce((m, e) => Math.max(m, imp(e)), 0);

const slug = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
/* Headline releases: high-impact events everyone talks about (impact 5); the other high ones are 4 */
const HEADLINE = {
  US: /\bCPI\b|consumer price index|^(US )?Inflation Rate|non ?-?farm payrolls|\bNFP\b|\bFOMC\b|\bFed(eral Reserve)?\b.*rate decision|\bGDP\b/i,
  EU: /\bECB\b.*rate|deposit facility rate|main refinancing rate/i,
};
/** Economic-calendar events of a day (the feed answer or its list) as radar events: high → 4 (5 for the headline
 *  releases), medium → 3 only with includeMedium, low dropped. Auto events carry country and local time. */
export function econToEvents(feed, date, { includeMedium = false } = {}) {
  const rows = Array.isArray(feed) ? feed : feed && Array.isArray(feed.events) ? feed.events : [];
  const seen = new Set(), out = [];
  rows.forEach((r) => {
    if (!r || !(r.impact === 'high' || (includeMedium && r.impact === 'medium'))) return;
    const title = str(r.en).trim() || str(r.title).trim(); if (!title) return;
    const id = `econ:${date}:${slug(title)}`; if (seen.has(id)) return; seen.add(id);
    const country = str(r.country).toUpperCase(), re = HEADLINE[country];
    const impact = r.impact === 'medium' ? 3 : re && (re.test(title) || re.test(str(r.title))) ? 5 : 4;
    let time = '';
    if (r.at) { const t = new Date(r.at); if (!isNaN(t)) time = `${pad2(t.getHours())}:${pad2(t.getMinutes())}`; }
    const vals = [r.forecast ? `Forecast ${r.forecast}` : '', r.previous ? `${r.forecast ? 'previous' : 'Previous'} ${r.previous}` : ''].filter(Boolean).join(', ');
    out.push({
      id, title, date, end: '', impact, cats: ['macro'], cert: 'confirmed',
      brief: `${title}${time ? ` at ${time}` : ''}.${vals ? ` ${vals}.` : ''}`, angle: '',
      source: 'Economic calendar' + (r.source === 'forexfactory' ? ' (Forex Factory)' : r.source === 'tradingview' ? ' (TradingView)' : ''),
      status: '', auto: true, country, time,
    });
  });
  return out;
}
/** Whether an event comes from the economic calendar (auto, or stored after a status change) */
export const isMarket = (e) => !!e && String(e.id || '').startsWith('econ:');

/** A day's market events in one line: { list (biggest first, then by time), top, label: 'US CPI +2' }, or null when none */
export function marketDay(events, day) {
  const list = eventsOnDay(events, day).filter(isMarket).sort((a, b) => imp(b) - imp(a) || str(a.time).localeCompare(str(b.time)));
  if (!list.length) return null;
  return { list, top: list[0], label: list[0].title + (list.length > 1 ? ` +${list.length - 1}` : '') };
}

/** Stored events plus the auto ones not stored (a stored event with the same id wins), by date */
export function mergeEvents(stored, auto) {
  const S = (stored || []).filter((e) => e && e.id), ids = new Set(S.map((e) => e.id));
  return [...S, ...(auto || []).filter((e) => e && e.id && !ids.has(e.id))].sort((a, b) => String(a.date).localeCompare(String(b.date)));
}

/** A source line as content sources: a link becomes { label: host, url }, text a label only */
function sourcesOf(src) {
  const s = str(src).trim(); if (!s) return [];
  const m = s.match(/https?:\/\/[^\s,;]+/i);
  if (!m) return [{ label: s.slice(0, 120), url: '' }];
  const rest = s.replace(m[0], '').replace(/^[\s,;:–-]+|[\s,;:–-]+$/g, '');
  let host = ''; try { host = new URL(m[0]).hostname; } catch (e) { /* not a URL after all */ }
  return [{ label: (rest || host || m[0]).slice(0, 120), url: m[0] }];
}

/**
 * Make a post: a News content (status Idea) for the event, on the prep day when it is still to come, else the event
 * day (today for an event already running). Title, idea = the brief, key message = the angle (kept in c.radar when
 * a message is given), sources from the event; c.radar.eventId links it back.
 */
export function eventToContent(e, { by, brand = {}, today, message = '' } = {}) {
  const base = newContent({ title: e.title, by, brand });
  const prep = prepDay(e), date = prep >= today ? prep : e.date >= today ? e.date : today;
  const msg = str(message).trim(), angle = str(e.angle).trim();
  return {
    ...base,
    status: 'Idea', date,
    brief: { ...base.brief, idea: str(e.brief).trim() || e.title, message: msg || angle },
    formula: { type: 'news', size: imp(e) >= 4 ? 'big' : 'small' },
    sources: sourcesOf(e.source),
    radar: msg && angle ? { eventId: e.id, angle } : { eventId: e.id },
  };
}

const rid = (p) => p + Math.random().toString(36).slice(2, 10);
const STATUS_IDS = STATUS.map((s) => s.id);
/** A clean stored event (unknown fields dropped), or null without a title or a valid date */
export function cleanEvent(x) {
  if (!x) return null;
  const title = str(x.title).trim().slice(0, 140), date = str(x.date);
  if (!title || !isDate(date)) return null;
  const end = isDate(x.end) && x.end > date ? x.end : '';
  const cats = [...new Set((Array.isArray(x.cats) ? x.cats : []).filter((c) => CATS.some((k) => k.id === c)))];
  const e = {
    id: str(x.id) || rid('ev'), title, date, end, impact: imp(x), cats, cert: CERT[x.cert] ? x.cert : 'confirmed',
    brief: str(x.brief).trim().slice(0, 2000), angle: str(x.angle).trim().slice(0, 1000), source: str(x.source).trim().slice(0, 500),
    status: STATUS_IDS.includes(x.status) ? x.status : '',
  };
  if (str(x.contentId)) e.contentId = x.contentId;
  if (str(x.country)) e.country = x.country.slice(0, 4);
  if (/^\d\d:\d\d$/.test(str(x.time))) e.time = x.time;
  return e;
}
/** A clean running story, or null without a title */
export function cleanStory(x) {
  const title = str(x && x.title).trim().slice(0, 140); if (!title) return null;
  return { id: str(x.id) || rid('st'), title, brief: str(x.brief).trim().slice(0, 2000), impact: imp(x) };
}
/** The list with `item` put in place of the one with its id (or added) */
export const upsert = (list, item) => { const L = (list || []).slice(), i = L.findIndex((x) => x && x.id === item.id); if (i >= 0) L[i] = item; else L.push(item); return L; };
export const removeById = (list, id) => (list || []).filter((x) => x && x.id !== id);
/** The stored list after a status change: the event (auto ones too) is stored with its status and `extra` (e.g. contentId) */
export function storeStatus(stored, e, status, extra = {}) {
  const c = cleanEvent({ ...e, status, ...extra });
  return c ? upsert(stored, c) : (stored || []).slice();
}
