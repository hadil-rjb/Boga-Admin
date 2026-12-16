import { describe, it, expect } from 'vitest';
import { pickHTML, fieldsHTML, tableHTML, tableFootHTML, optionsHTML, editHTML, footHTML, fileNames, saveName, ready, columnsFor } from './layouts-ui.js';

const h = { ic: (n) => `<i data-ic="${n}"></i>`, esc: (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;') };
const cand = (o) => ({ layer: 'l1', name: 'Title', kind: 'text', box: null, on: true, words: 'Gold is up', ...o });

describe('choosing a layout', () => {
  it('with none yet, explains and offers the designs and Figma', () => {
    const html = pickHTML({ layouts: [], sources: [{ k: 0, name: 'Post', preview: '' }] }, h); expect(html).toContain('data-th="figma"'); expect(html).toContain('data-th="useSource"'); expect(html).toContain('fits again and again');
  });
  it('shows each layout with its size and fields, and a way to change it', () => {
    const html = pickHTML({ layouts: [{ k: 'a', name: 'News <b>', size: '1080 × 1080', fields: ['Title', 'Photo'], versions: 2, busy: true, preview: '' }], sources: [] }, h);
    for (const x of ['News &lt;b>', '1080 × 1080', 'Title, Photo', '2 versions', 'In progress', 'data-th="open"', 'data-th="edit"', 'aria-label="Edit News &lt;b>"']) expect(html).toContain(x);
  });
});

describe('what changes in a layout', () => {
  const form = (o) => ({ name: 'News', preview: '', cands: [cand(), cand({ layer: 'l2', name: 'Photo', kind: 'own', on: false, words: 'image 7' })], boxes: [{ id: 'b', name: 'Card' }], probs: [], lacks: [], ...o });
  it('a labelled tick for each part, its name and kind only when it is ticked', () => {
    const html = fieldsHTML(form(), h); expect((html.match(/type="checkbox"/g) || []).length).toBe(2); expect(html).toContain('aria-label="Name of this field: Gold is up"'); expect(html).not.toContain('image 7"');
    expect(html).toContain('aria-label="Box that follows Title"'); expect(fieldsHTML(form({ cands: [cand({ kind: 'ai', name: 'Background' })] }), h)).toMatch(/<option value="ai" selected>Made by AI/);
  });
  it('says what is wrong and can’t be saved then', () => {
    const html = fieldsHTML(form({ probs: ['Tick at least one text that changes'] }), h); expect(html).toContain('Tick at least one text'); expect(html).toMatch(/data-th="saveForm"[^>]*disabled/);
    expect(fieldsHTML(form({ name: ' ' }), h)).toMatch(/data-th="saveForm"[^>]*disabled/); expect(fieldsHTML(form(), h)).not.toMatch(/data-th="saveForm"[^>]*disabled/);
  });
  it('names the versions that lack a field', () => expect(fieldsHTML(form({ lacks: ['Milad has no Subtitle'] }), h)).toContain('Milad has no Subtitle'));
  it('escapes words and names', () => expect(fieldsHTML(form({ name: '"><img', cands: [cand({ words: '<img onerror>', name: '"x' })] }), h)).not.toMatch(/<img|value=""[^>]/));
  it('can join an existing layout as a version', () => expect(fieldsHTML(form({ into: '', targets: [{ id: 't', name: 'News' }] }), h)).toContain('A version of News'));
});

describe('the table', () => {
  const st = (o) => ({ fields: ['Title', 'Subtitle'], versions: [{ id: 'a', name: 'Hani' }], rows: [{ values: { Title: '<img>' }, version: 'a' }, { values: {}, version: 'a' }], ...o });
  it('has one labelled cell per field and row', () => { const html = tableHTML(st(), h); for (const x of ['aria-label="Title, row 1"', 'aria-label="Subtitle, row 2"', '&lt;img>']) expect(html).toContain(x); expect(html).not.toContain('<img>'); expect(html).not.toContain('Version'); });
  it('a Version column only with several versions', () => { const html = tableHTML(st({ versions: [{ id: 'a', name: 'Hani' }, { id: 'b', name: 'Milad' }] }), h); expect(html).toContain('<th scope="col">Version</th>'); expect(html).toContain('aria-label="Version, row 1"'); });
  const ft = (o) => tableFootHTML({ count: 3, over: 0, max: 30, ai: false, models: [], model: null, left: null, ...o }, h);
  it('counts the designs, not the options', () => { expect(ft()).toContain('Create 3 designs'); expect(ft({ ai: true, models: ['cloudflare'] })).toContain('Create 3 designs'); expect(ft({ count: 1 })).toContain('Create 1 design<'); expect(ft({ count: 0 })).toMatch(/data-th="create"[^>]*disabled/); });
  it('without AI in the layout, says nothing of images or models', () => expect(ft({ models: [] })).not.toMatch(/image|model/i));
  it('says when rows are left for later, images run short, or no model is set up', () => {
    expect(ft({ over: 2, max: 10 })).toContain('Only the first 10'); expect(ft({ ai: true, models: ['cloudflare'], left: 4 })).toContain('4 images left this hour'); expect(ft({ ai: true, models: [] })).toContain('your own pictures'); expect(ft({ ai: true, models: null })).toMatch(/data-th="create"[^>]*disabled/);
  });
});

describe('results', () => {
  const done = { state: 'done', url: '/a', error: '' }, bad = { state: 'error', url: null, error: 'You reached the limit' }, item = (options, pick = 0) => ({ id: 'i', values: { Title: 'Gold', Subtitle: 'Weekly' }, version: 'a', pick, own: {}, options });
  it('two options to choose from with AI, one plain preview without', () => {
    const two = optionsHTML(item([done, bad]), { previews: ['', ''], long: [], ai: true }, h); expect((two.match(/type="radio"/g) || []).length).toBe(2); expect(two).toContain('You reached the limit'); expect(two).toContain('Try again');
    const one = optionsHTML(item([{ ...done, url: null }]), { previews: ['PV'], long: [], ai: false }, h); expect(one).toContain('PV'); expect(one).not.toMatch(/type="radio"|background/i);
  });
  it('names the text to shorten, and a deleted layout', () => { expect(optionsHTML(item([done]), { previews: [''], long: ['Subtitle'], ai: false }, h)).toContain('Shorten the Subtitle'); expect(optionsHTML(item([done]), { previews: [''], long: [], ai: false, gone: true }, h)).toContain('Choose another version'); });
  it('the first text is always there, the others fold; each own picture has its upload', () => {
    const html = editHTML(item([done]), { texts: ['Title', 'Subtitle'], own: ['Photo'], versions: [{ id: 'a', name: 'x' }] }, h); expect(html.indexOf('aria-label="Title"')).toBeLessThan(html.indexOf('<details')); expect(html.indexOf('aria-label="Subtitle"')).toBeGreaterThan(html.indexOf('<details')); expect(html).toContain('Upload Photo');
    expect(editHTML(item([done]), { texts: ['Title'], own: [], versions: [{ id: 'a', name: 'x' }] }, h)).not.toMatch(/<details|Upload/);
  });
  it('only what is finished can be saved: with AI, its picture', () => { expect(ready([item([done, bad]), item([bad, done]), item([bad, done], 1)], () => true)).toHaveLength(2); expect(ready([item([{ ...done, url: null }])], () => false)).toHaveLength(1); });
  it('the footer counts', () => { expect(footHTML({ fresh: 2, total: 3 }, h)).toContain('Save 2'); expect(footHTML({ fresh: 0, total: 3 }, h)).toMatch(/data-th="save"[^>]*disabled[^>]*>Saved/); expect(footHTML({ fresh: 0, total: 0 }, h)).toMatch(/data-th="download"[^>]*disabled/); });
  it('wide designs two across, square three, stories four; with AI each row holds two', () => { expect([columnsFor(16 / 9, false), columnsFor(1, false), columnsFor(0.8, false), columnsFor(9 / 16, false)]).toEqual([2, 3, 3, 4]); expect([columnsFor(16 / 9, true), columnsFor(1, true)]).toEqual([1, 2]); });
  it('safe, different file names that keep Arabic', () => { expect(fileNames(['A/B', 'A:B', 'هل عادت الفضة؟'])).toEqual(['A B.png', 'A B 2.png', 'هل عادت الفضة؟.png']); expect(fileNames(['...'])).toEqual(['design.png']); expect(saveName('x'.repeat(200))).toHaveLength(120); });
});
