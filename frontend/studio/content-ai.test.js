import { describe, expect, it } from 'vitest';
import { aiRequest, cleanSuggestions, cleanSlides, aiError, draftRequest, applyDraft, agentDesignPrompt, autoDesign, DIRECTIONS, pickDirection, questionsRequest, Q_FIELDS, fixRequest, copyEmpty, applyGenerated, copySnapshot, restoreCopy, autoFormula, applyFix, nextFix, formulaToast } from './content-ai.js';
import { checkContent } from './formula-check.js';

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
  it('cleans untrusted responses', () => {
    expect(cleanSuggestions({ suggestions: [' a ', '', 3, null] })).toEqual(['a', '3']);
    expect(cleanSuggestions(null)).toEqual([]);
    expect(cleanSlides({ slides: [{ type: 'weird', title: 'T', body: '' }, { type: 'stat', title: '', body: '' }, null] })).toEqual([{ type: 'why', title: 'T', body: '', linked: false }]);
    expect(cleanSlides({ slides: [{ type: 'cta', title: 'C' }, { type: 'didyouknow', title: 'D' }] }).map((x) => x.type)).toEqual(['take', 'didyouknow']);
  });
  it('prototype keys are never fixable', () => {
    expect(fixRequest({ fix: 'constructor', label: 'x', why: 'y' }, c, brand)).toBeNull();
    expect(fixRequest({ fix: 'toString', label: 'x', why: 'y' }, c, brand)).toBeNull();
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
  const single = { title: 'New Year', brief: { format: 'single', objective: 'Engagement', audience: 'Fintech founders', message: 'Wish a happy new year', risk: 'CFDs are complex. NeoMarkets is licensed by the CMA.' }, copy: { hook: 'Happy New Year from UX Boğa', body: 'Thanks for a great year with you.', cta: 'Book a call', caption: 'long caption…' }, slides: [] };
  it('puts the headline, the body as supporting line, the CTA and the exact risk line on the image', () => {
    const t = agentDesignPrompt(single, { name: 'UX Boğa' }, { ratio: '4:5' });
    expect(t).toContain('single post'); expect(t).toContain('4:5');
    expect(t).toContain('Headline (word for word): “Happy New Year from UX Boğa”');
    expect(t).toContain('Supporting line under the headline, smaller and lighter (word for word): “Thanks for a great year with you.”');
    expect(t).toContain('“Book a call”');
    expect(t).toMatch(/Risk line .*exactly as written.*“CFDs are complex\. NeoMarkets is licensed by the CMA\.”/);
    expect(t).toMatch(/from scratch/i); expect(t).toMatch(/check_design/);
    expect(t).not.toContain('long caption');
  });
  it('asks to shorten a long hook or body instead of printing it whole', () => {
    const long = { ...single, copy: { ...single.copy, hook: 'New year, new money goals. Does your fintech product make them easy to set this year?', body: 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen' } };
    const t = agentDesignPrompt(long, { name: 'B' }, {});
    expect(t).toMatch(/Headline: shorten/); expect(t).toMatch(/Supporting line .*shorten this to 16 words/);
  });
  it('gives the creative direction and the backgrounds to avoid', () => {
    const t = agentDesignPrompt(single, { name: 'B' }, { direction: DIRECTIONS[1], backs: 5, avoid: ['bg1', 'bg2'] });
    expect(t).toContain(DIRECTIONS[1].text); expect(t).toMatch(/bg1, bg2.*different/);
  });
  it('lists every carousel slide in order with the risk line on every slide', () => {
    const c = { ...single, brief: { ...single.brief, format: 'carousel' }, slides: [{ type: 'hook', title: 'One', body: '' }, { type: 'why', title: 'Two', body: 'Detail' }, { type: 'take', title: 'Three', body: '' }] };
    const t = agentDesignPrompt(c, { name: 'B' }, { ratio: '1:1' });
    expect(t).toContain('3-slide carousel'); expect(t.indexOf('“One”')).toBeLessThan(t.indexOf('“Two”'));
    expect(t).toContain('“Detail”'); expect(t).toMatch(/20 words/); expect(t).toMatch(/every slide/);
  });
  it('says what the post is about, from its title and idea', () => { const t = agentDesignPrompt({ ...single, brief: { ...single.brief, idea: 'A seasonal post from UX Boğa' } }, { name: 'B' }, {}); expect(t).toContain('What it is about: “New Year”'); expect(t).toContain('“A seasonal post from UX Boğa”'); expect(agentDesignPrompt({ ...single, title: 'Untitled content' }, {}, {})).not.toContain('Untitled'); });
  it('without a headline yet, asks for one about this very topic', () => expect(agentDesignPrompt({ ...single, copy: {} }, { name: 'B' }, {})).toMatch(/Headline: none written yet\. Write one of 6 words or fewer/));
  it('an element: made cut out, set on the brand’s own background, with the inspiration', () => {
    const t = agentDesignPrompt(single, { name: 'B' }, { visual: 'element', backs: 3, avoid: ['bg1'], inspo: 2 });
    expect(t).toMatch(/generate_image, cutout true/); expect(t).toMatch(/apply_brand_background/); expect(t).toMatch(/bg1.*different/); expect(t).toMatch(/2 inspiration pictures are attached/);
  });
  it('the element belongs to the family of the brand’s earlier visuals', () => { expect(agentDesignPrompt(single, { name: 'B' }, { visual: 'element', visuals: true })).toMatch(/brand\.visuals/); expect(agentDesignPrompt(single, { name: 'B' }, { visual: 'element' })).not.toMatch(/brand\.visuals/); });
  it('drawn shapes: on the brand’s own background too, no picture is made', () => { const t = agentDesignPrompt(single, { name: 'B' }, { visual: 'graphic', backs: 2 }); expect(t).toMatch(/Don't use generate_image/); expect(t).toMatch(/apply_brand_background/); });
  it('a brand without backgrounds gets one in its colours', () => { const t = agentDesignPrompt(single, { name: 'B' }, { visual: 'element', backs: 0 }); expect(t).not.toMatch(/apply_brand_background/); expect(t).toMatch(/background in the brand's colours/); });
  it('a brand whose backgrounds were all used lately may use one again', () => expect(agentDesignPrompt(single, { name: 'B' }, { visual: 'element', backs: 2, avoid: ['bg1', 'bg2'] })).not.toContain('bg1'));
  it('picks a direction that suits the visual and the content', () => {
    const all = (visual, c) => [...new Set(Array.from({ length: 40 }, (_, i) => pickDirection([], () => i / 40, { visual, content: c || single }).id))];
    expect(all('element')).not.toContain('chart'); expect(all('graphic')).not.toContain('chart'); expect(all('graphic', { ...single, copy: { hook: 'Inflation fell to 2.1%' } })).toContain('chart');
  });
  it('never picks a recent direction', () => {
    const recent = DIRECTIONS.slice(0, 4).map((d) => d.id);
    for (let i = 0; i < 20; i++) expect(recent).not.toContain(pickDirection(recent, () => i / 20).id);
    expect(pickDirection([], () => 0)).toBe(DIRECTIONS[0]);
  });
});

describe('autoDesign: what Design in Studio chooses', () => {
  const sizes = ['1:1', '4:5', '9:16'];
  it('the size: tall for a story or a reel, else the brand’s usual one, else 4:5', () => {
    const r = (format, defaultRatio, s = sizes) => autoDesign({ brief: { format } }, { defaultRatio }, { sizes: s }).ratio;
    expect(r('story', '1:1')).toBe('9:16'); expect(r('reel', '1:1')).toBe('9:16'); expect(r('single', '1:1')).toBe('1:1'); expect(r('single')).toBe('4:5'); expect(r('single', '2:3')).toBe('4:5'); expect(r('story', '', ['1:1'])).toBe('1:1');
  });
  it('the pages: one per slide that has words, as many as the Agent is told about; one for anything else', () => {
    const c = { brief: { format: 'carousel' }, copy: {}, slides: [{ type: 'hook', title: 'One' }, { type: 'why', title: ' ', body: '' }, { type: 'take', title: '', body: 'Three' }] };
    expect(autoDesign(c, {}, { sizes }).slides).toBe(2); expect(agentDesignPrompt(c, {}, {})).toContain('2-slide carousel');
    expect(autoDesign({ ...c, slides: [] }, {}, { sizes }).slides).toBe(1); expect(autoDesign({ ...c, brief: { format: 'single' } }, {}, { sizes }).slides).toBe(1);
  });
  it('the visual: an element when pictures can be made, else drawn shapes', () => { expect(autoDesign({}, {}, { sizes, models: ['cloudflare'] }).visual).toBe('element'); expect(autoDesign({}, {}, { sizes, models: [] }).visual).toBe('graphic'); });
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

describe('Generate / Regenerate', () => {
  const draft = { brief: { audience: 'Founders', message: 'M' }, copy: { hook: 'H2', body: 'B2', cta: 'Go', caption: 'Cap2' },
    slides: [{ type: 'hook', title: 'S1', body: '' }, { type: 'weird', title: 'S2', body: 'b' }] };
  it('copyEmpty: all four empty, a CTA that is only the brand default counts as empty', () => {
    expect(copyEmpty({ copy: {} })).toBe(true);
    expect(copyEmpty({ copy: { hook: ' ', cta: 'Join' } }, 'Join')).toBe(true);
    expect(copyEmpty({ copy: { cta: 'Join' } })).toBe(false);
    expect(copyEmpty({ copy: { caption: 'x' } }, 'Join')).toBe(false);
    expect(copyEmpty(null)).toBe(true);
  });
  it('replaces the copy and a carousel\'s slides, fills an empty brief, moves Idea to Writing', () => {
    const n = applyGenerated({ ...c, status: 'Idea', brief: { ...c.brief, message: 'Typed' } }, draft);
    expect(n.copy).toEqual({ hook: 'H2', body: 'B2', cta: 'Go', caption: 'Cap2' });
    expect(n.brief).toMatchObject({ message: 'Typed', audience: 'Founders' });
    expect(n.slides.map((s) => [s.type, s.title, s.linked])).toEqual([['hook', 'S1', false], ['why', 'S2', false]]);
    expect(n.status).toBe('Writing');
    expect(c.copy.hook).toBe('Hook'); // the input is not changed
  });
  it('a single post keeps its slides; a field the AI left empty keeps its text; no copy is null', () => {
    const one = { status: 'Approved', brief: { format: 'single' }, copy: { hook: 'Old', body: 'Keep' }, slides: [] };
    const n = applyGenerated(one, { copy: { hook: 'New', body: ' ' }, slides: draft.slides });
    expect(n.copy).toMatchObject({ hook: 'New', body: 'Keep' });
    expect(n.slides).toEqual([]); expect(n.status).toBe('Approved');
    expect(applyGenerated(one, { copy: { hook: '' } })).toBeNull();
    expect(applyGenerated(one, null)).toBeNull();
    expect(applyGenerated({ ...c }, { copy: { hook: 'X' } }).slides).toBe(c.slides); // no new slides: the old ones stay
  });
  it('undo puts back the exact copy, slides, brief and an Idea status', () => {
    const before = { ...c, status: 'Idea', brief: { ...c.brief, audience: '' } }, snap = copySnapshot(before);
    const back = restoreCopy(applyGenerated(before, draft), snap);
    expect(back.copy).toEqual(c.copy); expect(back.slides).toEqual(c.slides); expect(back.slides[0]).not.toBe(c.slides[0]);
    expect(back.brief.audience).toBe(''); expect(back.status).toBe('Idea');
    expect(restoreCopy({ ...before, status: 'In review' }, snap).status).toBe('In review');
  });
});

describe('generate to the formula', () => {
  const single = (o = {}) => ({ brief: { format: 'single', message: 'm' }, formula: {},
    copy: { hook: 'Prices keep climbing. Have you noticed it on phones?', body: 'Phones cost more than in 2020.', cta: 'Tell us', caption: 'Phones are pricier.\n#tech' }, ...o });
  it('autoFormula puts the hook\'s question first in the caption (check 9 passes)', () => {
    const { content: n, fixed } = autoFormula(single());
    expect(n.copy.caption).toBe('Have you noticed it on phones?\nPhones are pricier.\n#tech');
    expect(fixed).toEqual(['caption']);
    expect(checkContent(n).checks.find((x) => x.id === 'caption').status).toBe('pass');
  });
  it('autoFormula moves the question up instead of repeating it', () => {
    const n = autoFormula(single({ copy: { ...single().copy, caption: 'Phones are pricier.\nHave you noticed it on phones? Tell us.\n#tech' } })).content;
    expect(n.copy.caption).toBe('Have you noticed it on phones?\nPhones are pricier.\nTell us.\n#tech');
    const m = autoFormula(single({ copy: { ...single().copy, caption: 'Phones are pricier.\nHave you noticed it on phones?' } })).content;
    expect(m.copy.caption).toBe('Have you noticed it on phones?\nPhones are pricier.');
  });
  it('autoFormula leaves a passing caption, an empty caption and a missing question alone', () => {
    const ok = single({ copy: { ...single().copy, caption: 'Have you noticed it on phones?\n#tech' } });
    expect(autoFormula(ok)).toEqual({ content: ok, fixed: [] });
    const empty = single({ copy: { ...single().copy, caption: '' } });
    expect(autoFormula(empty).fixed).toEqual([]);
    const noQ = single({ copy: { ...single().copy, hook: 'Prices keep climbing' } });
    expect(autoFormula(noQ).fixed).toEqual([]);
  });
  it('autoFormula writes a spelled-out number in digits when the body has no concrete detail', () => {
    const n = autoFormula(single({ copy: { ...single().copy, caption: 'Have you noticed it on phones?', body: 'Three things raise phone prices: chips, two-thirds of the parts and shipping.' } }));
    expect(n.content.copy.body).toBe('3 things raise phone prices: chips, two-thirds of the parts and shipping.');
    expect(n.fixed).toEqual(['body']);
    expect(autoFormula(single({ copy: { ...single().copy, caption: 'Have you noticed it on phones?', body: 'No one knows why.' } })).fixed).toEqual([]);
  });
  it('applyFix writes a copy field or a question', () => {
    const c0 = single();
    expect(applyFix(c0, 'body', 'New').copy.body).toBe('New');
    expect(applyFix(c0, 'coverQ', 'Q?').formula.coverQ).toBe('Q?');
    expect(c0.copy.body).toBe('Phones cost more than in 2020.');
    expect(applyFix(c0, 'nope', 'x')).toBe(c0);
  });
  it('nextFix: the first failing (then warning) check with a fix whose field was not tried yet', () => {
    const r = { checks: [{ id: 'a', status: 'warn', fix: 'body' }, { id: 'b', status: 'fail' }, { id: 'c', status: 'fail', fix: 'caption' }, { id: 'd', status: 'pass', fix: 'hook' }] };
    expect(nextFix(r).id).toBe('c');
    expect(nextFix(r, new Set(['caption'])).id).toBe('a');
    expect(nextFix(r, new Set(['caption', 'body']))).toBeNull();
  });
  it('formulaToast says the score and how many checks are left', () => {
    expect(formulaToast(false, { score: 7, total: 7 })).toBe('Copy generated · Formula 7/7');
    expect(formulaToast(true, { score: 6, total: 7 })).toBe('Copy regenerated · Formula 6/7 — 1 check left');
    expect(formulaToast(false, { score: 5, total: 7 })).toBe('Copy generated · Formula 5/7 — 2 checks left');
  });
  it('one undo also puts back the cover and closing questions', () => {
    const before = single({ formula: { coverQ: '', closeQ: 'Old?', coverType: 'personal' } }), snap = copySnapshot(before);
    const after = applyFix(applyFix(before, 'coverQ', 'New?'), 'closeQ', 'X?');
    const back = restoreCopy({ ...after, formula: { ...after.formula, coverType: 'side' } }, snap);
    expect(back.formula).toEqual({ coverQ: '', closeQ: 'Old?', coverType: 'side' });
  });
});

describe('agentDesignPrompt in Arabic', () => {
  it('adds the right-to-left layout rules only for Arabic copy', () => {
    const ar = { brief: { format: 'single', risk: 'تداول الفوركس ينطوي على مخاطر.' }, copy: { hook: 'آخر ثلاث صفقات ليست القصة كاملة', body: 'الأحداث القريبة تبدو أهم مما هي عليه', cta: 'neomarkets.ae' }, slides: [] };
    const t = agentDesignPrompt(ar, { name: 'Neomarkets' }, {});
    expect(t).toMatch(/right to left, like a native Arabic post/); expect(t).toMatch(/dir "rtl", align "right"/); expect(t).toMatch(/bottom right/);
    expect(agentDesignPrompt({ brief: {}, copy: { hook: 'Hello world' }, slides: [] }, {}, {})).not.toMatch(/native Arabic post/);
  });
});
