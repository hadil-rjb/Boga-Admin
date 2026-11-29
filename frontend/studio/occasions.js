/* ============================================================
   Studio Occasions: the seasonal calendar behind "Seasonal posts" (content-ui.js), with no DOM.
   Occasions come in groups a brand turns on (brand.seasons): global days, Islamic days (lunar, so the dates are the
   expected ones and may move by a day with the moon sighting), Tunisia, France, fintech and design & tech days.
   Without a saved choice, suggestGroups() picks them from the brand (industry, about, audience, language), and a
   fintech brand gets money-minded angles on the general days. occasionsIn() lists them for a date range,
   seasonalContent() turns one into a planned piece of content (status Idea, brief filled for the brand, c.occasion set
   so it is never generated twice). Pure, unit-tested (occasions.test.js).
   ============================================================ */

export const OCCASION_GROUPS = [
  ['global', 'Global'], ['fintech', 'Fintech'], ['islamic', 'Islamic'], ['tn', 'Tunisia'], ['fr', 'France'], ['design', 'Design & tech'],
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
  { key: 'new-year', g: 'global', n: 'New Year', on: '01-01', angle: 'Wish your audience a happy new year and share what you look forward to.', fin: 'New year, new money goals: one practical tip to start the year with clear finances.' },
  { key: 'valentine', g: 'global', n: "Valentine's Day", on: '02-14', angle: 'A light, warm post about what your audience loves (or what you love about them).', fin: 'Love your money: a light post on a healthy relationship with money.' },
  { key: 'womens-day', g: 'global', n: "International Women's Day", on: '03-08', angle: 'Celebrate women in your field or team, with respect and without clichés.', fin: 'Celebrate women in finance and fintech, and what financial inclusion means for women.' },
  { key: 'earth-day', g: 'global', n: 'Earth Day', on: '04-22', angle: 'Something real you do, or tips, for a lighter footprint.', fin: 'Greener money: paperless, sustainable choices and what your product does to help.' },
  { key: 'labour-day', g: 'global', n: 'Labour Day', on: '05-01', angle: 'Thank the people who make the work happen.' },
  { key: 'halloween', g: 'global', n: 'Halloween', on: '10-31', angle: 'A playful post: the scariest thing in your field.' },
  { key: 'black-friday', g: 'global', n: 'Black Friday', on: (y) => shift(nthWeekday(y, 11, 4, 4), 1), angle: 'An offer or a useful counterpoint to the shopping rush.', fin: 'Shop smart: secure payments, spotting scams and avoiding impulse spending.' },
  { key: 'christmas', g: 'global', n: 'Christmas', on: '12-25', angle: 'Seasonal greetings: warm wishes for the holidays.', fin: 'Seasonal greetings, with a nod to festive spending: budgets, gifts and secure payments.' },
  { key: 'new-years-eve', g: 'global', n: "New Year's Eve", on: '12-31', angle: 'Look back at the year: a thank-you and a highlight or two.', fin: 'Thank your customers and community, with a highlight or two of the year.' },
  // Fintech
  { key: 'privacy-day', g: 'fintech', n: 'Data Privacy Day', on: '01-28', angle: 'How you protect customer data, and one privacy habit everyone should have.' },
  { key: 'safer-internet', g: 'fintech', n: 'Safer Internet Day', on: (y) => nthWeekday(y, 2, 2, 2), angle: 'Staying safe online: phishing, passwords and secure payments.' },
  { key: 'consumer-rights', g: 'fintech', n: 'World Consumer Rights Day', on: '03-15', angle: 'Fair, transparent finance: what customers should expect, and how you deliver it.' },
  { key: 'money-week', g: 'fintech', n: 'Global Money Week', on: (y) => nthWeekday(y, 3, 1, 3), angle: 'Financial literacy for young people: one money lesson worth sharing.' },
  { key: 'literacy-month', g: 'fintech', n: 'Financial Literacy Month', on: '04-01', angle: 'Kick off a month of simple, useful money tips.' },
  { key: 'remittances-day', g: 'fintech', n: 'International Day of Family Remittances', on: '06-16', angle: 'Sending money home: the people behind remittances, and making it cheaper and safer.' },
  { key: 'entrepreneurs-day', g: 'fintech', n: "World Entrepreneurs' Day", on: '08-21', angle: 'Celebrate founders: a lesson about money and building a business.' },
  { key: 'cyber-month', g: 'fintech', n: 'Cybersecurity Awareness Month', on: '10-01', angle: 'Start the month with one security tip for accounts and payments.' },
  { key: 'investor-week', g: 'fintech', n: 'World Investor Week', on: (y) => nthWeekday(y, 10, 1, 1), angle: 'Investor education: a clear, responsible tip (no promises of returns).' },
  { key: 'savings-day', g: 'fintech', n: 'World Savings Day', on: '10-31', angle: 'Why saving matters, with one easy habit to start.' },
  { key: 'fraud-week', g: 'fintech', n: 'International Fraud Awareness Week', on: (y) => nthWeekday(y, 11, 0, 3), angle: 'How to spot a scam, and what you do to protect customers.' },
  { key: 'entrepreneurship-week', g: 'fintech', n: 'Global Entrepreneurship Week', on: (y) => nthWeekday(y, 11, 1, 3), angle: 'Support for founders and small businesses: tools, tips and stories.' },
  { key: 'banks-day', g: 'fintech', n: 'International Day of Banks', on: '12-04', angle: 'How banking is changing, and your part in making finance simpler.' },
  // Islamic
  { key: 'ramadan', g: 'islamic', n: 'Ramadan begins', on: (y) => LUNAR.ramadan[y] || null, lunar: true, angle: 'Ramadan Kareem: wish your audience a blessed month.', fin: 'Ramadan Kareem, with a gentle nod to mindful spending, zakat and giving.' },
  { key: 'eid-fitr', g: 'islamic', n: 'Eid al-Fitr', on: (y) => LUNAR['eid-fitr'][y] || null, lunar: true, angle: 'Eid Mubarak: warm wishes to end Ramadan.', fin: 'Eid Mubarak: warm wishes, and tips for sending money and gifts to family safely.' },
  { key: 'eid-adha', g: 'islamic', n: 'Eid al-Adha', on: (y) => LUNAR['eid-adha'][y] || null, lunar: true, angle: 'Eid al-Adha Mubarak: wishes of peace and togetherness.', fin: 'Eid al-Adha Mubarak: wishes of togetherness, and budgeting for the season.' },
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

/* ---------- the brand: which groups to suggest, and whether it is a fintech brand ---------- */
const textOf = (b) => [b && b.industry, b && b.about, b && b.tagline, b && b.audience, b && b.name].filter(Boolean).join(' ').toLowerCase();
const FIN = /fin ?tech|financ|bank|payment|\bpay\b|money|wallet|invest|trading|forex|crypto|credit|loan|insur|lending|wealth|neobank/;
const DESIGN = /\bux\b|\bui\b|design|product|software|\bsaas\b/;
/** Whether the brand works in finance (industry, about, tagline, audience or name) */
export const isFintech = (brand) => FIN.test(textOf(brand));
/** The groups that fit the brand: Global, plus Fintech, Islamic, Tunisia, France, Design & tech when its text or language suggests them */
export function suggestGroups(brand) {
  const t = textOf(brand), lang = String((brand && brand.lang) || '').toLowerCase(), out = ['global'];
  if (FIN.test(t)) out.push('fintech');
  if (lang === 'arabic' || /tunis|maghreb|mena\b|arab|gulf|saudi|emirat|morocc|alger|egypt|muslim|islam|halal/.test(t)) out.push('islamic');
  if (/tunis/.test(t)) out.push('tn');
  if (lang === 'french' || /france|french|paris/.test(t)) out.push('fr');
  if (DESIGN.test(t)) out.push('design');
  return OCCASION_GROUPS.map(([k]) => k).filter((k) => out.includes(k));
}

const dateOf = (def, y) => (typeof def.on === 'function' ? def.on(y) : `${y}-${def.on}`);

/**
 * The occasions between from and to ('YYYY-MM-DD', both included) for the given groups, by date:
 * { id: 'key@date', key, group, name, date, angle, lunar }
 */
export function occasionsIn(from, to, groups = DEFAULT_GROUPS, { fintech = false } = {}) {
  const on = new Set(groups || []), out = [];
  if (!from || !to || from > to) return out;
  for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) {
    DEFS.forEach((d) => {
      if (!on.has(d.g)) return;
      const date = dateOf(d, y);
      if (date && date >= from && date <= to) out.push({ id: `${d.key}@${date}`, key: d.key, group: d.g, name: d.n, date, angle: (fintech && d.fin) || d.angle, lunar: !!d.lunar });
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}

/** The groups a brand shows: its saved list (known groups only), else the ones that fit it */
export function brandGroups(brand) {
  const s = brand && Array.isArray(brand.seasons) ? brand.seasons.filter((g) => OCCASION_GROUPS.some(([k]) => k === g)) : null;
  return s || suggestGroups(brand);
}

/** Whether the occasion already has a post on the calendar (same occasion id, with a planned date). One taken off the
 *  calendar (no date) or deleted doesn't count, so the occasion can be generated again. */
export const hasOccasion = (contents, o) => (contents || []).some((c) => c && c.occasion === o.id && /^\d{4}-\d{2}-\d{2}$/.test(String(c.date || '')));

/** A planned content for the occasion, from a blank content (newContent): status Idea, brief filled, c.occasion set.
 *  The idea ties the occasion to the brand, so AI drafts speak about what the brand does, not generic wishes. */
export function seasonalContent(base, o, brand) {
  const b = brand || {}, who = String(b.name || '').trim(), field = String(b.industry || '').trim();
  const idea = who ? `${o.name}: a seasonal post from ${who}${field ? ` (${field})` : ''} that links the occasion to what we do, not a generic greeting` : `${o.name}: seasonal post`;
  return {
    ...base,
    title: o.name,
    status: 'Idea',
    date: o.date,
    occasion: o.id,
    brief: { ...base.brief, idea, objective: 'Engagement', message: o.angle },
  };
}
