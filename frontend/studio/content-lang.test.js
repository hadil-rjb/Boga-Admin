import { describe, it, expect } from 'vitest';
import { mainLang, otherLang, bothByDefault, hasLang, copyHash, langStale, langFilled, startLang, dropLang, applyTranslation, langView, fromView, markCurrent } from './content-lang.js';

const base = () => ({
  id: 'c1', title: 'T', status: 'Writing', brief: { message: 'M' },
  copy: { hook: 'Why now?', body: 'Body', cta: 'Follow', caption: 'Cap' },
  formula: { type: 'news', coverQ: 'Cover?', closeQ: 'Close?' },
  slides: [{ id: 's1', type: 'hook', title: '', body: '', linked: true }, { id: 's2', type: 'news', title: 'News', body: 'N' }, { id: 's3', type: 'take', title: '', body: '', linked: true }],
});

describe('languages', () => {
  it('main and other language from the brand', () => {
    expect(mainLang({ lang: 'English' })).toBe('en'); expect(otherLang({ lang: 'English' })).toBe('ar');
    expect(mainLang({ lang: 'Arabic' })).toBe('ar'); expect(otherLang({})).toBe('ar');
    expect(bothByDefault('English + Arabic')).toBe(true); expect(bothByDefault('English only')).toBe(false);
  });

  it('starts a language with the same slide plan and no text', () => {
    const c = startLang(base(), 'ar');
    expect(hasLang(c, 'ar')).toBe(true); expect(langFilled(c, 'ar')).toBe(false);
    expect(c.tr.ar.slides.map((s) => [s.type, !!s.linked])).toEqual([['hook', true], ['news', false], ['take', true]]);
    expect(langStale(c, 'ar')).toBe(false);
    expect(hasLang(dropLang(c, 'ar'), 'ar')).toBe(false);
  });

  it('applies a translation answer, clipped and aligned to the main slides', () => {
    const c = applyTranslation(base(), 'ar', { copy: { hook: 'لماذا الآن؟', body: 'نص', cta: 'تابعنا', caption: 'x'.repeat(3000), coverQ: 'غلاف؟' }, slides: [{ title: 'ignored' }, { title: 'خبر', body: 'ن' }, 'bad'] });
    const t = c.tr.ar;
    expect(t.copy.hook).toBe('لماذا الآن؟'); expect(t.copy.caption.length).toBe(2200); expect(t.coverQ).toBe('غلاف؟'); expect(t.closeQ).toBe('');
    expect(t.slides[0].title).toBe(''); expect(t.slides[0].linked).toBe(true); expect(t.slides[1].title).toBe('خبر'); expect(t.slides[2].body).toBe('');
    expect(langFilled(c, 'ar')).toBe(true);
    expect(applyTranslation(base(), 'ar', null).tr.ar.copy.hook).toBe('');
  });

  it('notices when the main copy changed after the translation', () => {
    const c = applyTranslation(base(), 'ar', { copy: { hook: 'أ' } });
    expect(langStale(c, 'ar')).toBe(false);
    const changed = { ...c, copy: { ...c.copy, hook: 'Another hook?' } };
    expect(copyHash(changed)).not.toBe(copyHash(c)); expect(langStale(changed, 'ar')).toBe(true);
    expect(langStale(markCurrent(changed, 'ar'), 'ar')).toBe(false);
  });

  it('a view reads and writes the language part, and keeps the main copy', () => {
    const c = applyTranslation(base(), 'ar', { copy: { hook: 'أ؟', cta: 'ت' }, slides: [{}, { title: 'خ' }] });
    const v = langView(c, 'ar');
    expect(v.copy.hook).toBe('أ؟'); expect(v.slides[1].title).toBe('خ'); expect(v.formula.type).toBe('news'); expect(v.formula.coverQ).toBe('');
    v.copy.body = 'ب'; v.slides[1].title = 'خبر'; v.formula.coverQ = 'س؟'; v.status = 'Approved'; v.brief = { message: 'M2' };
    const back = fromView({ ...v, upd: 5 }, c);
    expect(back.__lang).toBeUndefined();
    expect(back.copy).toEqual(base().copy); expect(back.slides).toEqual(base().slides); expect(back.formula.coverQ).toBe('Cover?');
    expect(back.tr.ar.copy.body).toBe('ب'); expect(back.tr.ar.slides[1].title).toBe('خبر'); expect(back.tr.ar.coverQ).toBe('س؟'); expect(back.tr.ar.base).toBe(c.tr.ar.base);
    expect(back.status).toBe('Approved'); expect(back.brief.message).toBe('M2'); expect(back.upd).toBe(5);
  });
});

describe('content pairs for Studio', () => {
  it('pairs main and translated texts, linked slides included', async () => {
    const { contentPairs, pairKey } = await import('./content-lang.js');
    const c = applyTranslation(base(), 'ar', { copy: { hook: 'لماذا الآن؟', cta: 'تابعنا' }, slides: [{}, { title: 'خبر', body: 'ن' }] });
    const m = new Map(contentPairs(c, 'ar'));
    expect(m.get('Why now?')).toBe('لماذا الآن؟'); expect(m.get('News')).toBe('خبر'); expect(m.get('Follow')).toBe('تابعنا');
    expect(m.has('Body')).toBe(false); // no Arabic body: the design's text is translated by the AI instead
    expect(pairKey('  “Why   NOW?” ')).toBe('why now?');
    expect(contentPairs(base(), 'ar')).toEqual([]);
  });
});

describe('English, Arabic or both', () => {
  it('main language: picked, else detected, else the brand', async () => {
    const { contentLang, detectLang, langMode } = await import('./content-lang.js');
    expect(detectLang({ copy: { hook: 'آخر ثلاث صفقات' } })).toBe('ar');
    expect(detectLang({ copy: {} })).toBe(null);
    expect(contentLang({ copy: { hook: 'آخر ثلاث صفقات' } }, { lang: 'English' })).toBe('ar');
    expect(contentLang({ lang: 'en', copy: { hook: 'آخر' } }, {})).toBe('en');
    expect(contentLang({ copy: {} }, { lang: 'Arabic' })).toBe('ar');
    expect(langMode(startLang({ ...base(), lang: 'en' }, 'ar'), {})).toBe('both');
    expect(langMode(base(), {})).toBe('en');
  });
  it('switches between one language and both', async () => {
    const { setLangMode, langMode } = await import('./content-lang.js');
    const b = setLangMode(base(), 'both', {});
    expect(langMode(b, {})).toBe('both'); expect(b.lang).toBe('en');
    expect(langMode(setLangMode(b, 'en', {}), {})).toBe('en');
    // the empty added language: the main copy just changes language
    const a = setLangMode(b, 'ar', {}); expect(a.lang).toBe('ar'); expect(a.copy.hook).toBe('Why now?'); expect(hasLang(a, 'en')).toBe(false);
    // an added language with text becomes the main copy
    const t = setLangMode(applyTranslation({ ...base(), lang: 'en' }, 'ar', { copy: { hook: 'لماذا؟' }, slides: [{}, { title: 'خبر' }] }), 'ar', {});
    expect(t.lang).toBe('ar'); expect(t.copy.hook).toBe('لماذا؟'); expect(t.slides[1].title).toBe('خبر'); expect(t.formula.type).toBe('news'); expect(hasLang(t, 'ar')).toBe(false); expect(hasLang(t, 'en')).toBe(false);
  });
});
