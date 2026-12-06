import { describe, expect, it } from 'vitest';
import { checkContent, scoreLevel, failCount, CHECK_LABELS, hasGemDetail, coverQuestion } from './formula-check.js';

/** A clean gold carousel that passes every check */
const clean = (o = {}) => ({
  id: 'c1', title: 'Gold record', status: 'Writing',
  brief: { format: 'carousel', message: 'Gold hit a record' },
  copy: { hook: 'Gold just hit a record', body: '', cta: '', caption: 'Guess the year gold first hit $850: 1971, 1980 or 2011?\nGold record history\nSources: World Gold Council' },
  formula: { type: 'news', coverQ: 'Guess the year gold first hit $850: 1971, 1980 or 2011?', coverType: 'guess', closeQ: 'What drives gold most today: inflation, conflict or central banks?', closeType: 'side' },
  sources: [{ label: 'World Gold Council', url: 'https://www.gold.org/goldhub' }],
  slides: [
    { id: 's1', type: 'hook', title: 'Gold just hit a record', body: '', linked: false },
    { id: 's2', type: 'news', title: 'Gold hits a new record high', body: 'Prices rose 30% this year as central banks kept buying.' },
    { id: 's3', type: 'why', title: 'Why it matters', body: 'Gold often rises when people worry about inflation and the dollar.' },
    { id: 's4', type: 'timeline', title: 'The answer: 1980', body: 'Gold first hit $850 in January 1980, then again in 2008.' },
    { id: 's5', type: 'take', title: 'Your take', body: '' },
  ],
  ...o,
});
const get = (r, n) => r.checks.find((x) => x.n === n);
const withSlide = (i, patch, o) => { const c = clean(o); c.slides = c.slides.map((s, j) => (j === i ? { ...s, ...patch } : s)); return c; };

describe('checkContent', () => {
  it('a clean carousel scores 10/10', () => {
    const r = checkContent(clean(), { brand: {} });
    expect(r.checks.filter((x) => x.status !== 'pass')).toEqual([]);
    expect(r).toMatchObject({ score: 10, total: 10 });
    expect(r.checks.map((x) => x.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    r.checks.forEach((x) => expect(x.label).toBe(CHECK_LABELS[x.n]));
  });
  it('a clean single post passes everything that applies; carousel-only checks are n/a and not counted', () => {
    const c = { title: 'Rates', brief: { format: 'single' }, formula: { coverQ: 'Have you noticed prices rising on phones?' },
      copy: { hook: 'Prices keep climbing', body: 'Phones cost 20% more than in 2020.', cta: 'Tell us below', caption: 'Have you noticed prices rising on phones?\nMore below' },
      sources: [{ label: 'Stats', url: 'https://example.org/cpi' }] };
    const r = checkContent(c, { brand: {} });
    expect(r.checks.filter((x) => x.status === 'na').map((x) => x.n)).toEqual([2, 3, 10]);
    expect(r.total).toBe(7);
    expect(r.score).toBe(r.total);
  });

  it('1: no cover question fails, fixable on the cover question', () => {
    const r = checkContent(clean({ formula: { ...clean().formula, coverQ: '' } }));
    expect(get(r, 1)).toMatchObject({ status: 'fail', where: 'Slide 1', fix: 'coverQ' });
  });
  it('1: warns when the last 3 covers used the same hook type', () => {
    const others = [1, 2, 3].map((i) => ({ id: 'o' + i, upd: i, formula: { coverType: 'guess' } }));
    expect(get(checkContent(clean(), { others }), 1).status).toBe('warn');
  });
  it('2: a guess with no reveal warns (never fails)', () => {
    const r = checkContent(withSlide(3, { title: '1980', body: 'Gold first hit $850 in 1980.' }));
    expect(get(r, 2).status).toBe('warn');
    expect(get(checkContent(clean({ formula: { ...clean().formula, coverType: 'side', coverQ: 'Which matters more to you?' }, copy: { ...clean().copy, caption: 'Which matters more to you?' } })), 2).status).toBe('na');
  });
  it('3: slide 2 without a headline fails', () => {
    expect(get(checkContent(withSlide(1, { title: '' })), 3)).toMatchObject({ status: 'fail', where: 'Slide 2' });
    expect(get(checkContent(withSlide(1, { title: 'Big week for markets', body: 'Prices rose.' })), 3).status).toBe('warn');
  });
  it('4: no value slide warns', () => {
    const c = clean(); c.slides = c.slides.filter((s) => !['why', 'timeline'].includes(s.type));
    expect(get(checkContent(c), 4).status).toBe('warn');
    expect(get(checkContent({ brief: { format: 'single' }, copy: { body: 'Nice day.' } }), 4)).toMatchObject({ status: 'warn', fix: 'body' });
  });
  it('5: more than 40 words fails, more than 25 warns', () => {
    const w = (n) => Array.from({ length: n }, (_, i) => 'word' + i).join(' ');
    expect(get(checkContent(withSlide(2, { title: 'Why', body: w(45) })), 5)).toMatchObject({ status: 'fail', where: 'Slide 3' });
    expect(get(checkContent(withSlide(2, { title: 'Why', body: w(28) })), 5)).toMatchObject({ status: 'warn', where: 'Slide 3' });
  });
  it('5: risk warning and swipe cue only when the brand turns them on', () => {
    expect(get(checkContent(clean(), { brand: { strategy: { riskWarning: '', swipeCue: false } } }), 5).status).toBe('pass');
    const risky = checkContent(clean(), { brand: { strategy: { riskWarning: 'CFDs are complex instruments.' } } });
    expect(get(risky, 5)).toMatchObject({ status: 'fail' });
    expect(get(risky, 5).why).toMatch(/risk warning/);
    const c = clean(); c.slides = c.slides.map((s) => ({ ...s, body: s.body + ' CFDs are complex instruments.' }));
    expect(get(checkContent(c, { brand: { strategy: { riskWarning: 'CFDs are complex instruments.' } } }), 5).status).toBe('pass');
    expect(get(checkContent(clean(), { brand: { strategy: { swipeCue: true } } }), 5)).toMatchObject({ status: 'warn' });
    const sw = clean(); sw.slides = sw.slides.map((s, i, a) => (i < a.length - 1 ? { ...s, body: s.body + ' Swipe →' } : s));
    expect(get(checkContent(sw, { brand: { strategy: { swipeCue: true } } }), 5).status).toBe('pass');
  });
  it('6: a trading-intent closer fails (and is banned)', () => {
    const r = checkContent(clean({ formula: { ...clean().formula, closeQ: 'Would you buy gold now?' } }));
    expect(get(r, 6)).toMatchObject({ status: 'fail', fix: 'closeQ' });
    expect(get(r, 8).status).toBe('fail');
  });
  it('6: a last slide with no question fails', () => {
    expect(get(checkContent(clean({ formula: { ...clean().formula, closeQ: '' } })), 6).status).toBe('fail');
  });
  it('a price-prediction question fails', () => {
    const r = checkContent(clean({ formula: { ...clean().formula, closeQ: 'Will gold hit a new record this month?' } }));
    expect(get(r, 6).status).toBe('fail');
    expect(get(r, 8)).toMatchObject({ status: 'fail', where: 'Closing question', fix: 'closeQ' });
    expect(get(r, 8).why).toMatch(/price-prediction|forecast/i);
  });
  it('7: numbers without a source warn', () => {
    expect(get(checkContent(clean({ sources: [] })), 7).status).toBe('warn');
    expect(get(checkContent(clean({ sources: [{ label: 'x', url: 'not a link' }] })), 7).status).toBe('warn');
  });
  it('8: banned phrases fail in English, French and Arabic', () => {
    const body = (t) => get(checkContent(withSlide(2, { body: t })), 8);
    for (const t of ['Buy gold today before the rally', 'Gold will hit $3,000 soon', 'A guaranteed return', "Don't miss this move", 'Comment YES if you agree', 'Keep an eye on $MU']) {
      expect(body(t).status, t).toBe('fail');
    }
    for (const t of ['Achetez maintenant', 'Un profit assuré', 'Dernière chance pour entrer', 'Vends tout']) expect(body(t).status, t).toBe('fail');
    for (const t of ['ربح مضمون كل شهر', 'شري دابا الذهب', 'اشتر الآن']) expect(body(t).status, t).toBe('fail');
    expect(body('Gold is set to rise').status).toBe('warn');
    expect(body('Gold is set to rise').where).toBe('Slide 3');
  });
  it('8: banned phrases in copy fields are fixable on that field', () => {
    const r = checkContent(clean({ copy: { ...clean().copy, caption: clean().copy.caption + '\nAct now!' } }));
    expect(get(r, 8)).toMatchObject({ status: 'fail', where: 'Caption', fix: 'caption' });
  });
  it('8: unicode word boundaries: no false hits inside words', () => {
    expect(get(checkContent(withSlide(2, { body: 'Vendredi, les achats ont repris.' })), 8).status).toBe('pass');
    expect(get(checkContent(withSlide(2, { body: 'The hurrying crowd watched.' })), 8).status).toBe('pass');
  });
  it('8: a side question on sensitive news fails', () => {
    const r = checkContent(withSlide(2, { body: 'Oil jumped after the war began. Who is right?' }));
    expect(get(r, 8)).toMatchObject({ status: 'fail', where: 'Slide 3' });
    expect(get(checkContent(withSlide(2, { body: 'A new phone launched. Who is right?' })), 8).status).toBe('pass');
  });
  it('9: caption not starting with the cover question fails', () => {
    expect(get(checkContent(clean({ copy: { ...clean().copy, caption: 'Gold is shining.\nGuess the year gold first hit $850: 1971, 1980 or 2011?' } })), 9))
      .toMatchObject({ status: 'fail', fix: 'caption' });
    expect(get(checkContent(clean({ copy: { ...clean().copy, caption: '' } })), 9).status).toBe('fail');
  });
  it('an empty carousel fails the slide checks without throwing', () => {
    const r = checkContent({ brief: { format: 'carousel' }, slides: [] });
    expect([3, 5, 6].map((n) => get(r, n).status)).toEqual(['fail', 'fail', 'fail']);
    expect(checkContent(undefined).total).toBe(7);
  });
});

describe('scoreLevel and failCount', () => {
  it('colours the ring', () => {
    expect(scoreLevel(10, 10)).toBe('ok'); expect(scoreLevel(9, 10)).toBe('ok');
    expect(scoreLevel(8, 10)).toBe('mid'); expect(scoreLevel(6, 10)).toBe('mid');
    expect(scoreLevel(5, 10)).toBe('low'); expect(scoreLevel(0, 0)).toBe('ok');
  });
  it('counts fails, none for an Idea', () => {
    expect(failCount(clean())).toBe(0);
    const bad = withSlide(1, { title: '' });
    expect(failCount(bad)).toBe(1);
    expect(failCount({ ...bad, status: 'Idea' })).toBe(0);
  });
});

describe('gem detail (single posts)', () => {
  it('counts any number, a month, a weekday or a year as a concrete detail', () => {
    expect(hasGemDetail('Help your users with just 3 things on screen.')).toBe(true);
    expect(hasGemDetail('Every January, money goals top the list.')).toBe(true);
    expect(hasGemDetail('Chaque janvier, les objectifs reviennent.')).toBe(true);
    expect(hasGemDetail('Since 1971 the dollar floats.')).toBe(true);
    expect(hasGemDetail('Clear finances start with clear design.')).toBe(false);
    expect(hasGemDetail('')).toBe(false);
  });
  it('the body the AI fix wrote passes check 4', () => {
    const c = { brief: { format: 'single' }, copy: { hook: 'New year, new money goals. Does your product make them easy?', body: 'Every January, money goals top the resolution list. Help your users set the first one with just 3 things on screen: one clear goal, one next step, one visible sign of progress.', cta: 'Explore cases', caption: '' }, formula: {} };
    expect(checkContent(c, {}).checks.find((x) => x.id === 'gem').status).toBe('pass');
  });
});

describe('cover question and gem message', () => {
  it('coverQuestion: the cover question field, else the first question of the hook (single) or slide 1 (carousel)', () => {
    expect(coverQuestion(clean())).toBe('Guess the year gold first hit $850: 1971, 1980 or 2011?');
    expect(coverQuestion({ brief: { format: 'single' }, copy: { hook: 'Prices climb. Have you noticed it on phones? Read on.' }, formula: {} })).toBe('Have you noticed it on phones?');
    expect(coverQuestion(clean({ formula: { ...clean().formula, coverQ: '' }, slides: [{ id: 'x', type: 'hook', title: 'Gold record. Which year was the last one?', body: '' }, ...clean().slides.slice(1)] }))).toBe('Which year was the last one?');
    expect(coverQuestion({ copy: { hook: 'No question here' } })).toBe('');
  });
  it('the gem warning asks for a detail written in digits', () => {
    const c = { brief: { format: 'single' }, copy: { hook: 'Hi?', body: 'Clear design matters.' }, formula: {} };
    expect(checkContent(c).checks.find((x) => x.id === 'gem').why).toMatch(/add one concrete detail with a number or a date \(written in digits\)/);
  });
});
