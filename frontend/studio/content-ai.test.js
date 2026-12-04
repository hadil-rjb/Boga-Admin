import { describe, expect, it } from 'vitest';
import { aiRequest, fieldRequest, cleanSuggestions, cleanSlides, cleanIssues, applyText, aiError, canInsert, draftRequest, applyDraft, agentDesignPrompt, GEM_PATTERNS, cleanGems, placeGem, gemsRequest, questionsRequest, Q_FIELDS, fixRequest } from './content-ai.js';

const c = { brief: { idea: 'i', pf: ['ig'], format: 'carousel' }, copy: { hook: 'Hook', body: 'B', cta: 'Buy', caption: 'C' },
  slides: [{ id: 'a', type: 'hook', title: '', body: '', linked: true }, { id: 'b', type: 'take', title: '', body: 'x', linked: true }] };
const brand = { name: 'Acme', voice: 'warm', dos: 'd', donts: 'n', lang: 'French', audience: 'devs', cta: 'Join', hashtags: '#a' };

describe('content ai', () => {
  it('builds the request from content and brand, with linked slides resolved', () => {
    const r = aiRequest('hooks', c, brand);
    expect(r).toMatchObject({ action: 'hooks', brand: 'Acme', voice: 'warm', lang: 'French', audience: 'devs', networks: ['ig'] });
    expect(r.slides).toEqual([{ type: 'hook', title: 'Hook', body: '' }, { type: 'take', title: 'Buy', body: 'x' }]);
    expect(r.field).toBeUndefined();
    expect(aiRequest('check', {}, {}).lang).toBe('English');
  });
  it('field menu: suggest asks for options, the rest improve the typed text', () => {
    expect(fieldRequest('hook', 'suggest', c, brand).action).toBe('hooks');
    expect(fieldRequest('caption', 'suggest', c, brand).action).toBe('caption');
    expect(fieldRequest('body', 'shorter', c, brand)).toMatchObject({ action: 'improve', field: 'body', text: 'B', style: 'shorter' });
    expect(fieldRequest('nope', 'suggest', c, brand)).toBeNull();
  });
  it('cleans untrusted responses', () => {
    expect(cleanSuggestions({ suggestions: [' a ', '', 3, null] })).toEqual(['a', '3']);
    expect(cleanSuggestions(null)).toEqual([]);
    expect(cleanSlides({ slides: [{ type: 'weird', title: 'T', body: '' }, { type: 'stat', title: '', body: '' }, null] })).toEqual([{ type: 'why', title: 'T', body: '', linked: false }]);
    expect(cleanSlides({ slides: [{ type: 'cta', title: 'C' }, { type: 'didyouknow', title: 'D' }] }).map((x) => x.type)).toEqual(['take', 'didyouknow']);
    const i = cleanIssues({ issues: [{ field: 'hook', problem: 'p', fix: 'f' }, { field: 'slides', problem: 'q', fix: 'z' }, { field: 'cta', problem: '' }, { field: 'body', problem: 'r', fix: '' }] });
    expect(i.map((x) => x.fixable)).toEqual([true, false, false]);
  });
  it('use replaces, insert appends on a new line', () => {
    expect(applyText('old', 'new', 'use')).toBe('new');
    expect(applyText('old  \n', 'new', 'insert')).toBe('old\nnew');
    expect(applyText('  ', 'new', 'insert')).toBe('new');
    expect(canInsert('body') && canInsert('caption') && !canInsert('hook')).toBe(true);
  });
  it('prototype keys are never fixable', () => {
    const i = cleanIssues({ issues: [{ field: 'constructor', problem: 'p', fix: 'f' }, { field: 'toString', problem: 'p', fix: 'f' }] });
    expect(i.map((x) => x.fixable)).toEqual([false, false]);
    expect(fieldRequest('constructor', 'suggest', c, brand)).toBeNull();
  });
  it('clips to the server limits and falls back to Brand', () => {
    const long = 'x'.repeat(5000);
    const r = aiRequest('improve', { brief: { idea: long, pf: ['ig', 'bogus'] }, copy: { caption: long }, slides: Array.from({ length: 40 }, () => ({ type: 'point', title: long, body: long })) },
      { name: '', voice: long, dos: long, donts: long, lang: long, audience: long, cta: long, hashtags: long }, { text: long });
    expect(r.brand).toBe('Brand');
    expect([r.voice.length, r.dos.length, r.donts.length, r.lang.length, r.audience.length, r.cta.length, r.hashtags.length]).toEqual([2000, 1000, 1000, 40, 300, 200, 400]);
    expect(r.text.length).toBe(2200); expect(r.copy.caption.length).toBe(2200);
    expect(r.networks).toEqual(['ig']); expect(r.slides.length).toBe(30);
  });
  it('points a missing key to Settings', () => {
    expect(aiError(new Error('No API key configured'))).toMatch(/Settings → AI/);
    expect(aiError(new Error('The AI answer could not be read — try again'))).toMatch(/could not be read/);
  });
});

describe('draft', () => {
  const idea = { status: 'Idea', brief: { format: 'carousel', audience: '', message: '' }, copy: { hook: '', body: '', cta: 'Join', caption: '' }, slides: [],
    strategy: { proposalId: 'x', angle: 'A', why: 'W', sources: [{ kind: 'news', label: 'Src one' }, 'plain', { kind: 'trend' }, ''] } };
  const draft = { brief: { audience: 'Founders', message: 'M' }, copy: { hook: 'H', body: 'B', cta: 'Go', caption: 'Cap' },
    slides: [{ type: 'hook', title: 'S1', body: '' }, { type: 'weird', title: 'S2', body: 'b' }] };
  it('draftRequest carries angle, why and clipped sources, and the format', () => {
    const r = draftRequest(idea, brand);
    expect(r).toMatchObject({ action: 'draft', angle: 'A', why: 'W', sources: ['Src one', 'plain', 'trend'] });
    expect(r.brief.format).toBe('carousel');
    const long = draftRequest({ strategy: { why: 'w'.repeat(500), sources: Array.from({ length: 12 }, () => 's'.repeat(300)) } }, brand);
    expect(long.why).toHaveLength(400); expect(long.sources).toHaveLength(8); expect(long.sources[0]).toHaveLength(200);
    const none = draftRequest({ brief: {}, copy: {} }, brand);
    expect(none.why).toBeUndefined(); expect(none.sources).toBeUndefined(); expect(none.angle).toBeUndefined();
  });
  it('applyDraft fills empty fields, moves Idea to Writing and adds slides', () => {
    const r = applyDraft(idea, draft);
    expect(r.status).toBe('Writing');
    expect(r.brief).toMatchObject({ audience: 'Founders', message: 'M', format: 'carousel' });
    expect(r.copy).toEqual({ hook: 'H', body: 'B', cta: 'Join', caption: 'Cap' }); // the typed CTA stays
    expect(r.slides.map((s) => [s.type, s.title, s.linked])).toEqual([['hook', 'S1', false], ['why', 'S2', false]]);
    expect(r.slides.every((s) => s.id)).toBe(true);
    expect(idea.status).toBe('Idea'); expect(idea.slides).toEqual([]);
  });
  it('applyDraft keeps a typed hook, only adds slides when none exist, leaves Writing alone', () => {
    const typed = { ...idea, status: 'Writing', copy: { ...idea.copy, hook: 'Mine' }, slides: [{ id: 'a', type: 'hook', title: 'x', body: '' }] };
    const r = applyDraft(typed, draft);
    expect(r.copy.hook).toBe('Mine'); expect(r.copy.caption).toBe('Cap');
    expect(r.slides).toEqual(typed.slides); expect(r.status).toBe('Writing');
  });
});

describe('agentDesignPrompt', () => {
  const single = { title: 'New Year', brief: { format: 'single', objective: 'Engagement', audience: 'Fintech founders', message: 'Wish a happy new year' }, copy: { hook: 'Happy New Year from UX Boğa', body: 'Thanks for a great year.', cta: 'Book a call', caption: 'long caption…' }, slides: [] };
  it('asks for a from-scratch single post with the exact text, brand style and a self-check', () => {
    const t = agentDesignPrompt(single, { name: 'UX Boğa' }, { ratio: '4:5' });
    expect(t).toContain('single post');
    expect(t).toContain('4:5');
    expect(t).toContain('“Happy New Year from UX Boğa”');
    expect(t).toContain('“Book a call”');
    expect(t).toMatch(/from scratch/i);
    expect(t).toMatch(/brand/i);
    expect(t).toMatch(/check_design/);
    expect(t).not.toContain('long caption'); // the caption is for the post text, not the design
  });
  it('lists every carousel slide in order and the style note', () => {
    const c = { ...single, brief: { ...single.brief, format: 'carousel' }, slides: [{ type: 'hook', title: 'One', body: '' }, { type: 'point', title: 'Two', body: 'Detail' }, { type: 'cta', title: 'Three', body: '' }] };
    const t = agentDesignPrompt(c, { name: 'B' }, { ratio: '1:1', note: 'dark and calm' });
    expect(t).toContain('3-slide carousel');
    expect(t.indexOf('“One”')).toBeLessThan(t.indexOf('“Two”'));
    expect(t).toContain('“Detail”');
    expect(t).toContain('dark and calm');
  });
});

describe('gems', () => {
  it('has the six gem patterns', () => {
    expect(Object.keys(GEM_PATTERNS)).toEqual(['last', 'number', 'daily', 'why', 'turn', 'who']);
    expect(GEM_PATTERNS.number).toBe('The number made real');
  });
  it('cleans gems: known patterns, text only, at most 5', () => {
    const g = cleanGems({ gems: [{ pattern: 'last', text: ' Last spike was 1980 ' }, { pattern: 'bogus', text: 'x' }, { pattern: 'who', text: '' }, null, ...Array.from({ length: 6 }, (_, i) => ({ pattern: 'why', text: 'w' + i }))] });
    expect(g[0]).toEqual({ pattern: 'last', text: 'Last spike was 1980' });
    expect(g).toHaveLength(5);
    expect(g.some((x) => x.pattern === 'bogus')).toBe(false);
    expect(cleanGems(null)).toEqual([]);
  });
  it('a gem goes into the first empty value slide', () => {
    const L = [{ id: 'h', type: 'hook', title: 'H' }, { id: 'w', type: 'why', title: 'typed', body: '' }, { id: 's', type: 'story', title: '', body: '' }, { id: 't', type: 'take', title: '', linked: true }];
    const r = placeGem(L, 'Gold was fixed at $35');
    expect(r.index).toBe(2);
    expect(r.slides[2]).toMatchObject({ id: 's', type: 'story', body: 'Gold was fixed at $35' });
    expect(r.slides[1]).toBe(L[1]); expect(L[2].body).toBe('');
  });
  it('with no empty value slide, a Did you know slide is added before the closing take', () => {
    const L = [{ id: 'h', type: 'hook', title: 'H' }, { id: 't', type: 'take', title: '', linked: true }];
    const r = placeGem(L, 'All gold fits in a 22 m cube');
    expect(r.index).toBe(1);
    expect(r.slides.map((s) => s.type)).toEqual(['hook', 'didyouknow', 'take']);
    expect(r.slides[1]).toMatchObject({ body: 'All gold fits in a 22 m cube', title: '' });
    expect(placeGem([], 'g').slides.map((s) => s.type)).toEqual(['didyouknow']);
  });
  it('the gems request carries the content type and the sources', () => {
    const r = gemsRequest({ ...c, formula: { type: 'news' }, sources: [{ label: 'Reuters', url: 'https://r.com/a' }, { label: '', url: 'bad' }] }, brand);
    expect(r.action).toBe('gems');
    expect(r.brief.type).toBe('news');
    expect(r.sources).toEqual(['Reuters https://r.com/a']);
    expect(aiRequest('slides', { ...c, formula: { type: 'recap' } }, brand).brief.type).toBe('recap');
  });
});

describe('question helper ai', () => {
  it('asks for questions of a field and an allowed type, with the current question and slides', () => {
    const x = { ...c, formula: { coverQ: 'Guess?', coverType: 'guess' } };
    const r = questionsRequest(x, brand, 'cover', 'guess');
    expect(r).toMatchObject({ action: 'questions', field: 'cover', qtype: 'guess', text: 'Guess?' });
    expect(r.slides[0].body).toBe('Guess?');
    expect(questionsRequest(x, brand, 'close', 'guess').qtype).toBeUndefined();
    expect(questionsRequest(x, brand, 'close', 'side')).toMatchObject({ field: 'close', qtype: 'side' });
    expect(questionsRequest(x, brand, 'nope', 'side')).toBeNull();
    expect(Q_FIELDS).toEqual({ coverQ: 'formula.coverQ', closeQ: 'formula.closeQ' });
  });
});

describe('fixRequest (Fix with AI on a formula check)', () => {
  const c = { brief: { format: 'single' }, copy: { hook: 'Buy gold now', body: '', cta: '', caption: 'Hi' }, formula: { coverType: 'guess', closeType: 'side' } };
  const brand = { name: 'B', dos: 'Be calm' };
  it('improves a typed field with the failing reason first in the dos', () => {
    const r = fixRequest({ label: 'Banned phrases', why: 'Buy/sell call: “Buy gold”', fix: 'hook' }, c, brand);
    expect(r.field).toBe('hook');
    expect(r.body).toMatchObject({ action: 'improve', field: 'hook', text: 'Buy gold now', style: 'improve' });
    expect(r.body.dos).toBe('Fix this (Banned phrases): Buy/sell call: “Buy gold”. Be calm');
  });
  it('suggests for an empty field, asks questions for the cover and closing questions', () => {
    expect(fixRequest({ why: 'x', fix: 'body' }, c, {}).body.action).toBe('body');
    const q = fixRequest({ label: 'Closing question', why: 'Asks about a trade', fix: 'closeQ' }, c, brand);
    expect(q.field).toBe('closeQ');
    expect(q.body).toMatchObject({ action: 'questions', field: 'close', qtype: 'side' });
    expect(q.body.dos).toMatch(/^Fix this \(Closing question\): Asks about a trade/);
  });
  it('null without a fixable field', () => {
    expect(fixRequest({ why: 'x' }, c, brand)).toBeNull();
    expect(fixRequest({ why: 'x', fix: 'slides' }, c, brand)).toBeNull();
  });
});
