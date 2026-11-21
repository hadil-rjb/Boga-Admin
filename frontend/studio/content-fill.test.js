import { describe, it, expect } from 'vitest';
import { layerRole, pageTemplates, fillPage, fillDesign, overflows, textLayers, buildPages } from './content-fill.js';
import { TPL } from './templates.js';

describe('content-fill', () => {
  it('role from field first, then name', () => {
    expect(layerRole({ type: 'text', name: 'Headline' })).toBe('title');
    expect(layerRole({ type: 'text', name: 'Whatever', role: 'cta' })).toBe('cta');
    expect(layerRole({ type: 'rect', name: 'Title' })).toBe(null);
  });
  it('page templates: cover / middle / end', () => {
    expect(pageTemplates(4, { cover: 'quote', middle: 'stat', end: 'launch' })).toEqual(['quote', 'stat', 'stat', 'launch']);
    expect(pageTemplates(2, { cover: 'quote', middle: 'stat', end: 'launch' })).toEqual(['quote', 'launch']);
    expect(pageTemplates(1, { cover: 'quote', end: 'launch' })).toEqual(['quote']);
    expect(pageTemplates(3, 'quote')).toEqual(['quote', 'quote', 'quote']);
    expect(pageTemplates(3, { cover: 'quote' })).toEqual(['quote', 'quote', 'quote']);
  });
  it('hook falls back to the title layer; missing body layer is reported', () => {
    const L = [{ type: 'text', name: 'Title', text: 'x' }];
    expect(fillPage(L, { hook: 'Stop guessing', body: 'Why' }, 'single').unplaced).toEqual([{ field: 'body', text: 'Why' }]);
    expect(L[0].text).toBe('Stop guessing');
  });
  it('empty field clears the placeholder and is not unplaced', () => {
    const L = [{ type: 'text', name: 'Title', text: 'x' }, { type: 'text', name: 'Body', text: 'Sample' }];
    expect(fillPage(L, { title: 'T', body: '' }, 'middle').unplaced).toEqual([]); expect(L[1].text).toBe('');
  });
  it('end slide puts the CTA into the body layer when there is no cta layer', () => {
    const L = [{ type: 'text', name: 'Title', text: '' }, { type: 'text', name: 'Body', text: '' }];
    fillPage(L, { title: 'Ready?', cta: 'Book a call' }, 'end'); expect(L[1].text).toBe('Book a call');
  });
  it('Arabic text fills and keeps the layer direction', () => {
    const L = [{ type: 'text', name: 'Title', text: '', dir: 'rtl' }];
    fillPage(L, { title: 'الذهب يرتفع' }, 'cover'); expect(L[0]).toMatchObject({ text: 'الذهب يرتفع', dir: 'rtl' });
  });
  it('overflow when wrapped lines exceed the box', () => {
    const layer = { text: 'aaaa bbbb cccc', w: 100, h: 46, size: 40, lh: 1.15, ls: 0 };
    expect(overflows(layer, (s) => s.length * 10)).toBe(true);
    expect(overflows({ ...layer, text: 'aaaa' }, (s) => s.length * 10)).toBe(false);
  });
  it('built-in non-live templates each have a title or hook role', () => {
    for (const [k, t] of Object.entries(TPL)) if (!t.live && k !== 'blank')
      expect(t.fn(1080, 1350).some((l) => ['hook', 'title'].includes(layerRole(l))), k).toBe(true);
  });
  it('fillDesign: single and carousel', () => {
    const mk = () => ({ pages: [{ id: 'p', layers: [{ type: 'text', name: 'Title', text: '' }] }] });
    const d = mk();
    const r = fillDesign(d, { brief: { format: 'single' }, copy: { hook: 'H', body: 'B', cta: '' }, slides: [] });
    expect(d.pages[0].layers[0].text).toBe('H');
    expect(r.unplaced).toEqual([{ slide: 0, field: 'body', text: 'B' }]);
    const d2 = { pages: [mk().pages[0], mk().pages[0]] };
    fillDesign(d2, { brief: { format: 'carousel' }, copy: { hook: 'Hook', cta: 'Go' }, slides: [{ id: 'a', type: 'cover', title: 'x', body: '', linked: true }, { id: 'b', type: 'cta', title: 'y', body: '', linked: true }] });
    expect(d2.pages.map((p) => p.layers[0].text)).toEqual(['Hook', 'Go']);
  });
  it('textLayers lists text layers with roles', () => {
    expect(textLayers([{ id: '1', type: 'text', name: 'Body', text: 'a' }, { id: '2', type: 'rect', name: 'x' }])).toEqual([{ id: '1', name: 'Body', text: 'a', role: 'body' }]);
  });
  it('end slide: empty CTA never touches the body layer', () => {
    const L = [{ type: 'text', name: 'Title', text: '' }, { type: 'text', name: 'Body', text: '' }];
    expect(fillPage(L, { title: 'T', body: 'B', cta: '' }, 'end').unplaced).toEqual([]);
    expect(L[1].text).toBe('B');
  });
  it('end slide: CTA does not overwrite a filled body, it is reported', () => {
    const L = [{ type: 'text', name: 'Title', text: '' }, { type: 'text', name: 'Body', text: '' }];
    expect(fillPage(L, { title: 'T', body: 'B', cta: 'Book' }, 'end').unplaced).toEqual([{ field: 'cta', text: 'Book' }]);
    expect(L[1].text).toBe('B');
  });
  it('fillDesign carousel without copy does not throw', () => {
    const d = { pages: [{ id: 'p', layers: [{ type: 'text', name: 'Title', text: '' }] }] };
    expect(() => fillDesign(d, { brief: { format: 'carousel' }, slides: [{ id: 'a', type: 'cover', title: 'x', body: '' }] })).not.toThrow();
  });
  it('buildPages: one page per slide from its cover / middle / end template', () => {
    const names = (ls) => ls.map((l) => l.name);
    const pages = buildPages(3, { cover: 'quote', end: 'launch' }, TPL, 1080, 1350);
    expect(pages).toHaveLength(3);
    expect(pages.map(names)).toEqual([names(TPL.quote.fn(1080, 1350)), names(TPL.quote.fn(1080, 1350)), names(TPL.launch.fn(1080, 1350))]);
    expect(buildPages(2, 'stat', TPL, 1080, 1080).map(names)).toEqual([names(TPL.stat.fn(1080, 1080)), names(TPL.stat.fn(1080, 1080))]);
    const a = buildPages(2, 'quote', TPL, 1080, 1350);
    expect(a[0]).not.toBe(a[1]);
  });
  it('fillDesign reports the layers it wrote text into, not template placeholders', () => {
    const pg = (id) => ({ layers: [{ id: id + 't', type: 'text', name: 'Title', text: 'placeholder' }, { id: id + 'b', type: 'text', name: 'Body', text: 'placeholder body' }] });
    const d = { pages: [pg('a'), pg('b'), pg('c')] };
    const r = fillDesign(d, { brief: { format: 'carousel' }, copy: { cta: 'Book' }, slides: [{ id: '1', type: 'hook', title: 'Hi', body: '' }, { id: '2', type: 'point', title: '', body: 'Only body' }, { id: '3', type: 'cta', title: 'End', body: '' }] });
    expect(r.filled).toEqual([{ slide: 0, field: 'title', layerId: 'at' }, { slide: 1, field: 'body', layerId: 'bb' }, { slide: 2, field: 'title', layerId: 'ct' }, { slide: 2, field: 'cta', layerId: 'cb' }]);
    expect(r.unplaced).toEqual([]);
    const L = [{ id: 'x', type: 'text', name: 'Title' }];
    expect(fillPage(L, { title: 'T', body: 'B' }, 'cover')).toEqual({ unplaced: [{ field: 'body', text: 'B' }], filled: [{ field: 'title', layerId: 'x' }] });
  });
});
