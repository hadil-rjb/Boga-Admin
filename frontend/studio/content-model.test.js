import { describe, expect, it } from 'vitest';
import { canMove, readyToSend, carouselSlides, ideaId, migrateIdeas, ideasFrom, designGone, newContent,
  starterSlides, editSlides, moveSlide, captionRoom, slideHint, statusMoves, newSlide, withBrandDefaults,
  CONTENT_COLORS, onDay, unplanned, inMonth, matches, planDate, SLIDE_TYPES, SLIDE_LABELS, migrateSlideType, migrateSlides,
  slideWords, CONTENT_TYPES, formulaPlan, applyPlan, sourceOk, VALUE_TYPES, Q_TYPES, coverRotation, captionWithQ, briefSummary } from './content-model.js';

describe('content model', () => {
  it('only Owners approve', () => {
    const c = { status: 'In review', copy: { hook: 'h' }, brief: { message: 'm' } };
    expect(canMove(c, 'Approved', { role: 'editor', approveRequired: true })).toEqual({ ok: false, reason: 'Only Owners can approve content' });
    expect(canMove(c, 'Approved', { role: 'admin', approveRequired: true }).ok).toBe(true);
  });
  it('viewers move nothing', () => { expect(canMove({ status: 'Idea' }, 'Writing', { role: 'viewer', approveRequired: false }).ok).toBe(false); });
  it('approval off: Writing → Ready needs hook and key message', () => {
    expect(canMove({ status: 'Writing', copy: { hook: '' }, brief: { message: 'm' } }, 'Approved', { role: 'editor', approveRequired: false }))
      .toEqual({ ok: false, reason: 'Add a hook first' });
    expect(canMove({ status: 'Writing', copy: { hook: 'h' }, brief: { message: '' } }, 'Approved', { role: 'editor', approveRequired: false }).reason)
      .toBe('Add the key message first');
  });
  it('In review is unavailable when approval is off', () => {
    expect(canMove({ status: 'Writing' }, 'In review', { role: 'editor', approveRequired: false }).reason).toBe('Approval is off for this brand');
  });
  it('In design cannot be dragged to by hand', () => {
    expect(canMove({ status: 'Approved' }, 'In design', { role: 'admin', approveRequired: true }).reason).toBe('Use Design in Studio');
  });
  it('readyToSend respects approval', () => {
    const c = { status: 'Writing', copy: { hook: 'h' }, brief: { message: 'm' } };
    expect(readyToSend(c, true)).toEqual({ ok: false, missing: 'Needs approval from an Owner' });
    expect(readyToSend(c, false).ok).toBe(true);
    expect(readyToSend({ ...c, status: 'Approved' }, true).ok).toBe(true);
  });
  it('migrates ideas once, keyed by text', () => {
    const ideas = [{ t: 'Explain CPI', cat: 'Education', p: 66, tpl: 'quote' }];
    const first = migrateIdeas(ideas, []);
    expect(first).toHaveLength(1); expect(first[0]).toMatchObject({ id: ideaId('Explain CPI'), status: 'Idea', title: 'Explain CPI', cat: 'Education', p: 66, brief: { idea: 'Explain CPI', tpl: 'quote' } });
    expect(migrateIdeas(ideas, first)).toEqual([]);
  });
  it('ideasFrom lists only status Idea', () => {
    expect(ideasFrom([{ id: 'a', status: 'Idea', title: 'X', cat: 'Edu', brief: { tpl: 'quote' } }, { id: 'b', status: 'Writing', title: 'Y' }]))
      .toEqual([{ t: 'X', cat: 'Edu', p: 50, tpl: 'quote', cid: 'a' }]);
  });
  it('linked first and last slides follow hook and CTA until edited', () => {
    const c = { copy: { hook: 'H', cta: 'C' }, slides: [{ type: 'hook', title: '', linked: true }, { type: 'why', title: 'P' }, { type: 'take', title: '', linked: true }] };
    expect(carouselSlides(c).map((s) => s.title)).toEqual(['H', 'P', 'C']);
    expect(c.slides[0].title).toBe('');
    const edited = { ...c, slides: [{ type: 'hook', title: 'mine', linked: false }, ...c.slides.slice(1)] };
    expect(carouselSlides(edited)[0].title).toBe('mine');
  });
  it('designGone when the linked design no longer exists', () => {
    expect(designGone({ status: 'In design', designId: 'd9' }, [{ id: 'd1' }])).toBe(true);
    expect(designGone({ status: 'In design', designId: 'd1' }, [{ id: 'd1' }])).toBe(false);
    expect(designGone({ status: 'Writing' }, [])).toBe(false);
  });
  it('newContent seeds from the brand', () => {
    const c = newContent({ by: 'u1', brand: { audience: 'SMEs', cta: 'Book a call' } });
    expect(c).toMatchObject({ status: 'Writing', by: 'u1', slides: [], comments: [], brief: { audience: 'SMEs', format: 'single' }, copy: { cta: 'Book a call' } });
    expect(c.id).toMatch(/^c[0-9a-z]+$/);
  });
});

describe('content page helpers', () => {
  it('a carousel starts with a linked hook, news, why and a linked take', () => {
    const s = starterSlides();
    expect(s.map((x) => x.type)).toEqual(['hook', 'news', 'why', 'take']);
    expect(s.map((x) => !!x.linked)).toEqual([true, false, false, true]);
    expect(new Set(s.map((x) => x.id)).size).toBe(4);
  });
  it('a linked slide that leaves its end keeps the text it showed and stops following', () => {
    const c = { copy: { hook: 'Hook!', cta: 'Book' }, slides: starterSlides() };
    const out = editSlides(c, (a) => moveSlide(a, 0, 2));
    expect(out[2]).toMatchObject({ type: 'hook', linked: false, title: 'Hook!' });
    expect(out[3].linked).toBe(true); // the CTA is still last
  });
  it('adding a slide before the CTA keeps both links', () => {
    const c = { copy: { hook: 'H', cta: 'C' }, slides: starterSlides() };
    const out = editSlides(c, (a) => { a.splice(a.length - 1, 0, newSlide()); return a; });
    expect(out.length).toBe(5);
    expect([out[0].linked, out[4].linked]).toEqual([true, true]);
  });
  it('moveSlide puts the slide at the target index', () => {
    expect(moveSlide(['a', 'b', 'c', 'd'], 0, 3)).toEqual(['b', 'c', 'd', 'a']);
    expect(moveSlide(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c']);
  });
  it('caption room uses the smallest limit of the chosen networks', () => {
    const L = { ig: 2200, x: 280, li: 3000 };
    expect(captionRoom('hello', ['ig', 'x'], L)).toEqual({ net: 'x', limit: 280, left: 275 });
    expect(captionRoom('x'.repeat(300), ['x'], L).left).toBe(-20);
    expect(captionRoom('hi', [], L)).toBeNull();
  });
  it('slide words: 15-25 is the aim, amber past 25, red past 40', () => {
    const w = (n) => ({ title: 'Big title', body: Array.from({ length: n - 2 }, () => 'word').join(' ') });
    expect(slideWords(w(25))).toEqual({ n: 25, level: '' });
    expect(slideWords(w(26))).toEqual({ n: 26, level: 'warn' });
    expect(slideWords(w(40)).level).toBe('warn');
    expect(slideWords(w(41)).level).toBe('over');
    expect(slideWords({ title: '  ', body: '' })).toEqual({ n: 0, level: '' });
    expect(slideHint(w(20))).toBe('');
    expect(slideHint(w(30))).toMatch(/30 words/);
    expect(slideHint(w(45))).toMatch(/40 max/);
  });
  it('status moves follow canMove', () => {
    const c = { status: 'In review', copy: { hook: 'h' }, brief: { message: 'm' } };
    expect(statusMoves(c, { role: 'admin', approveRequired: false })).toEqual(['Idea', 'Writing', 'Approved']);
    expect(statusMoves({ status: 'Writing', copy: {}, brief: {} }, { role: 'editor', approveRequired: false })).toEqual(['Idea']);
    expect(statusMoves(c, { role: 'viewer', approveRequired: true })).toEqual([]);
  });
  it('In review with approval on: editors get no moves, Owners only Approved', () => {
    const c = { status: 'In review', copy: { hook: 'h' }, brief: { message: 'm' } };
    expect(statusMoves(c, { role: 'editor', approveRequired: true })).toEqual([]);
    expect(statusMoves(c, { role: 'admin', approveRequired: true })).toEqual(['Approved']);
    expect(statusMoves({ ...c, copy: { hook: '' } }, { role: 'admin', approveRequired: true })).toEqual([]);
  });
  it('brand defaults fill only empty audience and CTA', () => {
    const brand = { audience: 'Founders', cta: 'Book a call' };
    const c = { id: 'c1', brief: { audience: '', message: 'm' }, copy: { hook: 'h', cta: '  ' } };
    const out = withBrandDefaults(c, brand);
    expect(out.brief).toEqual({ audience: 'Founders', message: 'm' });
    expect(out.copy).toEqual({ hook: 'h', cta: 'Book a call' });
    expect(c.brief.audience).toBe(''); // pure
    const kept = withBrandDefaults({ brief: { audience: 'Mine' }, copy: { cta: 'Mine too' } }, brand);
    expect([kept.brief.audience, kept.copy.cta]).toEqual(['Mine', 'Mine too']);
    expect(withBrandDefaults({}, {}).copy).toEqual({});
  });
});

describe('content calendar helpers', () => {
  const L = [
    { id: 'a', title: 'Zeta', status: 'Writing', date: '2026-11-21' },
    { id: 'b', title: 'Alpha', status: 'Approved', date: '2026-11-21' },
    { id: 'c', title: 'Beta', status: 'Idea', date: '2026-11-21' },
    { id: 'd', title: 'Gamma', status: 'Idea', date: '2026-12-02' },
    { id: 'e', title: 'Undated', status: 'Writing' },
    { id: 'f', title: 'Blank date', status: 'Idea', date: '' },
  ];
  it('has a colour per status', () => {
    expect(CONTENT_COLORS).toEqual({ Idea: '#94a3b8', Writing: '#3b82f6', 'In review': '#f59e0b', Approved: '#8b5cf6', 'In design': '#16a34a' });
  });
  it('onDay lists a day sorted by status order then title', () => {
    expect(onDay(L, '2026-11-21').map((c) => c.id)).toEqual(['c', 'a', 'b']);
    expect(onDay(L, '2026-11-22')).toEqual([]);
    expect(onDay(null, '2026-11-21')).toEqual([]);
  });
  it('onDay breaks status ties by title', () => {
    expect(onDay([{ id: 'x', title: 'b', status: 'Idea', date: '2026-01-01' }, { id: 'y', title: 'a', status: 'Idea', date: '2026-01-01' }], '2026-01-01').map((c) => c.id)).toEqual(['y', 'x']);
  });
  it('unplanned is the content with no date', () => {
    expect(unplanned(L).map((c) => c.id)).toEqual(['e', 'f']);
  });
  it('an invalid or non-string date counts as unplanned, never on a day or in a month', () => {
    const bad = [{ id: 'n', status: 'Idea', date: 20261121 }, { id: 'o', status: 'Idea', date: { y: 2026 } }, { id: 'p', status: 'Idea', date: '2026-13-01' }, { id: 'q', status: 'Idea', date: '2026-11' }];
    expect(unplanned(bad).map((c) => c.id)).toEqual(['n', 'o', 'p', 'q']);
    expect(inMonth(bad, '2026-11')).toEqual([]);
    expect(inMonth(bad, '2026-13')).toEqual([]);
    expect(onDay([...bad, { id: 'r', status: 'Idea', date: '2026-11-21' }], '2026-11-21').map((c) => c.id)).toEqual(['r']);
  });
  it('inMonth keeps the month', () => {
    expect(inMonth(L, '2026-11').map((c) => c.id)).toEqual(['a', 'b', 'c']);
    expect(inMonth(L, '2026-12').map((c) => c.id)).toEqual(['d']);
  });
  it('matches searches title, idea and hook, and filters statuses', () => {
    const c = { title: 'Pricing post', status: 'Writing', brief: { idea: 'Explain CPI' }, copy: { hook: 'Stop guessing' } };
    expect(matches(c, {})).toBe(true);
    expect(matches(c, { q: 'pricing' })).toBe(true);
    expect(matches(c, { q: 'cpi' })).toBe(true);
    expect(matches(c, { q: ' GUESS ' })).toBe(true);
    expect(matches(c, { q: 'nope' })).toBe(false);
    expect(matches(c, { statuses: new Set(['Writing']) })).toBe(true);
    expect(matches(c, { statuses: ['Idea'] })).toBe(false);
    expect(matches(c, { statuses: new Set() })).toBe(true); // none picked = all
    expect(matches({}, { q: 'x' })).toBe(false);
  });
  it('matches filters pillars (empty or missing = all; content with no pillar is hidden by a pillar filter)', () => {
    const c = { title: 'Rates', status: 'Idea', pillar: 'edu' };
    expect(matches(c, { pillars: new Set(['edu']) })).toBe(true);
    expect(matches(c, { pillars: new Set(['mkt']) })).toBe(false);
    expect(matches(c, { pillars: new Set(['mkt', 'edu']), statuses: new Set(['Idea']), q: 'rat' })).toBe(true);
    expect(matches(c, { pillars: new Set() })).toBe(true);
    expect(matches(c, { pillars: null })).toBe(true);
    expect(matches({ title: 'No pillar' }, { pillars: new Set(['edu']) })).toBe(false);
  });
  it('planDate sets or clears the date on a copy', () => {
    const c = { id: 'a', status: 'Writing', date: '2026-11-21' };
    const moved = planDate(c, '2026-12-01');
    expect(moved).toEqual({ id: 'a', status: 'Writing', date: '2026-12-01' });
    expect(c.date).toBe('2026-11-21');
    const cleared = planDate(c, null);
    expect('date' in cleared).toBe(false);
    expect(planDate(c, '')).not.toHaveProperty('date');
  });
  it('planDate refuses a bad date', () => {
    expect(() => planDate({}, '2026-13-01')).toThrow();
    expect(() => planDate({}, '2026-02-30')).toThrow();
    expect(() => planDate({}, '21/11/2026')).toThrow();
    expect(() => planDate({}, 20261121)).toThrow();
  });
});

describe('formula slides', () => {
  it('has the formula slide types with labels', () => {
    expect(SLIDE_TYPES).toEqual(['hook', 'news', 'why', 'story', 'timeline', 'didyouknow', 'comparison', 'next', 'take']);
    expect(SLIDE_TYPES.map((t) => SLIDE_LABELS[t])).toEqual(['Hook', 'News', 'Why it matters', 'Story', 'Timeline', 'Did you know', 'Comparison', "What's next", 'Your take']);
    expect(VALUE_TYPES).toEqual(['why', 'story', 'timeline', 'didyouknow', 'comparison']);
  });
  it('maps old slide types on load', () => {
    expect(['point', 'stat', 'quote', 'cta', 'hook', 'timeline', 'weird', undefined].map(migrateSlideType))
      .toEqual(['why', 'didyouknow', 'story', 'take', 'hook', 'timeline', 'why', 'why']);
    const old = [{ id: 'a', type: 'point', title: 'x' }, { id: 'b', type: 'take' }];
    const out = migrateSlides(old);
    expect(out.map((s) => s.type)).toEqual(['why', 'take']);
    expect(out[1]).toBe(old[1]); expect(old[0].type).toBe('point');
    expect(migrateSlides(out)).toBe(out); // nothing to change: same list
    expect(carouselSlides({ copy: {}, slides: [{ type: 'cta', title: 'T' }] })[0].type).toBe('take');
  });
  it('content types and plans follow the playbook', () => {
    expect(CONTENT_TYPES.map(([k]) => k)).toEqual(['news', 'education', 'recap', 'greeting', 'calendar']);
    const big = formulaPlan('news');
    expect(big.format).toBe('carousel');
    expect(big.slides).toEqual(['hook', 'news', 'why', 'story', 'story', 'timeline', 'next', 'take']);
    expect(big.reason).toMatch(/8 slides/);
    expect(formulaPlan('news', { size: 'small' }).slides).toEqual(['hook', 'news', 'why', 'next', 'take']);
    const edu = formulaPlan('education').slides; expect(edu.length).toBeGreaterThanOrEqual(6); expect(edu.length).toBeLessThanOrEqual(8);
    const rec = formulaPlan('recap').slides; expect(rec.length).toBeGreaterThanOrEqual(6); expect(rec.length).toBeLessThanOrEqual(10);
    for (const t of ['news', 'education', 'recap']) { const s = formulaPlan(t).slides; expect([s[0], s[1], s[s.length - 1]]).toEqual(['hook', 'news', 'take']); }
    expect(formulaPlan('greeting')).toMatchObject({ format: 'single', slides: [] });
    expect(formulaPlan('calendar')).toMatchObject({ format: 'single', slides: [] });
    expect(formulaPlan('calendar', { why: true })).toMatchObject({ format: 'carousel', slides: ['hook', 'why'] });
    expect(formulaPlan('nope')).toBeNull();
  });
  it('use this plan adds the missing empty slides in order and keeps every typed slide', () => {
    const h = { id: 'h', type: 'hook', title: '', linked: true }, w = { id: 'w', type: 'why', title: 'Mine', body: 'typed' }, t = { id: 't', type: 'take', title: '', linked: true };
    const { slides, added } = applyPlan([h, w, t], formulaPlan('news', { size: 'small' }));
    expect(slides.map((s) => s.type)).toEqual(['hook', 'news', 'why', 'next', 'take']);
    expect(added).toBe(2);
    expect(slides[0]).toBe(h); expect(slides[2]).toBe(w); expect(slides[4]).toBe(t);
    expect(slides[1]).toMatchObject({ title: '', body: '' });
  });
  it('a plan on an empty list links the new hook and take; extra slides are kept before the closing take', () => {
    const { slides } = applyPlan([], formulaPlan('news', { size: 'small' }));
    expect(slides.map((s) => !!s.linked)).toEqual([true, false, false, false, true]);
    const extra = { id: 'x', type: 'comparison', title: 'A vs B' };
    const r = applyPlan([extra], formulaPlan('news', { size: 'small' }));
    expect(r.slides.map((s) => s.type)).toEqual(['hook', 'news', 'why', 'next', 'comparison', 'take']);
    expect(r.slides).toContain(extra);
    expect(applyPlan([extra], formulaPlan('greeting')).slides).toEqual([extra]);
  });
  it('a source url must be http(s)', () => {
    expect(sourceOk({ label: 'Reuters', url: 'https://reuters.com/x' })).toBe(true);
    expect(sourceOk({ url: 'http://a.b' })).toBe(true);
    expect(sourceOk({ url: 'javascript:alert(1)' })).toBe(false);
    expect(sourceOk({ url: 'ftp://a.b' })).toBe(false);
    expect(sourceOk({ url: 'reuters.com' })).toBe(false);
    expect(sourceOk(null)).toBe(false);
  });
});

describe('question helper', () => {
  const q = (slides, formula) => ({ copy: { hook: 'H', cta: 'C' }, formula, slides });
  it('the cover question shows on an empty first Hook body and the closing question on an empty last Your take body', () => {
    const c = q([{ type: 'hook', title: '', body: '', linked: true }, { type: 'why', body: '' }, { type: 'take', title: '', body: '', linked: true }], { coverQ: 'Guess the year?', closeQ: 'What drives gold?' });
    expect(carouselSlides(c).map((s) => s.body)).toEqual(['Guess the year?', '', 'What drives gold?']);
  });
  it('never overwrites typed slide text, and a body typed then cleared stays empty', () => {
    const c = q([{ type: 'hook', body: 'mine' }, { type: 'take', body: '', qlink: false }], { coverQ: 'Q1', closeQ: 'Q2' });
    expect(carouselSlides(c).map((s) => s.body)).toEqual(['mine', '']);
  });
  it('only a Hook first and a Your take last follow the questions', () => {
    const c = q([{ type: 'news', body: '' }, { type: 'hook', body: '' }, { type: 'why', body: '' }], { coverQ: 'Q1', closeQ: 'Q2' });
    expect(carouselSlides(c).map((s) => s.body)).toEqual(['', '', '']);
  });
  it('a slide showing a question that leaves its end keeps the text and stops following', () => {
    const c = q([{ id: 'h', type: 'hook', body: '' }, { id: 'w', type: 'why', body: '' }, { id: 't', type: 'take', body: '' }], { coverQ: 'Q1', closeQ: 'Q2' });
    const out = editSlides(c, (a) => moveSlide(a, 0, 1));
    expect(out[1]).toMatchObject({ id: 'h', body: 'Q1', qlink: false });
    expect(out[2]).toBe(c.slides[2]);
  });
  it('hook types: cover has guess, personal, side; closer has side, personal', () => {
    expect(Q_TYPES.cover.map(([k]) => k)).toEqual(['guess', 'personal', 'side']);
    expect(Q_TYPES.close.map(([k]) => k)).toEqual(['side', 'personal']);
  });
  it('coverRotation: a note when the last 3 other covers used the same type as the current choice', () => {
    const mk = (id, t, extra) => ({ id, formula: { coverType: t }, ...extra });
    const cur = mk('x', 'guess');
    const L = [mk('a', 'guess', { date: '2026-11-01' }), mk('b', 'guess', { upd: Date.UTC(2026, 10, 20) }), mk('c', 'guess', { date: '2026-11-10' }), mk('d', 'side', { date: '2026-10-01' }), cur];
    expect(coverRotation(L, cur)).toBe('Your last 3 covers were guesses: try Personal experience or Pick a side');
    expect(coverRotation([...L, mk('e', 'side', { date: '2026-11-30' })], cur)).toBe('');
    expect(coverRotation(L.slice(0, 2).concat(cur), cur)).toBe('');
    expect(coverRotation(L, mk('x', 'side'))).toBe('');
    expect(coverRotation(L, { id: 'x' })).toBe('');
    expect(coverRotation([mk('a', 'side'), mk('b', 'side'), mk('c', 'side')], mk('x', 'side'))).toBe('Your last 3 covers were Pick a side: try Guess A/B/C or Personal experience');
  });
  it('captionWithQ puts the cover question first, keeps the rest, never twice', () => {
    expect(captionWithQ('Body text\n#tag', 'Guess?')).toBe('Guess?\nBody text\n#tag');
    expect(captionWithQ('', 'Guess?')).toBe('Guess?');
    expect(captionWithQ('Guess?\nBody', ' Guess? ')).toBe('Guess?\nBody');
    expect(captionWithQ('Body', '')).toBe('Body');
  });
});

describe('briefSummary', () => {
  const PF = { instagram: { n: 'Instagram' }, linkedin: { n: 'LinkedIn' } };
  it('lists objective, format, networks, audience and type in order', () => {
    const c = { brief: { objective: 'Leads', format: 'carousel', pf: ['linkedin', 'tiktok', 'instagram'], audience: '  Retail\n investors ' }, formula: { type: 'news' } };
    expect(briefSummary(c, PF)).toEqual([
      { k: 'objective', label: 'Leads' },
      { k: 'format', label: 'Carousel' },
      { k: 'networks', nets: ['linkedin', 'instagram'], label: 'LinkedIn, Instagram' },
      { k: 'audience', label: 'Retail investors', full: 'Retail investors' },
      { k: 'type', label: 'News' },
    ]);
  });
  it('leaves missing items out; format is always there', () => {
    expect(briefSummary({}, PF)).toEqual([{ k: 'format', label: 'Static' }]);
    expect(briefSummary(null)).toEqual([{ k: 'format', label: 'Static' }]);
    expect(briefSummary({ brief: { format: 'reel' } })).toEqual([{ k: 'format', label: 'Reel' }]);
    expect(briefSummary({ brief: { format: 'banana' } })).toEqual([{ k: 'format', label: 'Static' }]);
    expect(briefSummary({ brief: { pf: ['nope'] }, formula: { type: 'other' } }, PF).map((x) => x.k)).toEqual(['format']);
  });
  it('clips a long audience', () => {
    const a = 'Young professionals who just opened their first brokerage account';
    const x = briefSummary({ brief: { audience: a } }, PF, 20).find((i) => i.k === 'audience');
    expect(x.label.length).toBe(20); expect(x.label.endsWith('…')).toBe(true); expect(x.full).toBe(a);
  });
});
