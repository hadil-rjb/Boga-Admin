import { describe, it, expect } from 'vitest';
import { groupByWeek, whyChips, reconcile, planRange, pillarIndex, withPillarIds, runLine, weekTitle, dayLabel, runDraftBatch, approveNonce, decideApproval, undoApprovals } from './strategy-view.js';

const P = (id, date, status = 'pending', extra = {}) => ({ id, date, status, title: id, format: 'single', pillar: '', sources: [], run: { id: 'r1', kind: 'manual', at: '2026-12-03T08:00:00Z' }, ...extra });

describe('groupByWeek', () => {
  it('puts a Tue 15 Dec proposal in the week of Mon 14 Dec', () => {
    const g = groupByWeek([P('a', '2026-12-15')]);
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ week: '2026-12-14', from: '2026-12-14', to: '2026-12-20' });
    expect(g[0].items.map((p) => p.id)).toEqual(['a']);
  });
  it('keeps pending and approved, sorted by date, and leaves rejected out', () => {
    const g = groupByWeek([P('c', '2026-12-18', 'approved'), P('b', '2026-12-16'), P('x', '2026-12-17', 'rejected'), P('d', '2026-12-22')]);
    expect(g.map((w) => w.week)).toEqual(['2026-12-14', '2026-12-21']);
    expect(g[0].items.map((p) => p.id)).toEqual(['b', 'c']);
  });
  it('excludes expired proposals and counts them', () => {
    const g = groupByWeek([P('e', '2026-12-01', 'expired'), P('f', '2026-12-02', 'expired'), P('a', '2026-12-15')]);
    expect(g.flatMap((w) => w.items).map((p) => p.id)).toEqual(['a']);
    expect(g.expired).toBe(2);
  });
  it('counts a pending proposal whose day has passed as expired when today is given', () => {
    const g = groupByWeek([P('old', '2026-12-01'), P('a', '2026-12-15')], { today: '2026-12-03' });
    expect(g.expired).toBe(1);
    expect(g.flatMap((w) => w.items).map((p) => p.id)).toEqual(['a']);
  });
  it('ignores entries without a valid date', () => {
    expect(groupByWeek([P('a', 'soon'), null]).length).toBe(0);
  });
});

describe('whyChips', () => {
  it('keeps a news chip url and drops an empty label', () => {
    const chips = whyChips({ sources: [{ kind: 'news', label: 'Fed holds rates', url: 'https://www.cnbc.com/x' }, { kind: 'news', label: '  ' }] });
    expect(chips).toEqual([{ kind: 'news', label: 'CNBC', url: 'https://www.cnbc.com/x', title: 'Fed holds rates' }]);
  });
  it('labels a news chip with its outlet, else the url host without www, and keeps the headline as its title', () => {
    expect(whyChips({ sources: [{ kind: 'news', label: 'Gold rallies', url: 'https://news.google.com/rss/a', outlet: 'Reuters' }] })).toEqual([{ kind: 'news', label: 'Reuters', url: 'https://news.google.com/rss/a', title: 'Gold rallies' }]);
    expect(whyChips({ sources: [{ kind: 'news', label: 'EUR/USD dips', url: 'https://www.fxstreet.com/news/x' }] })[0].label).toBe('FXStreet');
    expect(whyChips({ sources: [{ kind: 'news', label: 'H', url: 'https://www.ft.com/content/1' }] })[0].label).toBe('ft.com');
    expect(whyChips({ sources: [{ kind: 'news', label: 'No link headline' }] })).toEqual([{ kind: 'news', label: 'No link headline' }]);
  });
  it('shows one chip per outlet', () => {
    const chips = whyChips({ sources: [{ kind: 'news', label: 'A', url: 'https://www.cnbc.com/a' }, { kind: 'news', label: 'B', url: 'https://www.cnbc.com/b' }] });
    expect(chips.map((c) => c.label)).toEqual(['CNBC']);
  });
  it('drops a url that is not http(s) and adds an event date to its label', () => {
    const chips = whyChips({ sources: [{ kind: 'news', label: 'A', url: 'javascript:alert(1)' }, { kind: 'event', label: 'FOMC decision', date: '2026-12-16' }] }); // no link: the headline stays
    expect(chips).toEqual([{ kind: 'news', label: 'A' }, { kind: 'event', label: 'FOMC decision · 16 Dec' }]);
  });
  it('removes duplicates and unknown kinds become news', () => {
    const chips = whyChips({ sources: [{ kind: 'pillar', label: 'Education' }, { kind: 'pillar', label: 'Education' }, { kind: 'weird', label: 'B' }] });
    expect(chips).toEqual([{ kind: 'pillar', label: 'Education' }, { kind: 'news', label: 'B' }]);
  });
  it('is empty without sources', () => { expect(whyChips({})).toEqual([]); expect(whyChips(null)).toEqual([]); });
});

describe('reconcile', () => {
  it('links an approved proposal to the content made from it when the server sent no content id', () => {
    const [p] = reconcile([P('a', '2026-12-15', 'approved')], [{ id: 'p_a', strategy: { proposalId: 'a' } }]);
    expect(p).toMatchObject({ status: 'approved', contentId: 'p_a' });
  });
  it('keeps a pending proposal pending even when a local p_<id> content exists (the server never approved it)', () => {
    const [p] = reconcile([P('a', '2026-12-15')], [{ id: 'p_a', strategy: { proposalId: 'a' } }]);
    expect(p).toMatchObject({ status: 'pending' });
    expect(p.contentId).toBeUndefined();
  });
  it('leaves other proposals alone', () => {
    const list = [P('b', '2026-12-15'), P('c', '2026-12-16', 'rejected'), P('d', '2026-12-17', 'approved', { contentId: 'p_d' })];
    expect(reconcile(list, [{ id: 'p_a', strategy: { proposalId: 'a' } }, { id: 'x', strategy: { proposalId: 'd' } }])).toEqual(list);
  });
});

describe('approveNonce', () => {
  it('is 12 base36 characters and new each time', () => {
    const a = approveNonce(), b = approveNonce();
    expect(a).toMatch(/^[a-z0-9]{12}$/);
    expect(a).not.toBe(b);
  });
});

describe('decideApproval (server first)', () => {
  const ok = { id: 'a', status: 'approved', contentId: 'p_a' };
  const err = (status, message = 'x') => Object.assign(new Error(message), { status });
  const deps = (sendImpl, o = {}) => {
    const calls = { send: 0, save: [], reopen: 0 };
    return {
      calls,
      d: {
        send: async () => { calls.send++; return sendImpl(calls.send); },
        save: (p) => { calls.save.push(p); if (o.saveThrows) throw new Error('storage full'); },
        reopen: async () => { calls.reopen++; if (o.reopenThrows) throw err(500); return { id: 'a', status: 'pending' }; },
      },
    };
  };

  it('200: saves the content with what the server sent back, once', async () => {
    const { d, calls } = deps(() => ok);
    const r = await decideApproval(d);
    expect(r).toEqual({ state: 'ok', proposal: ok });
    expect(calls.save).toEqual([ok]);
    expect(calls.reopen).toBe(0);
  });

  it('409: no save, no reopen', async () => {
    const { d, calls } = deps(() => { throw err(409, 'Already decided'); });
    expect(await decideApproval(d)).toEqual({ state: 'conflict' });
    expect(calls.save).toEqual([]);
    expect(calls.send).toBe(1);
    expect(calls.reopen).toBe(0);
  });

  it('a save failure after the 200 reopens the idea and reports a failure', async () => {
    const { d, calls } = deps(() => ok, { saveThrows: true });
    const r = await decideApproval(d);
    expect(calls.reopen).toBe(1);
    expect(r).toMatchObject({ state: 'fail', reopened: true, proposal: { id: 'a', status: 'pending' } });
    expect(r.msg).toMatch(/calendar/);
  });

  it('a save failure whose reopen also fails says the idea stays approved', async () => {
    const { d } = deps(() => ok, { saveThrows: true, reopenThrows: true });
    const r = await decideApproval(d);
    expect(r).toMatchObject({ state: 'fail', reopened: false });
  });

  it('a network failure or a 5xx is retried once (the same send), then saves', async () => {
    for (const first of [err(0), err(502)]) {
      const { d, calls } = deps((n) => { if (n === 1) throw first; return ok; });
      expect((await decideApproval(d)).state).toBe('ok');
      expect(calls.send).toBe(2);
      expect(calls.save).toHaveLength(1);
    }
  });

  it('two network failures: an error and nothing saved', async () => {
    const { d, calls } = deps(() => { throw err(0, 'The server didn’t answer'); });
    const r = await decideApproval(d);
    expect(r).toMatchObject({ state: 'fail' });
    expect(calls.send).toBe(2);
    expect(calls.save).toEqual([]);
    expect(calls.reopen).toBe(0);
  });

  it('a network failure then a 409 is a conflict, nothing saved', async () => {
    const { d, calls } = deps((n) => { throw n === 1 ? err(0) : err(409); });
    expect(await decideApproval(d)).toEqual({ state: 'conflict' });
    expect(calls.save).toEqual([]);
  });

  it('a 4xx other than 409 is not retried', async () => {
    const { d, calls } = deps(() => { throw err(400, 'nonce must be a string'); });
    expect(await decideApproval(d)).toMatchObject({ state: 'fail', msg: 'nonce must be a string' });
    expect(calls.send).toBe(1);
  });
});

describe('undoApprovals', () => {
  it('reopens first and deletes only the contents whose reopen worked', async () => {
    const order = [];
    const r = await undoApprovals([{ id: 'a', contentId: 'p_a' }, { id: 'b', contentId: 'p_b' }, { id: 'c', contentId: 'p_c' }], {
      reopen: async (id) => { order.push('reopen ' + id); if (id === 'b') throw new Error('409'); return { id, status: 'pending' }; },
      remove: (ids) => order.push('remove ' + ids.join(',')),
    });
    expect(r).toEqual({ undone: ['a', 'c'], failed: ['b'] });
    expect(order).toEqual(['reopen a', 'reopen b', 'reopen c', 'remove p_a,p_c']);
  });
  it('deletes nothing when every reopen fails', async () => {
    let removed = null;
    const r = await undoApprovals([{ id: 'a', contentId: 'p_a' }], { reopen: async () => { throw new Error('x'); }, remove: (ids) => { removed = ids; } });
    expect(r).toEqual({ undone: [], failed: ['a'] });
    expect(removed).toBe(null);
  });
});

describe('planRange', () => {
  it('next week is the following Monday to Sunday', () => { expect(planRange('next-week', '2026-12-03')).toEqual({ from: '2026-12-07', to: '2026-12-13' }); });
  it('this month runs from today to the end of the month', () => { expect(planRange('this-month', '2026-12-03')).toEqual({ from: '2026-12-03', to: '2026-12-31' }); });
  it('next month is the whole month after', () => { expect(planRange('next-month', '2026-12-03')).toEqual({ from: '2027-01-01', to: '2027-01-31' }); });
  it('is null for an unknown range', () => { expect(planRange('someday', '2026-12-03')).toBe(null); });
});

describe('pillars', () => {
  const st = { pillars: [{ id: 'pl1', name: 'Education' }, { id: 'pl2', name: 'Market moves' }] };
  it('finds a pillar by id or by name, any case', () => {
    expect(pillarIndex(st, 'pl2')).toBe(1);
    expect(pillarIndex(st, 'market moves')).toBe(1);
    expect(pillarIndex(st, 'Other')).toBe(-1);
    expect(pillarIndex(st, '')).toBe(-1);
  });
  it('withPillarIds turns pillar names into ids', () => {
    expect(withPillarIds([{ pillar: 'Education' }, { pillar: 'pl2' }, { pillar: 'Other' }, {}], st).map((c) => c.pillar)).toEqual(['pl1', 'pl2', 'Other', undefined]);
  });
});

describe('labels', () => {
  it('dayLabel', () => { expect(dayLabel('2026-12-15')).toBe('Tue 15'); expect(dayLabel('2026-12-15', true)).toBe('Tue 15 Dec'); });
  it('weekTitle is relative to today', () => {
    expect(weekTitle('2026-11-30', '2026-12-03')).toBe('This week');
    expect(weekTitle('2026-12-07', '2026-12-03')).toBe('Next week');
    expect(weekTitle('2026-12-14', '2026-12-03')).toBe('Week of 14 Dec');
  });
  it('runLine', () => {
    expect(runLine({ kind: 'weekly', at: '2026-12-07T06:00:00Z', proposed: 6 }, true)).toBe('Weekly run: Mon 7 Dec, 6 proposed');
    expect(runLine({ kind: 'weekly', at: '2026-12-07T06:00:00Z', proposed: 0, error: 'No AI key' }, true)).toBe('Weekly run: Mon 7 Dec failed: No AI key');
    expect(runLine(null, false)).toBe('Weekly planning is off');
    expect(runLine({ kind: 'manual', at: '2026-12-03T09:00:00Z', proposed: 3 }, false)).toBe('Weekly planning is off · Last plan: Thu 3 Dec, 3 proposed');
    expect(runLine(null, true)).toBe('Weekly planning is on: the first run is next Monday');
  });
});

describe('runDraftBatch', () => {
  const ok = { ok: true };
  it('drafts one after another (no overlap) and reports progress as (i, n)', async () => {
    const log = []; let live = 0, max = 0;
    const draft = async (id) => { live++; max = Math.max(max, live); log.push('start ' + id); await Promise.resolve(); log.push('end ' + id); live--; return ok; };
    const prog = [];
    const r = await runDraftBatch(['a', 'b', 'c'], { draft, onProgress: (i, n) => prog.push([i, n]) });
    expect(max).toBe(1);
    expect(log).toEqual(['start a', 'end a', 'start b', 'end b', 'start c', 'end c']);
    expect(prog).toEqual([[1, 3], [2, 3], [3, 3]]);
    expect(r).toEqual({ done: ['a', 'b', 'c'], failed: [] });
  });
  it('collects failures (result or rejection) and keeps going', async () => {
    const draft = async (id) => { if (id === 'b') throw new Error('boom'); return id === 'c' ? { ok: false, error: 'x' } : ok; };
    expect(await runDraftBatch(['a', 'b', 'c', 'd'], { draft: (id) => draft(id) })).toEqual({ done: ['a', 'd'], failed: ['b', 'c'] });
  });
  it('when stillActive turns false the rest fail without calling draft', async () => {
    const calls = []; let n = 0;
    const r = await runDraftBatch(['a', 'b', 'c'], { draft: async (id) => { calls.push(id); return ok; }, stillActive: () => n++ < 1 });
    expect(calls).toEqual(['a']);
    expect(r).toEqual({ done: ['a'], failed: ['b', 'c'] });
  });
  it('a retry takes the previous failures that are still draftable', async () => {
    const calls = [];
    const r = await runDraftBatch(['b', 'c'], { draft: async (id) => { calls.push(id); return ok; }, isDraftable: (id) => id !== 'b' });
    expect(calls).toEqual(['c']);
    expect(r).toEqual({ done: ['c'], failed: [] });
  });
});
