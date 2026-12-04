import { describe, it, expect } from 'vitest';
import {
  PILLAR_COLORS, REJECT_REASONS, normalizeStrategy, isSetUp, weekStart, followingWeek, isoWeekKey,
  openSlots, pillarDeficits, weekProgress, proposalToContent, cleanPillarSuggestions, addPillars, COUNTRY_CODES, calendarSlots,
} from './strategy-model.js';

const strat = { rhythm: { perWeek: 3, days: [1, 3, 5] } };

describe('constants', () => {
  it('has six colours and four reject reasons', () => {
    expect(PILLAR_COLORS).toHaveLength(6);
    expect(REJECT_REASONS).toEqual(['Off-brand', 'Not timely', 'Already covered', 'Too generic']);
  });
});

describe('normalizeStrategy', () => {
  it('fills the defaults', () => {
    expect(normalizeStrategy(undefined)).toEqual({
      pillars: [], rhythm: { perWeek: 3, days: [1, 3, 5], formats: { single: 50, carousel: 50 } }, auto: false, countries: ['US', 'EU'], riskWarning: '', swipeCue: false,
    });
  });
  it('keeps the post rules (risk warning wording, swipe cue)', () => {
    expect(normalizeStrategy({ riskWarning: '  CFDs are complex instruments.  ', swipeCue: true })).toMatchObject({ riskWarning: 'CFDs are complex instruments.', swipeCue: true });
    expect(normalizeStrategy({ riskWarning: 42, swipeCue: 'yes' })).toMatchObject({ riskWarning: '', swipeCue: false });
    expect(normalizeStrategy({ riskWarning: 'x'.repeat(300) }).riskWarning).toHaveLength(200);
    const once = normalizeStrategy({ riskWarning: 'Risk warning: high risk', swipeCue: true });
    expect(normalizeStrategy(once)).toEqual(once);
  });
  it('adds FR for a French brand', () => {
    expect(normalizeStrategy(undefined, { lang: 'French' }).countries).toEqual(['US', 'EU', 'FR']);
    expect(normalizeStrategy(undefined, { lang: 'Français' }).countries).toEqual(['US', 'EU', 'FR']);
    expect(normalizeStrategy(undefined, { lang: 'English' }).countries).toEqual(['US', 'EU']);
  });
  it('drops unknown countries', () => {
    expect(normalizeStrategy({ countries: ['TN', 'US'] }).countries).toEqual(['US']);
  });
  it('normalises pillar shares to 100', () => {
    const p = [{ name: 'a', share: 10 }, { name: 'b', share: 10 }, { name: 'c', share: 0 }];
    const sum = (s) => s.pillars.reduce((a, x) => a + x.share, 0);
    expect(sum(normalizeStrategy({ pillars: p }))).toBe(100);
    expect(sum(normalizeStrategy({ pillars: [{ share: 0 }, { share: 0 }, { share: 0 }] }))).toBe(100);
    expect(normalizeStrategy({ pillars: [{ share: 0 }, { share: 0 }] }).pillars.map((x) => x.share)).toEqual([50, 50]);
  });
  it('clips to 6 pillars', () => {
    const p = Array.from({ length: 8 }, (_, i) => ({ id: 'p' + i, name: 'n' + i, share: 10 }));
    expect(normalizeStrategy({ pillars: p }).pillars).toHaveLength(6);
  });
});

describe('fix round 1', () => {
  it('clamps perWeek to 1..14', () => {
    const pw = (v) => normalizeStrategy({ rhythm: { perWeek: v } }).rhythm.perWeek;
    expect([pw(14), pw(20), pw(0)]).toEqual([14, 14, 1]);
  });
  it('fills more than one slot a day when perWeek exceeds 7', () => {
    const r = openSlots({ from: '2026-12-14', to: '2026-12-20', today: '2026-12-01', strategy: { rhythm: { perWeek: 9, days: [1, 3, 5] } }, contents: [], proposals: [] });
    expect(r).toHaveLength(9);
    expect(r.filter((d) => d === '2026-12-14')).toHaveLength(2);
    expect(r.filter((d) => d === '2026-12-16')).toHaveLength(2);
    expect(r.filter((d) => d === '2026-12-18')).toHaveLength(1);
  });
  it('counts only pending proposals', () => {
    const base = { from: '2026-12-14', to: '2026-12-20', strategy: strat, contents: [] };
    const n = (status) => openSlots({ ...base, proposals: [{ date: '2026-12-15', status }] }).length;
    expect([n('approved'), n('rejected'), n('pending'), n(undefined)]).toEqual([3, 3, 2, 2]);
  });
  it('returns [] for a missing or invalid window', () => {
    expect(openSlots({ strategy: strat, contents: [], proposals: [] })).toEqual([]);
    expect(openSlots({ from: 'x', to: '2026-12-20', strategy: strat })).toEqual([]);
    expect(openSlots({ from: '2026-12-20', to: '2026-12-14', strategy: strat })).toEqual([]);
  });
  it('proposalToContent has the newContent shape', () => {
    const c = proposalToContent({ id: 'x', title: 'T', date: '2026-12-14', format: 'single' }, { by: 'u' });
    expect(Object.keys(c).sort()).toEqual(['at', 'brief', 'by', 'comments', 'copy', 'date', 'id', 'pillar', 'review', 'slides', 'status', 'strategy', 'title', 'upd'].sort());
    expect(c.slides).toEqual([]); expect(c.review).toEqual({}); expect(c.comments).toEqual([]);
  });
});

describe('isSetUp', () => {
  it('needs three pillars', () => {
    expect(isSetUp({ pillars: [{}, {}] })).toBe(false);
    expect(isSetUp({ pillars: [{}, {}, {}] })).toBe(true);
    expect(isSetUp(undefined)).toBe(false);
  });
});

describe('weeks', () => {
  it('finds the Monday', () => {
    expect(weekStart('2026-12-13')).toBe('2026-12-07');
    expect(weekStart('2026-12-07')).toBe('2026-12-07');
  });
  it('finds the following week', () => {
    expect(followingWeek('2026-12-07')).toEqual({ from: '2026-12-14', to: '2026-12-20' });
  });
  it('builds ISO week keys', () => {
    expect(isoWeekKey('2026-12-07')).toBe('2026-W50');
    expect(isoWeekKey('2027-01-01')).toBe('2026-W53');
    expect(isoWeekKey('2026-12-31')).toBe('2026-W53');
  });
});

describe('openSlots', () => {
  const base = { from: '2026-12-14', to: '2026-12-20', strategy: strat, contents: [{ date: '2026-12-16' }], proposals: [{ date: '2026-12-19' }] };
  it('fills the first empty rhythm day', () => {
    expect(openSlots(base)).toEqual(['2026-12-14']);
  });
  it('counts seasonal content', () => {
    expect(openSlots({ ...base, contents: [{ date: '2026-12-16', occasion: 'x' }], proposals: [] })).toEqual(['2026-12-14', '2026-12-18']);
  });
  it('skips days before today', () => {
    expect(openSlots({ ...base, today: '2026-12-17' })).toEqual(['2026-12-18']);
  });
  it('uses other free days once the rhythm days are taken', () => {
    const r = openSlots({ ...base, contents: [{ date: '2026-12-14' }, { date: '2026-12-16' }], proposals: [] });
    expect(r).toEqual(['2026-12-18']);
    const r2 = openSlots({ ...base, strategy: { rhythm: { perWeek: 3, days: [1] } }, contents: [{ date: '2026-12-14' }], proposals: [] });
    expect(r2).toEqual(['2026-12-15', '2026-12-16']);
  });
  it('ignores items with invalid dates and clips to the window', () => {
    const r = openSlots({ ...base, from: '2026-12-16', contents: [{ date: 'nope' }, {}], proposals: [] });
    expect(r).toEqual(['2026-12-16', '2026-12-17', '2026-12-18']);
  });
  it('covers several weeks', () => {
    const r = openSlots({ ...base, to: '2026-12-27', contents: [], proposals: [] });
    expect(r).toEqual(['2026-12-14', '2026-12-16', '2026-12-18', '2026-12-21', '2026-12-23', '2026-12-25']);
  });
});

describe('pillarDeficits', () => {
  it('puts the pillar with share 40 and no content first', () => {
    const strategy = { pillars: [{ id: 'a', name: 'A', share: 60 }, { id: 'b', name: 'B', share: 40 }] };
    const r = pillarDeficits(strategy, [{ pillar: 'a', date: '2026-12-01' }, { pillar: 'a', date: '2026-12-02' }], '2026-12-03');
    expect(r).toEqual([
      { id: 'b', name: 'B', target: 40, actual: 0, gap: 40 },
      { id: 'a', name: 'A', target: 60, actual: 100, gap: -40 },
    ]);
  });
  it('ignores old content', () => {
    const r = pillarDeficits({ pillars: [{ id: 'a', share: 50 }, { id: 'b', share: 50 }] }, [{ pillar: 'a', date: '2026-01-01' }], '2026-12-03');
    expect(r.every((x) => x.actual === 0)).toBe(true);
  });
});

describe('weekProgress', () => {
  it('counts dated content in the week', () => {
    expect(weekProgress({ from: '2026-12-14', to: '2026-12-20', strategy: strat, contents: [{ date: '2026-12-14' }, { date: '2026-12-21' }] })).toEqual({ planned: 1, target: 3 });
  });
});

describe('proposalToContent', () => {
  it('makes an Idea', () => {
    const c = proposalToContent(
      { id: 'x1', title: 'T', date: '2026-12-14', objective: 'O', format: 'carousel', pillar: 'a', why: 'W', angle: 'AN', sources: ['s'] },
      { by: 'u1', brand: { audience: 'AU', cta: 'Go' } },
    );
    expect(c).toMatchObject({
      id: 'p_x1', status: 'Idea', title: 'T', date: '2026-12-14', pillar: 'a', by: 'u1',
      brief: { idea: 'T', objective: 'O', format: 'carousel', audience: 'AU', message: '', pf: [] },
      copy: { hook: '', body: '', cta: 'Go', caption: '' },
      strategy: { proposalId: 'x1', angle: 'AN', why: 'W', sources: ['s'] },
    });
  });
});

describe('pillar suggestions', () => {
  it('cleans an untrusted response: names required, no duplicates, clipped, at most 6', () => {
    const r = { pillars: [{ name: ' Education ', desc: 'd', share: '30' }, { name: 'education' }, { name: '' }, null, { name: 'B', share: -4 }, ...Array.from({ length: 9 }, (_, i) => ({ name: 'P' + i }))] };
    const out = cleanPillarSuggestions(r);
    expect(out).toHaveLength(6);
    expect(out[0]).toEqual({ name: 'Education', desc: 'd', share: 30 });
    expect(out[1]).toEqual({ name: 'B', desc: '', share: 0 });
    expect(cleanPillarSuggestions(null)).toEqual([]);
    expect(cleanPillarSuggestions({ pillars: 'x' })).toEqual([]);
  });
  it('adds without overwriting: skips existing names, stops at 6, fresh ids, shares balance after normalize', () => {
    const have = [{ id: 'pl1', name: 'Product', share: 100, desc: '' }];
    const next = addPillars(have, [{ name: 'product' }, { name: 'Trust', desc: 'x', share: 50 }, { name: 'Culture' }]);
    expect(next.map((p) => p.name)).toEqual(['Product', 'Trust', 'Culture']);
    expect(new Set(next.map((p) => p.id)).size).toBe(3);
    expect(have).toHaveLength(1);
    const st = normalizeStrategy({ pillars: next });
    expect(st.pillars.reduce((a, p) => a + p.share, 0)).toBe(100);
    const full = addPillars(Array.from({ length: 5 }, (_, i) => ({ id: 'pl' + (i + 1), name: 'N' + i, share: 20 })), [{ name: 'a' }, { name: 'b' }]);
    expect(full).toHaveLength(6);
  });
  it('keeps several blank-name adds (Add pillar before naming)', () => {
    let l = addPillars([], [{ name: '' }]);
    l = addPillars(l, [{ name: '' }]); l = addPillars(l, [{}]);
    expect(l).toHaveLength(3);
    expect(new Set(l.map((p) => p.id)).size).toBe(3);
    expect(normalizeStrategy({ pillars: l }).pillars.reduce((a, p) => a + p.share, 0)).toBe(100);
  });
  it('exports the supported markets without Tunisia', () => {
    expect(COUNTRY_CODES).toContain('FR');
    expect(COUNTRY_CODES).not.toContain('TN');
  });
});

describe('calendarSlots', () => {
  const base = { from: '2026-12-14', to: '2026-12-27', today: '2026-12-15', strategy: strat, contents: [{ date: '2026-12-16' }] };
  it('is openSlots minus the days holding a pending proposal, one chip per day', () => {
    const proposals = [{ date: '2026-12-18', status: 'pending' }, { date: '2026-12-21', status: 'rejected' }, { date: '2026-12-23', status: 'approved' }];
    const pendingDays = new Set(proposals.filter((p) => p.status === 'pending').map((p) => p.date));
    const expected = [...new Set(openSlots({ ...base, proposals }))].filter((d) => !pendingDays.has(d)).map((date) => ({ date, kind: 'open' }));
    const r = calendarSlots({ ...base, proposals });
    expect(r).toEqual(expected);
    expect(r.map((x) => x.date)).toEqual(['2026-12-15', '2026-12-21', '2026-12-23', '2026-12-25']); // 18 holds a pending idea, the 14th has passed, so the 15th fills in
  });
  it('lists a day once even when the week needs more posts than it has free days', () => {
    const r = calendarSlots({ from: '2026-12-14', to: '2026-12-20', today: '2026-12-19', strategy: { rhythm: { perWeek: 5, days: [6] } }, contents: [], proposals: [] });
    expect(r).toEqual([{ date: '2026-12-19', kind: 'open' }, { date: '2026-12-20', kind: 'open' }]);
  });
  it('returns nothing for a bad window', () => {
    expect(calendarSlots({ from: 'x', to: '2026-12-20', strategy: strat })).toEqual([]);
  });
});
