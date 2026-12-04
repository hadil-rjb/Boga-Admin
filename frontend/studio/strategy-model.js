/* ============================================================
   Studio Strategy Model: the content strategy behind "Content strategy" (pillars, weekly rhythm, countries) and the
   AI proposals it produces, with no DOM. normalizeStrategy() cleans what is saved, openSlots() finds the days that
   still need a post in a date window (calendarSlots() turns them into the calendar's open-slot chips), pillarDeficits() says which pillar is behind its target share, and
   proposalToContent() turns an accepted proposal into a planned piece of content (status Idea). Dates are
   YYYY-MM-DD strings, weekdays are 1 = Monday .. 7 = Sunday. Shared with the backend (synced copy), so it stays
   pure ESM. Unit-tested (strategy-model.test.js).
   ============================================================ */

export const PILLAR_COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ec4899', '#06b6d4', '#8b5cf6'];
export const REJECT_REASONS = ['Off-brand', 'Not timely', 'Already covered', 'Too generic'];

/* Mirrors COUNTRY_CODES in backend/src/social/calendar/feeds.ts (that file is TypeScript, so it is repeated here) */
export const COUNTRY_CODES = ['US', 'EU', 'GB', 'JP', 'CN', 'CA', 'AU', 'NZ', 'CH', 'DE', 'FR', 'IT', 'ES'];
export const MAX_PILLARS = 6;
const RECENT_DAYS = 60;

const str = (v) => (typeof v === 'string' ? v : '');
const pad2 = (n) => String(n).padStart(2, '0');
const ymd = (y, m, d) => `${y}-${pad2(m)}-${pad2(d)}`;
const utc = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const fromUtc = (dt) => ymd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
const shift = (k, n) => { const d = utc(k); d.setUTCDate(d.getUTCDate() + n); return fromUtc(d); };
const isDate = (k) => {
  if (typeof k !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(k)) return false;
  return fromUtc(utc(k)) === k;
};
const todayKey = () => fromUtc(new Date());
const num = (v, fallback) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Number(v) : fallback);

/* Shares as whole numbers adding up to 100 (largest remainder); an equal split when they are all 0 */
function normalizeShares(raw) {
  const n = raw.length;
  if (!n) return [];
  const clean = raw.map((v) => Math.max(0, num(v, 0)));
  const total = clean.reduce((a, b) => a + b, 0);
  const exact = total > 0 ? clean.map((v) => (v * 100) / total) : clean.map(() => 100 / n);
  const shares = exact.map(Math.floor);
  let left = 100 - shares.reduce((a, b) => a + b, 0);
  const order = exact.map((v, i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; left > 0; k = (k + 1) % n, left--) shares[order[k][1]]++;
  return shares;
}

/** A clean strategy: pillars (max 6, shares adding up to 100), weekly rhythm, auto flag, countries and post rules (riskWarning, swipeCue) */
export function normalizeStrategy(s, brand) {
  const src = s && typeof s === 'object' ? s : {};
  const rawPillars = (Array.isArray(src.pillars) ? src.pillars : []).filter((p) => p && typeof p === 'object').slice(0, MAX_PILLARS);
  const shares = normalizeShares(rawPillars.map((p) => p.share));
  const pillars = rawPillars.map((p, i) => ({
    id: str(p.id) || 'pl' + (i + 1), name: str(p.name), share: shares[i], desc: str(p.desc),
  }));

  const r = src.rhythm && typeof src.rhythm === 'object' ? src.rhythm : {};
  const perWeek = Math.min(14, Math.max(1, Math.round(num(r.perWeek, 3))));
  const days = Array.isArray(r.days)
    ? [...new Set(r.days.map(Number).filter((d) => Number.isInteger(d) && d >= 1 && d <= 7))].sort((a, b) => a - b)
    : [1, 3, 5];
  const f = r.formats && typeof r.formats === 'object' ? r.formats : {};
  const single = Math.min(100, Math.max(0, Math.round(num(f.single, 50))));
  const carousel = f.carousel === undefined ? 100 - single : Math.min(100, Math.max(0, Math.round(num(f.carousel, 50))));

  let countries;
  if (Array.isArray(src.countries)) countries = [...new Set(src.countries.filter((c) => COUNTRY_CODES.includes(c)))];
  else {
    countries = ['US', 'EU'];
    if (/^fr|french|français/i.test(str(brand && brand.lang))) countries.push('FR');
  }

  // Post rules for the Content Formula check: a risk warning on every slide (its wording; '' = off) and a swipe cue
  const riskWarning = str(src.riskWarning).trim().slice(0, 200);
  return { pillars, rhythm: { perWeek, days, formats: { single, carousel } }, auto: src.auto === true, countries, riskWarning, swipeCue: src.swipeCue === true };
}

/** Pillar suggestions from the AI response (untrusted): named, clipped, shares as numbers, no duplicate names, at most 6 */
export function cleanPillarSuggestions(r) {
  const seen = new Set(), out = [];
  for (const p of (r && Array.isArray(r.pillars) ? r.pillars : [])) {
    if (!p || typeof p !== 'object') continue;
    const name = str(p.name).trim().slice(0, 60), key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    out.push({ name, desc: str(p.desc).trim().slice(0, 200), share: Math.max(0, num(p.share, 0)) });
    if (out.length >= MAX_PILLARS) break;
  }
  return out;
}

/** The pillar list after adding suggestions: ones whose (non-blank) name is already there are skipped, the list stops at 6, and new ids never clash. Shares are left for normalizeStrategy to balance (a suggestion without a share gets an equal one) */
export function addPillars(pillars, adds) {
  const list = (Array.isArray(pillars) ? pillars : []).map((p) => ({ ...p }));
  const names = new Set(list.map((p) => str(p.name).trim().toLowerCase()).filter(Boolean));
  const ids = new Set(list.map((p) => p.id));
  for (const a of Array.isArray(adds) ? adds : []) {
    if (list.length >= MAX_PILLARS) break;
    const name = str(a && a.name).trim();
    if (name && names.has(name.toLowerCase())) continue; // blank names (a pillar still being named) never count as duplicates
    if (name) names.add(name.toLowerCase());
    let n = list.length + 1; while (ids.has('pl' + n)) n++;
    ids.add('pl' + n);
    const share = num(a.share, 0) > 0 ? num(a.share, 0) : Math.round(100 / (list.length + 1));
    list.push({ id: 'pl' + n, name, desc: str(a.desc), share });
  }
  return list;
}

/** Whether the strategy has enough pillars (3) to plan from */
export function isSetUp(s) { return !!(s && Array.isArray(s.pillars) && s.pillars.length >= 3); }

/** The Monday of the week a date falls in */
export function weekStart(date) {
  const wd = utc(date).getUTCDay() || 7;
  return shift(date, 1 - wd);
}
/** The Monday to Sunday week after the one a date falls in */
export function followingWeek(date) {
  const from = shift(weekStart(date), 7);
  return { from, to: shift(from, 6) };
}
/** ISO 8601 week key, e.g. '2026-W50' (the year is the week's Thursday's year) */
export function isoWeekKey(date) {
  const thu = shift(weekStart(date), 3);
  const year = Number(thu.slice(0, 4));
  const jan1 = ymd(year, 1, 1);
  const week = Math.floor((utc(thu) - utc(jan1)) / 86400000 / 7) + 1;
  return `${year}-W${pad2(week)}`;
}

const dated = (list) => (Array.isArray(list) ? list : []).filter((x) => x && isDate(x.date));

/** The days in a window that still need a post: per week, perWeek minus what is planned or proposed (pending), rhythm days first; a day repeats when perWeek exceeds the free days */
export function openSlots({ from, to, today, strategy, contents, proposals }) {
  if (!isDate(from) || !isDate(to) || from > to) return [];
  const st = normalizeStrategy(strategy);
  const { perWeek, days } = st.rhythm;
  const pending = dated(proposals).filter((p) => !p.status || p.status === 'pending');
  const items = [...dated(contents), ...pending];
  const taken = new Set(items.map((x) => x.date));
  const floor = isDate(today) ? today : null;
  const out = [];
  for (let mon = weekStart(from); mon <= to; mon = shift(mon, 7)) {
    const sun = shift(mon, 6);
    let need = perWeek - items.filter((x) => x.date >= mon && x.date <= sun).length;
    if (need <= 0) continue;
    const free = [];
    for (let i = 0; i < 7; i++) {
      const d = shift(mon, i);
      if (d < from || d > to || (floor && d < floor) || taken.has(d)) continue;
      free.push({ d, rhythm: days.includes(i + 1) });
    }
    const order = [...free.filter((x) => x.rhythm), ...free.filter((x) => !x.rhythm)].map((x) => x.d);
    if (!order.length) continue;
    const picked = [];
    for (let k = 0; need > 0; k++, need--) picked.push(order[k % order.length]);
    out.push(...picked.sort());
  }
  return out;
}

/** The open-slot chips for a calendar window: openSlots' days, each once, leaving out any day that holds a pending proposal (its ghost tile shows there instead) */
export function calendarSlots({ from, to, today, strategy, contents, proposals }) {
  const pendingDays = new Set(dated(proposals).filter((p) => !p.status || p.status === 'pending').map((p) => p.date));
  const days = [...new Set(openSlots({ from, to, today, strategy, contents, proposals }))];
  return days.filter((d) => !pendingDays.has(d)).map((date) => ({ date, kind: 'open' }));
}

/** Each pillar's target share against its actual share of recent and upcoming content, the furthest behind first */
export function pillarDeficits(strategy, contents, today) {
  const st = normalizeStrategy(strategy);
  const since = shift(isDate(today) ? today : todayKey(), -RECENT_DAYS);
  const counted = (Array.isArray(contents) ? contents : []).filter((c) => c && c.pillar && (isDate(c.date) ? c.date >= since : false));
  const total = counted.length;
  return st.pillars.map((p) => {
    const actual = total ? Math.round((counted.filter((c) => c.pillar === p.id).length * 100) / total) : 0;
    return { id: p.id, name: p.name, target: p.share, actual, gap: p.share - actual };
  }).sort((a, b) => b.gap - a.gap);
}

/** How many pieces are planned in a week against the weekly target */
export function weekProgress({ from, to, strategy, contents }) {
  const st = normalizeStrategy(strategy);
  const planned = dated(contents).filter((c) => c.date >= from && c.date <= to).length;
  return { planned, target: st.rhythm.perWeek };
}

/** An accepted proposal as a planned piece of content (status Idea); the networks are picked while writing */
export function proposalToContent(p, { by, brand = {} } = {}) {
  const now = Date.now();
  return {
    id: 'p_' + p.id,
    title: p.title, status: 'Idea', date: p.date,
    brief: { idea: p.title, objective: str(p.objective), audience: str(brand.audience), message: '', format: p.format, pf: [] },
    copy: { hook: '', body: '', cta: str(brand.cta), caption: '' },
    slides: [], review: {}, comments: [],
    pillar: p.pillar,
    strategy: { proposalId: p.id, angle: str(p.angle), why: p.why, sources: p.sources },
    by, at: now, upd: now,
  };
}
