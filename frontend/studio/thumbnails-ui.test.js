import { describe, it, expect } from 'vitest';
import { layoutsOf, setupHTML, titlesHTML, optionsHTML, footHTML, fileNames, saveName, ready } from './thumbnails-ui.js';

const h = { ic: (n) => `<i data-ic="${n}"></i>`, esc: (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;') };
const bg = { id: 'bg', type: 'image', name: 'image 709', x: 0, y: 0, w: 1280, h: 720, fill: 'url(/a.jpg) center/cover no-repeat', role: 'thumb-bg' };
const t = { id: 't', type: 'text', name: 'Title', x: 90, y: 220, w: 540, h: 120, text: 'هل عادت الفضة', size: 40, role: 'title' };
const layouts = [{ id: 'a', name: 'Hani' }, { id: 'b', name: 'Milad' }];

describe('layouts', () => {
  it('are the brand templates filed under Thumbnails at 1280 × 720', () => {
    const layers = [bg, t], b = { templates: [{ id: '1', category: 'Thumbnails', ratio: '1280x720', layers }, { id: '0', category: 'Thumbnails', ratio: '1280x720', layers: [t] }, { id: '2', category: 'News', ratio: '1280x720' }, { id: '3', category: 'Thumbnails', ratio: '1:1' }, { id: '4', category: 'Thumbnails', ratio: '1280x720', layers, live: {} }] };
    expect(layoutsOf(b).map((x) => x.id)).toEqual(['1']); expect(layoutsOf({})).toEqual([]);
  });
  it('without anything to choose from, offers the Figma import', () => expect(setupHTML({ layouts: [], sources: [], form: null }, h)).toContain('data-th="figma"'));
  it('a layout without a background picture says so and can’t be saved', () => {
    const html = setupHTML({ layouts: [], sources: [], form: { name: 'Hani', layers: [t], preview: '' } }, h);
    expect(html).toContain('No background picture found'); expect(html).toMatch(/data-th="saveLayout"[^>]*disabled/);
  });
  it('a complete layout can be saved, each choice with its label', () => {
    const html = setupHTML({ layouts: [], sources: [], form: { name: 'Hani', layers: [bg, t], preview: '' } }, h);
    expect(html).not.toMatch(/data-th="saveLayout"[^>]*disabled/);
    for (const x of ['Presenter', 'Title', 'Background', 'Text box']) expect(html).toContain(`<span>${x}</span>`);
  });
  it('needs a presenter name', () => expect(setupHTML({ layouts: [], sources: [], form: { name: ' ', layers: [bg, t], preview: '' } }, h)).toMatch(/data-th="saveLayout"[^>]*disabled/));
});

describe('titles', () => {
  const st = { text: 'x', titles: ['<img onerror=1>', 'Gold'], extra: 0, presenters: ['a', 'b'], layouts, models: ['cloudflare'], model: 'cloudflare', left: 20 };
  it('escapes what was pasted and names every control', () => {
    const html = titlesHTML(st, h); expect(html).not.toContain('<img onerror'); expect(html).toContain('&lt;img onerror');
    expect((html.match(/type="radio"/g) || []).length).toBe(4); expect((html.match(/role="radiogroup" aria-label="Presenter for/g) || []).length).toBe(2);
  });
  it('counts the thumbnails on the button', () => { expect(titlesHTML(st, h)).toContain('Create 4 thumbnails'); expect(titlesHTML({ ...st, titles: [], presenters: [] }, h)).toMatch(/data-th="create"[^>]*disabled/); });
  it('says when titles are left out, and when the hour’s images won’t be enough', () => {
    expect(titlesHTML({ ...st, extra: 2 }, h)).toContain('Only the first 10 are used'); expect(titlesHTML(st, h)).not.toContain('Only the first 10');
    expect(titlesHTML({ ...st, left: 3 }, h)).toContain('3 images left this hour'); expect(titlesHTML(st, h)).not.toContain('left this hour');
  });
  it('without an image model, goes on with the person’s own pictures', () => { const html = titlesHTML({ ...st, models: [], model: null }, h); expect(html).toContain('No image model yet'); expect(html).toContain('your own backgrounds'); });
  it('uses a list for more than 4 presenters', () => expect(titlesHTML({ ...st, layouts: [...layouts, ...'cde'].map((x) => (x.id ? x : { id: x, name: x })) }, h)).toContain('<select'));
});

describe('results', () => {
  const item = (a, b, pick = 0) => ({ id: 'i', title: 'Gold', presenter: 'a', pick, options: [a, b] }), done = { state: 'done', url: '/a', error: '' }, bad = { state: 'error', url: null, error: 'You reached the limit' };
  it('a failed option shows why, with a retry', () => { const html = optionsHTML(item(done, bad), { previews: ['', ''], fits: [true, true] }, h); expect(html).toContain('You reached the limit'); expect(html).toContain('Try again'); });
  it('a title that doesn’t fit asks to be shortened', () => { expect(optionsHTML(item(done, done), { previews: ['', ''], fits: [false, false] }, h)).toContain('Shorten the title'); expect(optionsHTML(item(done, done), { previews: ['', ''], fits: [true, true] }, h)).not.toContain('Shorten'); });
  it('a deleted layout asks for another presenter instead of showing someone else', () => { const html = optionsHTML(item(done, done), { previews: ['', ''], fits: [true, true], gone: true }, h); expect(html).toContain('Choose a presenter'); });
  it('only a chosen option that is done can be saved', () => { expect(ready([item(done, bad), item(bad, done), item(bad, done, 1)]).map((x) => x.pick)).toEqual([0, 1]); });
  it('the footer counts what is saved and downloaded', () => {
    expect(footHTML({ fresh: 2, total: 3 }, h)).toContain('Save 2'); expect(footHTML({ fresh: 0, total: 3 }, h)).toMatch(/data-th="save"[^>]*disabled[^>]*>.*Saved/); expect(footHTML({ fresh: 0, total: 0 }, h)).toMatch(/data-th="download"[^>]*disabled/);
  });
  it('makes safe, different file names and keeps Arabic', () => {
    expect(fileNames(['A/B', 'A:B', 'هل عادت الفضة؟'])).toEqual(['A B.png', 'A B 2.png', 'هل عادت الفضة؟.png']); expect(fileNames(['...'])).toEqual(['thumbnail.png']);
    expect(saveName('x'.repeat(200))).toHaveLength(120);
  });
});
