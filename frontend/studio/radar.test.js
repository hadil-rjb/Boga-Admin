import { describe, it, expect } from 'vitest';
import { marketDay, isMarket, IMPACT, CATS, CERT, STATUS, LEAD, imp, countdown, prepDay, prepInfo, upNext, dayHeat, eventsOnDay, econToEvents, mergeEvents, eventToContent, cleanEvent, cleanStory, storeStatus, removeById, upsert } from './radar.js';

const ev = (o) => ({ id: 'e1', title: 'Fed decision', date: '2026-12-09', impact: 5, cats: ['macro'], cert: 'confirmed', brief: 'FOMC meets.', angle: 'Poll: 25 or 50?', source: 'Federal Reserve calendar', status: '', ...o });

describe('tables', () => {
  it('has the five impact levels, lead days, categories, certainties and statuses', () => {
    expect(IMPACT[5]).toEqual({ name: 'Huge', hint: 'Everyone will talk about it. Post for sure.' });
    expect(IMPACT[1].name).toBe('Low');
    expect(LEAD).toEqual({ 5: 7, 4: 5, 3: 3, 2: 2, 1: 1 });
    expect(CATS.map((c) => c.id)).toEqual(['macro', 'stocks', 'forex', 'crypto', 'commodities', 'ai', 'trend']);
    expect(CERT.expected).toBe('Expected date');
    expect(STATUS.map((s) => s.id)).toEqual(['post', 'maybe', 'skip', 'done']);
    expect(STATUS[3].name).toBe('Posted');
  });
  it('clamps the impact to 1–5', () => {
    expect(imp({ impact: 9 })).toBe(5);
    expect(imp({ impact: 0 })).toBe(1);
    expect(imp({})).toBe(1);
    expect(imp({ impact: '3' })).toBe(3);
  });
});

describe('countdown', () => {
  const t = '2026-12-04';
  it('says today, tomorrow, in N days', () => {
    expect(countdown(ev({ date: t }), t)).toBe('Today');
    expect(countdown(ev({ date: '2026-12-05' }), t)).toBe('Tomorrow');
    expect(countdown(ev({ date: '2026-12-09' }), t)).toBe('In 5 days');
  });
  it('says happening now inside a multi-day event', () => {
    expect(countdown(ev({ date: '2026-11-30', end: '2026-12-04' }), t)).toBe('Happening now');
  });
  it('says yesterday and N days ago after the end', () => {
    expect(countdown(ev({ date: '2026-12-03' }), t)).toBe('Yesterday');
    expect(countdown(ev({ date: '2026-11-20', end: '2026-11-30' }), t)).toBe('4 days ago');
  });
});

describe('prepInfo', () => {
  it('gives the prep day from the lead time', () => {
    expect(prepDay(ev({ impact: 5, date: '2026-12-09' }))).toBe('2026-12-02');
    expect(prepDay(ev({ impact: 3, date: '2026-12-10' }))).toBe('2026-12-07');
  });
  it('says Prep now once the prep day has come', () => {
    expect(prepInfo(ev({ impact: 5, date: '2026-12-09' }), '2026-12-04')).toEqual({ now: true, text: 'Prep now', date: '2026-12-02' });
  });
  it('says Prep from <day month> before that', () => {
    expect(prepInfo(ev({ impact: 4, date: '2026-12-08' }), '2026-11-28')).toEqual({ now: false, text: 'Prep from 3 Dec', date: '2026-12-03' });
  });
  it('is null for skipped, posted and past events', () => {
    expect(prepInfo(ev({ status: 'skip' }), '2026-12-04')).toBeNull();
    expect(prepInfo(ev({ status: 'done' }), '2026-12-04')).toBeNull();
    expect(prepInfo(ev({ date: '2026-12-01' }), '2026-12-04')).toBeNull();
  });
});

describe('upNext', () => {
  const t = '2026-12-04';
  const L = [
    ev({ id: 'a', date: '2026-12-20', impact: 2 }),
    ev({ id: 'b', date: '2026-12-10', impact: 4 }),
    ev({ id: 'c', date: '2026-12-10', impact: 5 }),
    ev({ id: 'd', date: '2027-03-01', impact: 5 }), // past the 60 days
    ev({ id: 'e', date: '2026-12-01' }), // over
    ev({ id: 'f', date: '2026-11-30', end: '2026-12-05', impact: 1 }), // running
    ev({ id: 'g', date: '2026-12-12', status: 'skip' }),
    ev({ id: 'h', date: '2026-12-12', status: 'done' }),
  ];
  it('lists the events of the next 60 days not skipped or posted, by date then size', () => {
    expect(upNext(L, t).map((e) => e.id)).toEqual(['f', 'c', 'b', 'a']);
  });
  it('sorts by size then date', () => {
    expect(upNext(L, t, { sort: 'size' }).map((e) => e.id)).toEqual(['c', 'b', 'a', 'f']);
  });
  it('honours the window and a minimum impact', () => {
    expect(upNext(L, t, { days: 10 }).map((e) => e.id)).toEqual(['f', 'c', 'b']);
    expect(upNext(L, t, { minImpact: 4 }).map((e) => e.id)).toEqual(['c', 'b']);
  });
});

describe('dayHeat and eventsOnDay', () => {
  const L = [ev({ id: 'a', date: '2026-12-09', impact: 3 }), ev({ id: 'b', date: '2026-12-08', end: '2026-12-10', impact: 4 }), ev({ id: 'c', date: '2026-12-11', impact: 2 })];
  it('gives the top impact on a day (0 when none), multi-day events included', () => {
    expect(dayHeat(L, '2026-12-09')).toBe(4);
    expect(dayHeat(L, '2026-12-11')).toBe(2);
    expect(dayHeat(L, '2026-12-12')).toBe(0);
    expect(dayHeat([], '2026-12-12')).toBe(0);
  });
  it('lists the events on a day, biggest first', () => {
    expect(eventsOnDay(L, '2026-12-09').map((e) => e.id)).toEqual(['b', 'a']);
  });
});

describe('econToEvents', () => {
  const feed = { date: '2026-12-04', events: [
    { id: 'tv1', at: '2026-12-04T13:30:00Z', country: 'US', currency: 'USD', title: 'Non Farm Payrolls', en: 'US Nonfarm Payrolls', impact: 'high', forecast: '150K', previous: '120K', source: 'tradingview' },
    { id: 'tv2', at: '2026-12-04T15:00:00Z', country: 'EU', currency: 'EUR', title: 'Retail Sales', en: 'EU Retail Sales (MoM)', impact: 'medium', forecast: null, previous: '0.1%' },
    { id: 'tv3', at: '2026-12-04T16:00:00Z', country: 'US', title: 'Baker Hughes', en: 'US Baker Hughes Rig Count', impact: 'low' },
  ] };
  it('keeps only high-impact events by default; headline releases are 5, the rest 4', () => {
    const L = econToEvents(feed, '2026-12-04');
    expect(L.map((e) => e.impact)).toEqual([5]);
    expect(L[0]).toMatchObject({ id: 'econ:2026-12-04:us-nonfarm-payrolls', title: 'US Nonfarm Payrolls', date: '2026-12-04', cats: ['macro'], cert: 'confirmed', status: '', auto: true, country: 'US' });
    expect(L[0].time).toMatch(/^\d\d:\d\d$/);
    expect(L[0].brief).toContain('Forecast 150K');
    expect(L[0].brief).toContain('previous 120K');
  });
  it('adds medium (3) only with includeMedium; low is always dropped', () => {
    expect(econToEvents(feed, '2026-12-04', { includeMedium: true }).map((e) => e.impact)).toEqual([5, 3]);
  });
  it('marks the headline releases as 5', () => {
    const hi = (country, en) => ({ country, en, impact: 'high' });
    const L = econToEvents([hi('US', 'US Core Inflation Rate (MoM)'), hi('US', 'US CPI (YoY)'), hi('US', 'US Fed Interest Rate Decision'), hi('US', 'FOMC Statement'), hi('US', 'US GDP Growth Rate QoQ'),
      hi('EU', 'ECB Interest Rate Decision'), hi('EU', 'EU Deposit Facility Rate'), hi('US', 'US ISM Manufacturing PMI'), hi('GB', 'UK GDP Growth Rate'), hi('GB', 'BoE Interest Rate Decision'), hi('US', 'US NFP')], '2026-12-10');
    expect(L.map((e) => [e.title, e.impact])).toEqual([
      ['US Core Inflation Rate (MoM)', 4], ['US CPI (YoY)', 5], ['US Fed Interest Rate Decision', 5], ['FOMC Statement', 5], ['US GDP Growth Rate QoQ', 5],
      ['ECB Interest Rate Decision', 5], ['EU Deposit Facility Rate', 5], ['US ISM Manufacturing PMI', 4], ['UK GDP Growth Rate', 4], ['BoE Interest Rate Decision', 4], ['US NFP', 5]]);
  });
  it('takes a plain array, drops bad rows and duplicates', () => {
    const L = econToEvents([{ title: 'CPI', impact: 'high' }, { title: 'CPI', impact: 'high' }, null, { impact: 'high' }], '2026-12-10');
    expect(L.map((e) => e.id)).toEqual(['econ:2026-12-10:cpi']);
    expect(econToEvents(null, '2026-12-10')).toEqual([]);
  });
});

describe('marketDay', () => {
  it('sums up the market events of a day, biggest first', () => {
    const L = [{ id: 'econ:d:a', title: 'US ISM', date: '2026-12-10', impact: 4, time: '16:00' }, { id: 'econ:d:b', title: 'US CPI', date: '2026-12-10', impact: 5, time: '14:30' },
      { id: 'econ:d:c', title: 'US Claims', date: '2026-12-10', impact: 4, time: '14:30' }, ev({ id: 'm', date: '2026-12-10' })];
    const m = marketDay(L, '2026-12-10');
    expect(m.label).toBe('US CPI +2');
    expect(m.top.impact).toBe(5);
    expect(m.list.map((e) => e.id)).toEqual(['econ:d:b', 'econ:d:c', 'econ:d:a']);
    expect(marketDay(L, '2026-12-11')).toBeNull();
    expect(isMarket(L[3])).toBe(false);
  });
});

describe('mergeEvents', () => {
  it('a stored event wins over the auto one with the same id; other auto ones are added', () => {
    const stored = [ev({ id: 'econ:2026-12-04:cpi', status: 'maybe', date: '2026-12-04' }), ev({ id: 'm1', date: '2026-12-01' })];
    const auto = [{ id: 'econ:2026-12-04:cpi', date: '2026-12-04', status: '' }, { id: 'econ:2026-12-04:nfp', date: '2026-12-04', status: '' }];
    const L = mergeEvents(stored, auto);
    expect(L.map((e) => e.id)).toEqual(['m1', 'econ:2026-12-04:cpi', 'econ:2026-12-04:nfp']);
    expect(L.find((e) => e.id === 'econ:2026-12-04:cpi').status).toBe('maybe');
  });
  it('copes with missing lists', () => {
    expect(mergeEvents(undefined, null)).toEqual([]);
  });
});

describe('eventToContent', () => {
  const brand = { audience: 'Retail traders', cta: 'Open an account' };
  it('plans a News content on the prep day, prefilled', () => {
    const c = eventToContent(ev({ source: 'https://www.federalreserve.gov/calendar' }), { by: 'Hadil', brand, today: '2026-11-20' });
    expect(c).toMatchObject({ title: 'Fed decision', status: 'Idea', date: '2026-12-02', by: 'Hadil' });
    expect(c.brief).toMatchObject({ idea: 'FOMC meets.', message: 'Poll: 25 or 50?', audience: 'Retail traders' });
    expect(c.formula).toMatchObject({ type: 'news', size: 'big' });
    expect(c.radar).toEqual({ eventId: 'e1' });
    expect(c.sources).toEqual([{ label: 'www.federalreserve.gov', url: 'https://www.federalreserve.gov/calendar' }]);
    expect(c.id).toMatch(/^c/);
  });
  it('uses the event day once the prep day has passed, and today for a running event', () => {
    expect(eventToContent(ev(), { today: '2026-12-05' }).date).toBe('2026-12-09');
    expect(eventToContent(ev({ date: '2026-12-01', end: '2026-12-10' }), { today: '2026-12-05' }).date).toBe('2026-12-05');
  });
  it('keeps a text source as a label and a smaller event as an update', () => {
    const c = eventToContent(ev({ impact: 3, source: 'BLS release schedule' }), { today: '2026-12-01' });
    expect(c.sources).toEqual([{ label: 'BLS release schedule', url: '' }]);
    expect(c.formula.size).toBe('small');
    expect(eventToContent(ev({ source: '' }), { today: '2026-12-01' }).sources).toEqual([]);
  });
  it('keeps the angle in radar when the message is already set', () => {
    const c = eventToContent(ev(), { today: '2026-12-01', message: 'Rates are going up' });
    expect(c.brief.message).toBe('Rates are going up');
    expect(c.radar).toEqual({ eventId: 'e1', angle: 'Poll: 25 or 50?' });
  });
  it('falls back to the title for the idea when there is no brief', () => {
    expect(eventToContent(ev({ brief: '' }), { today: '2026-12-01' }).brief.idea).toBe('Fed decision');
  });
});

describe('cleaning and storing', () => {
  it('cleans an event', () => {
    const e = cleanEvent({ title: '  CES  ', date: '2027-01-06', end: '2027-01-01', impact: 8, cats: ['ai', 'nope', 'ai'], cert: 'maybe', status: 'weird', extra: 1 });
    expect(e).toMatchObject({ title: 'CES', date: '2027-01-06', end: '', impact: 5, cats: ['ai'], cert: 'confirmed', status: '' });
    expect(e.id).toMatch(/^ev/);
    expect(e.extra).toBeUndefined();
    expect(cleanEvent({ title: '', date: '2027-01-06' })).toBeNull();
    expect(cleanEvent({ title: 'x', date: 'soon' })).toBeNull();
    expect(cleanEvent({ id: 'k', title: 'x', date: '2027-01-06', end: '2027-01-08', status: 'post', contentId: 'c1' })).toMatchObject({ id: 'k', end: '2027-01-08', status: 'post', contentId: 'c1' });
  });
  it('cleans a story', () => {
    expect(cleanStory({ title: ' Fed hiking ', brief: 'b', impact: 7 })).toMatchObject({ title: 'Fed hiking', brief: 'b', impact: 5 });
    expect(cleanStory({ title: ' ' })).toBeNull();
  });
  it('stores a status change, auto events included, without the auto flag', () => {
    const auto = { id: 'econ:2026-12-04:cpi', title: 'CPI', date: '2026-12-04', impact: 4, cats: ['macro'], cert: 'confirmed', status: '', auto: true, country: 'US', time: '14:30' };
    const L = storeStatus([], auto, 'post', { contentId: 'c9' });
    expect(L).toHaveLength(1);
    expect(L[0]).toMatchObject({ id: 'econ:2026-12-04:cpi', status: 'post', contentId: 'c9', country: 'US', time: '14:30' });
    expect(L[0].auto).toBeUndefined();
    const L2 = storeStatus(L, L[0], 'skip');
    expect(L2).toHaveLength(1);
    expect(L2[0].status).toBe('skip');
    expect(L2[0].contentId).toBe('c9');
  });
  it('upserts and removes by id', () => {
    const L = upsert([{ id: 'a', n: 1 }], { id: 'a', n: 2 });
    expect(L).toEqual([{ id: 'a', n: 2 }]);
    expect(upsert(L, { id: 'b' })).toHaveLength(2);
    expect(removeById(L, 'a')).toEqual([]);
  });
});
