/* ============================================================
   Studio Occasions: the seasonal calendar behind "Seasonal posts" (content-ui.js), with no DOM.
   Occasions come in groups a brand turns on (brand.seasons): global days, Islamic days (lunar, so the dates are the
   expected ones and may move by a day with the moon sighting), Tunisia, France, and design & tech days. occasionsIn()
   lists them for a date range, seasonalContent() turns one into a planned piece of content (status Idea, brief filled,
   c.occasion set so it is never generated twice). Pure, unit-tested (occasions.test.js).
   ============================================================ */

export const OCCASION_GROUPS = [
  ['global', 'Global'], ['islamic', 'Islamic'], ['tn', 'Tunisia'], ['fr', 'France'], ['design', 'Design & tech'],
];
export const DEFAULT_GROUPS = ['global', 'islamic', 'design'];

const pad2 = (n) => String(n).padStart(2, '0');
const ymd = (y, m, d) => `${y}-${pad2(m)}-${pad2(d)}`;
const utc = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const fromUtc = (dt) => ymd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
const shift = (k, n) => { const d = utc(k); d.setUTCDate(d.getUTCDate() + n); return fromUtc(d); };

/** The n-th weekday (0 = Sunday) of a month; n = -1 is the last one */
export function nthWeekday(y, m, wd, n) {
  if (n > 0) { const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); return ymd(y, m, 1 + ((wd - first + 7) % 7) + (n - 1) * 7); }
  const lastDay = new Date(Date.UTC(y, m, 0)), back = (lastDay.getUTCDay() - wd + 7) % 7;
  return ymd(y, m, lastDay.getUTCDate() - back);
}
/** Western Easter Sunday (anonymous Gregorian algorithm) */
export function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return ymd(y, month, day);
}
/** France's Fête des mères: last Sunday of May, or the first Sunday of June when that is Pentecost */
function fetesDesMeres(y) { const s = nthWeekday(y, 5, 0, -1); return s === shift(easter(y), 49) ? nthWeekday(y, 6, 0, 1) : s; }

/* Islamic days: expected dates (Umm al-Qura / astronomical); they may move by a day with the moon sighting */
const LUNAR = {
  ramadan: { 2025: '2025-03-01', 2026: '2026-02-18', 2027: '2027-02-08', 2028: '2028-01-28', 2029: '2029-01-16' },
  'eid-fitr': { 2025: '2025-03-30', 2026: '2026-03-20', 2027: '2027-03-09', 2028: '2028-02-26', 2029: '2029-02-14' },
  'eid-adha': { 2025: '2025-06-06', 2026: '2026-05-27', 2027: '2027-05-16', 2028: '2028-05-05', 2029: '2029-04-24' },
  hijri: { 2025: '2025-06-26', 2026: '2026-06-16', 2027: '2027-06-06', 2028: '2028-05-25', 2029: '2029-05-14' },
  mawlid: { 2025: '2025-09-04', 2026: '2026-08-25', 2027: '2027-08-14', 2028: '2028-08-03', 2029: '2029-07-24' },
};

/**
 * Every occasion: key, group, name, when (fixed 'MM-DD' or a function of the year returning 'YYYY-MM-DD' or null),
 * an angle for the brief, and `lunar` when the date can move.
 */
const DEFS = [
  // Global
  { key: 'new-year', g: 'global', n: 'New Year', on: '01-01', angle: 'Wish your audience a happy new year and share what you look forward to.' },
  { key: 'valentine', g: 'global', n: "Valentine's Day", on: '02-14', angle: 'A light, warm post about what your audience loves (or what you love about them).' },
  { key: 'womens-day', g: 'global', n: "International Women's Day", on: '03-08', angle: 'Celebrate women in your field or team, with respect and without clichés.' },
  { key: 'earth-day', g: 'global', n: 'Earth Day', on: '04-22', angle: 'Something real you do, or tips, for a lighter footprint.' },
  { key: 'labour-day', g: 'global', n: 'Labour Day', on: '05-01', angle: 'Thank the people who make the work happen.' },
  { key: 'halloween', g: 'global', n: 'Halloween', on: '10-31', angle: 'A playful post: the scariest thing in your field.' },
  { key: 'black-friday', g: 'global', n: 'Black Friday', on: (y) => shift(nthWeekday(y, 11, 4, 4), 1), angle: 'An offer or a useful counterpoint to the shopping rush.' },
  { key: 'christmas', g: 'global', n: 'Christmas', on: '12-25', angle: 'Seasonal greetings: warm wishes for the holidays.' },
  { key: 'new-years-eve', g: 'global', n: "New Year's Eve", on: '12-31', angle: 'Look back at the year: a thank-you and a highlight or two.' },
  // Islamic
  { key: 'ramadan', g: 'islamic', n: 'Ramadan begins', on: (y) => LUNAR.ramadan[y] || null, lunar: true, angle: 'Ramadan Kareem: wish your audience a blessed month.' },
  { key: 'eid-fitr', g: 'islamic', n: 'Eid al-Fitr', on: (y) => LUNAR['eid-fitr'][y] || null, lunar: true, angle: 'Eid Mubarak: warm wishes to end Ramadan.' },
  { key: 'eid-adha', g: 'islamic', n: 'Eid al-Adha', on: (y) => LUNAR['eid-adha'][y] || null, lunar: true, angle: 'Eid al-Adha Mubarak: wishes of peace and togetherness.' },
  { key: 'hijri', g: 'islamic', n: 'Islamic New Year', on: (y) => LUNAR.hijri[y] || null, lunar: true, angle: 'Wish your audience a happy Hijri new year.' },
  { key: 'mawlid', g: 'islamic', n: 'Mawlid', on: (y) => LUNAR.mawlid[y] || null, lunar: true, angle: 'Greetings for the Prophet’s birthday (Mawlid an-Nabawi).' },
  // Tunisia
  { key: 'tn-revolution', g: 'tn', n: 'Revolution and Youth Day', on: '01-14', angle: 'A respectful post for Tunisia’s Revolution and Youth Day.' },
  { key: 'tn-independence', g: 'tn', n: 'Tunisia Independence Day', on: '03-20', angle: 'Celebrate Tunisia’s Independence Day.' },
  { key: 'tn-martyrs', g: 'tn', n: "Martyrs' Day", on: '04-09', angle: 'A sober, respectful tribute for Martyrs’ Day.' },
  { key: 'tn-republic', g: 'tn', n: 'Republic Day', on: '07-25', angle: 'Celebrate Tunisia’s Republic Day.' },
  { key: 'tn-women', g: 'tn', n: "Tunisian Women's Day", on: '08-13', angle: 'Celebrate Tunisian women (Fête de la Femme).' },
  { key: 'tn-evacuation', g: 'tn', n: 'Evacuation Day', on: '10-15', angle: 'A respectful post for Evacuation Day.' },
  // France
  { key: 'fr-easter', g: 'fr', n: 'Pâques', on: (y) => easter(y), angle: 'Joyeuses Pâques: a light seasonal greeting.' },
  { key: 'fr-mothers', g: 'fr', n: 'Fête des mères', on: (y) => fetesDesMeres(y), angle: 'Celebrate mothers, warmly.' },
  { key: 'fr-fathers', g: 'fr', n: 'Fête des pères', on: (y) => nthWeekday(y, 6, 0, 3), angle: 'Celebrate fathers, warmly.' },
  { key: 'fr-music', g: 'fr', n: 'Fête de la musique', on: '06-21', angle: 'What your team listens to while working.' },
  { key: 'fr-national', g: 'fr', n: 'Fête nationale (14 juillet)', on: '07-14', angle: 'Celebrate the 14th of July.' },
  { key: 'fr-rentree', g: 'fr', n: 'La rentrée', on: (y) => nthWeekday(y, 9, 1, 1), angle: 'Back-to-work energy: what is coming this season.' },
  // Design & tech
  { key: 'employee-day', g: 'design', n: 'Employee Appreciation Day', on: (y) => nthWeekday(y, 3, 5, 1), angle: 'Show the people behind your work.' },
  { key: 'creativity-day', g: 'design', n: 'World Creativity and Innovation Day', on: '04-21', angle: 'A creative process, idea or tip worth sharing.' },
  { key: 'design-day', g: 'design', n: 'World Design Day', on: '04-27', angle: 'Why design matters, with an example from your work.' },
  { key: 'gaad', g: 'design', n: 'Global Accessibility Awareness Day', on: (y) => nthWeekday(y, 5, 4, 3), angle: 'One accessibility practice everyone can apply.' },
  { key: 'usability-day', g: 'design', n: 'World Usability Day', on: (y) => nthWeekday(y, 11, 4, 2), angle: 'A usability lesson or a before/after that made life easier.' },
  { key: 'disability-day', g: 'design', n: 'International Day of Persons with Disabilities', on: '12-03', angle: 'Inclusive design: who is left out, and how to fix it.' },
];

const dateOf = (def, y) => (typeof def.on === 'function' ? def.on(y) : `${y}-${def.on}`);

/**
 * The occasions between from and to ('YYYY-MM-DD', both included) for the given groups, by date:
 * { id: 'key@date', key, group, name, date, angle, lunar }
 */
export function occasionsIn(from, to, groups = DEFAULT_GROUPS) {
  const on = new Set(groups || []), out = [];
  if (!from || !to || from > to) return out;
  for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) {
    DEFS.forEach((d) => {
      if (!on.has(d.g)) return;
      const date = dateOf(d, y);
      if (date && date >= from && date <= to) out.push({ id: `${d.key}@${date}`, key: d.key, group: d.g, name: d.n, date, angle: d.angle, lunar: !!d.lunar });
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}

/** The groups a brand shows: its saved list (known groups only), else the default */
export function brandGroups(brand) {
  const s = brand && Array.isArray(brand.seasons) ? brand.seasons.filter((g) => OCCASION_GROUPS.some(([k]) => k === g)) : null;
  return s || DEFAULT_GROUPS.slice();
}

/** Whether content was already made for this occasion (same occasion id) */
export const hasOccasion = (contents, o) => (contents || []).some((c) => c && c.occasion === o.id);

/** A planned content for the occasion, from a blank content (newContent): status Idea, brief filled, c.occasion set */
export function seasonalContent(base, o) {
  return {
    ...base,
    title: o.name,
    status: 'Idea',
    date: o.date,
    occasion: o.id,
    brief: { ...base.brief, idea: `${o.name}: seasonal post`, objective: 'Engagement', message: o.angle },
  };
}
