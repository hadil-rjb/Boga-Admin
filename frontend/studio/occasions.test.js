import { describe, it, expect } from 'vitest';
import { occasionsIn, nthWeekday, easter, brandGroups, suggestGroups, isFintech, hasOccasion, seasonalContent } from './occasions.js';

describe('date helpers', () => {
  it('finds the n-th and last weekday of a month', () => {
    expect(nthWeekday(2026, 11, 4, 4)).toBe('2026-11-26'); // US Thanksgiving 2026
    expect(nthWeekday(2026, 11, 4, 2)).toBe('2026-11-12'); // World Usability Day 2026
    expect(nthWeekday(2027, 5, 0, -1)).toBe('2027-05-30');
    expect(nthWeekday(2026, 3, 5, 1)).toBe('2026-03-06');
  });
  it('computes Easter', () => {
    expect(easter(2026)).toBe('2026-04-05');
    expect(easter(2027)).toBe('2027-03-28');
    expect(easter(2024)).toBe('2024-03-31');
  });
});

describe('occasionsIn', () => {
  it('lists the groups asked for, by date, inside the range', () => {
    const L = occasionsIn('2026-12-01', '2027-01-31', ['global']);
    expect(L.map((o) => o.key)).toEqual(['christmas', 'new-years-eve', 'new-year']);
    expect(L[0]).toMatchObject({ id: 'christmas@2026-12-25', date: '2026-12-25', group: 'global', lunar: false });
  });
  it('crosses years and leaves out other groups', () => {
    const L = occasionsIn('2026-12-20', '2027-03-31', ['islamic']);
    expect(L.map((o) => o.id)).toEqual(['ramadan@2027-02-08', 'eid-fitr@2027-03-09']);
    expect(L.every((o) => o.lunar)).toBe(true);
  });
  it('computes moving days', () => {
    expect(occasionsIn('2026-11-01', '2026-11-30', ['global', 'design']).map((o) => o.id)).toEqual(['usability-day@2026-11-12', 'black-friday@2026-11-27']);
    // 2027: last Sunday of May is not Pentecost (May 16), so Fête des mères is May 30
    expect(occasionsIn('2027-05-01', '2027-06-30', ['fr']).find((o) => o.key === 'fr-mothers').date).toBe('2027-05-30');
  });
  it('never puts Fête des mères on Pentecost (it moves to the first Sunday of June)', () => {
    expect(occasionsIn('2004-05-01', '2004-06-30', ['fr']).find((o) => o.key === 'fr-mothers').date).toBe('2004-06-06'); // Pentecost 2004: May 30
    for (let yr = 2000; yr <= 2035; yr++) {
      const m = occasionsIn(`${yr}-05-01`, `${yr}-06-30`, ['fr']).find((o) => o.key === 'fr-mothers').date;
      const e = new Date(easter(yr) + 'T00:00:00Z'); e.setUTCDate(e.getUTCDate() + 49);
      expect(m).not.toBe(e.toISOString().slice(0, 10));
    }
  });
  it('returns nothing for an empty or reversed range or no groups', () => {
    expect(occasionsIn('2027-01-02', '2027-01-01')).toEqual([]);
    expect(occasionsIn('2027-01-01', '2027-12-31', [])).toEqual([]);
    expect(occasionsIn('', '2027-01-01')).toEqual([]);
  });
  it('has no lunar date for years outside its table', () => {
    expect(occasionsIn('2035-01-01', '2035-12-31', ['islamic'])).toEqual([]);
  });
});

describe('brand groups and seasonal content', () => {
  it('uses the brand list (known groups only), else the groups that fit the brand', () => {
    expect(brandGroups({})).toEqual(['global']);
    expect(brandGroups({ industry: 'Payments' })).toEqual(['global', 'fintech']);
    expect(brandGroups({ seasons: ['tn', 'nope'] })).toEqual(['tn']);
    expect(brandGroups({ seasons: [] })).toEqual([]);
  });
  it('builds a planned Idea with the occasion id and brief', () => {
    const o = occasionsIn('2026-12-25', '2026-12-25', ['global'])[0];
    const base = { id: 'c1', title: '', status: 'Writing', brief: { audience: 'Founders', pf: ['ig'] }, copy: {} };
    const c = seasonalContent(base, o);
    expect(c).toMatchObject({ id: 'c1', title: 'Christmas', status: 'Idea', date: '2026-12-25', occasion: 'christmas@2026-12-25' });
    expect(c.brief).toMatchObject({ audience: 'Founders', pf: ['ig'], objective: 'Engagement', idea: 'Christmas: seasonal post' });
    const b = seasonalContent(base, o, { name: 'Boğa', industry: 'Fintech' });
    expect(b.brief.idea).toBe('Christmas: a seasonal post from Boğa (Fintech) that links the occasion to what we do, not a generic greeting');
    expect(hasOccasion([c], o)).toBe(true);
    expect(hasOccasion([{ occasion: 'x' }], o)).toBe(false);
    expect(hasOccasion([{ ...c, date: null }], o)).toBe(false); // taken off the calendar: can be generated again
    expect(hasOccasion([{ ...c, date: '2026-12-24' }], o)).toBe(true); // moved to another day: still planned
  });

  it('suggests groups from the brand industry, text and language', () => {
    expect(suggestGroups({ industry: 'Digital marketing · Fintech' })).toEqual(['global', 'fintech']);
    expect(suggestGroups({ industry: 'Trading education · Forex', lang: 'Arabic' })).toEqual(['global', 'fintech', 'islamic']);
    expect(suggestGroups({ about: 'A UX design studio in Tunis', lang: 'French' })).toEqual(['global', 'islamic', 'tn', 'fr', 'design']);
    expect(isFintech({ audience: 'Neobank customers' })).toBe(true);
    expect(isFintech({ industry: 'Bakery' })).toBe(false);
  });
  it('gives fintech brands money-minded angles and their own days', () => {
    const plain = occasionsIn('2026-12-25', '2026-12-25', ['global'])[0], fin = occasionsIn('2026-12-25', '2026-12-25', ['global'], { fintech: true })[0];
    expect(plain.angle).toMatch(/warm wishes/); expect(fin.angle).toMatch(/secure payments/);
    expect(occasionsIn('2026-11-01', '2026-12-31', ['fintech']).map((o) => o.id)).toEqual(['fraud-week@2026-11-15', 'entrepreneurship-week@2026-11-16', 'banks-day@2026-12-04']);
  });
});
