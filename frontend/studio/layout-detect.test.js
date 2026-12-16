import { describe, it, expect } from 'vitest';
import { detectLayouts } from './layout-detect.js';
import { fieldsOf } from './layouts.js';

let n = 0; const id = () => 'l' + ++n;
const T = (name, x, y, w, h, text, size, o = {}) => ({ id: id(), type: 'text', name, x, y, w, h, text, size, lh: 1.1, color: '#fff', ...o }), R = (name, x, y, w, h, fill, o = {}) => ({ id: id(), type: 'rect', name, x, y, w, h, fill, ...o }), I = (name, x, y, w, h, url) => ({ id: id(), type: 'image', name, x, y, w, h, fill: `url(${url}) center/cover no-repeat` });
/** The shapes of the brand's real designs */
const thumb = (title, who = 'Hani Abuagla', photo = '/hani.webp', bg = '/' + encodeURIComponent(title) + '.jpg') => ({ name: title, ratio: '1280x720', page: { bg: '#000', layers: [R('Background', 0, 0, 1280, 720, '#000000'), I('image 709', -5, -3, 1285, 723, bg), { id: id(), type: 'path', name: 'Vector 1', x: 538, y: 47, w: 910, h: 752, fill: '#1070FF' }, { id: id(), type: 'path', name: 'Vector', x: 53, y: 118, w: 601, h: 412, fill: 'linear-gradient(138.3deg, rgba(40,1,1,.3), #000)' }, R('Rectangle 1', 141, 167, 353, 86, '#FFFFFF'), T(who, 179, 189, 289, 60, who, 50), I('A71V1220-Edit-3', 563, -46, 717, 840, photo), T(title, 55, 291, 543, 220, title, 53)] } });
const astro = (title, sub, o = {}) => ({ name: o.name || title, ratio: '4:5', page: { bg: '#000', layers: [R('Background', 0, 0, 1080, 1350, 'linear-gradient(180deg, #000000 0%, #1b2a3a 50%)'), I('pramod', -325, -240, 1730, 2163, '/astro.png'), R('Shape', 92, 330, 694, 66, 'rgba(253,13,47,0.42)'), T('Text', 100, 150, 880, 251, title, o.size || 76), T('Text', 100, 445, 700, 41, sub, 34), R('Shape', 100, 560, 250, 62, 'linear-gradient(90deg, #D60000 0%, #600 100%)'), T('Text', 100, 577, 250, 29, 'Explore cases', 24), T('Text', 760, 1230, 220, 32, 'uxboga.com', 26), I('Group 32138', 58, 1171, 116, 128, '/logo.png')] } });
const google = { name: '53', ratio: '4:5', page: { bg: '#e00000', layers: [R('Background', 0, 0, 1080, 1350, '#E00000'), T('Title', 90, 220, 880, 280, 'In fintech, search is the first impression', 76), T('Sub', 110, 550, 800, 40, 'Make sure your brand shows up and stands out.', 30), I('google', 240, 680, 840, 670, '/google.png'), I('card', 160, 800, 920, 220, '/card.png'), I('logo', 58, 1180, 120, 120, '/logo2.png')] } };
const news = (title, body, photo, o = {}) => ({ name: 'News', ratio: '9:16', page: { bg: '#000', layers: [R('Background', -420, 420, 1920, 1080, o.light ? '#F4F4F4' : '#000000'), I('BG00 1', -1083, -82, 3589, 2019, '/bg00.png'), R('Rectangle 3', 63, 257, 953, 1266, o.light ? 'linear-gradient(90deg, rgba(0,28,66,.1), #fff)' : 'linear-gradient(90deg, rgba(231,23,1,.1), #000)'), I('image 184', 90, 296, 900, 506, photo), T('This is not', o.ar ? 627 : 63, 1570, 386, 43, o.ar ? 'هذه ليست نصيحة' : 'This is not investment advice', 14), T('neomarkets.ae', o.ar ? 63 : 739, 1577, 277, 45, 'neomarkets.ae', 25), T('Headline', 99, 856, 881, 142, title, 50), T('Body', o.ar ? 178 : 99, 1026, 802, 640, body, 48)] } });
const names = (l) => fieldsOf(l.versions[0].layers).map((f) => `${f.name}:${f.kind}`);

describe('layouts found in several designs', () => {
  it('thumbnails of two presenters are one layout: the title and background change, the presenter is the version', () => {
    const r = detectLayouts([thumb('First title of the week'), thumb('Second one about oil'), thumb('Third, with Milad today', 'Milad Azar', '/milad.webp')]);
    expect(r).toHaveLength(1); expect(names(r[0])).toEqual(['Title:text', 'Background:ai']); expect(r[0].versions.map((v) => v.name)).toEqual(['Hani Abuagla', 'Milad Azar']); expect(r[0].name).toBe('Thumbnail'); expect(r[0].from).toEqual([0, 1, 2]);
    expect(fieldsOf(r[0].versions[1].layers).map((f) => f.name)).toEqual(['Title', 'Background']);
  });
  it('posts with the same picture are one layout, where only the words change; what never changes is left alone', () => {
    const r = detectLayouts([astro('WHICH FESTIVE\nMONEY MOMENT', 'Budgeting, gifting?'), google, astro('NEW YEAR', 'Is your product ready?', { size: 70 }), astro('HAPPY NEW YEAR', 'Here’s to fintech')]);
    expect(r).toHaveLength(2); const a = r.find((l) => l.from.length === 3); expect(names(a)).toEqual(['Title:text', 'Text 2:text']); expect(a.versions).toHaveLength(1); expect(a.from).toEqual([0, 2, 3]); expect(a.name).toBe('Portrait post');
    expect(r.find((l) => l !== a)).toMatchObject({ name: 'In fintech, search is', from: [1] });
  });
  it('a news photo that changes with the story is a field; light and dark, English and Arabic are versions', () => {
    const r = detectLayouts([news('Strait of Hormuz', 'A senior official said so today', '/p1.jpg', { light: true }), news('Strait of Hormuz', 'A senior official said so today', '/p1.jpg'), news('Aussie dollar slides', 'AUD extends its slide', '/p2.jpg'), news('الدولار الأسترالي يتراجع', 'يواصل الزوج تراجعه', '/p2.jpg', { ar: true })]);
    expect(r).toHaveLength(1); expect(names(r[0])).toEqual(['Headline:text', 'Body:text', 'Photo:own'].map((x) => x.replace('Headline', 'Title'))); expect(r[0].versions.map((v) => v.name)).toEqual(['Light', 'Dark', 'Arabic']);
  });
  it('other sizes are other layouts, and a name is never used twice', () => {
    const sq = (d) => ({ ...d, ratio: '1:1' }), r = detectLayouts([astro('One title', 'Sub one'), astro('Two titles', 'Sub two'), sq(astro('One title', 'Sub one')), sq(astro('Two titles', 'Sub two'))], { taken: ['portrait post'] });
    expect(r.map((l) => [l.name, l.ratio])).toEqual([['Portrait post 2', '4:5'], ['Square post', '1:1']]);
  });
  it('one design alone gets the usual suggestion', () => { const r = detectLayouts([thumb('A single title here')]); expect(names(r[0])).toEqual(['Title:text', 'Background:ai']); expect(r[0].versions).toHaveLength(1); });
  it('the same design twice is one layout', () => { const r = detectLayouts([astro('Same title', 'Same words of the subtitle'), astro('Same title', 'Same words of the subtitle')]); expect(r).toHaveLength(1); expect(names(r[0])[0]).toBe('Title:text'); });
  it('the design with the most words in its title is the model', () => { const r = detectLayouts([astro('SHORT', 'a sub'), astro('A MUCH LONGER\nTITLE ON\nTHREE LINES', 'b sub')]); expect(r[0].versions[0].layers.find((l) => l.fld === 'Title').text).toContain('THREE LINES'); });
  it('a design without any text is left out', () => expect(detectLayouts([{ name: 'x', ratio: '1:1', page: { bg: '#000', layers: [R('Background', 0, 0, 1080, 1080, '#000')] } }])).toEqual([]));
  it('a design with a full-page picture and one without are not the same layout', () => {
    const plainRed = astro('A LONGER MESSAGE', 'from us'); plainRed.page.layers = plainRed.page.layers.filter((l) => l.name !== 'pramod'); plainRed.page.layers[0].fill = '#d0021b'; expect(detectLayouts([astro('ONE', 'sub'), astro('TWO', 'sub b'), plainRed]).map((l) => l.from.length)).toEqual([2, 1]);
  });
  it('a version whose layers come in another order has the same parts marked', () => {
    const other = astro('NEW LOOK TITLE', 'New look subtitle'), L = other.page.layers, moved = { ...other, page: { bg: '#000', layers: [...L.slice(0, 3), L[6], L[7], L[4], { ...L[5], fill: '#00ff00' }, L[3], L[8]] } }, r = detectLayouts([astro('ONE TITLE\nOF TWO LINES', 'sub one'), astro('TWO', 'sub two'), moved]);
    expect(r[0].versions).toHaveLength(2); const v = r[0].versions[1].layers; expect(v.filter((l) => l.fld).map((l) => [l.fld, l.text]).sort()).toEqual([['Text 2', 'New look subtitle'], ['Title', 'NEW LOOK TITLE']]);
  });
  it('a file name says nothing: the layout takes the first words of its title', () => {
    const n = (name) => detectLayouts([{ ...google, name }])[0].name; for (const x of ['53', 'Frame 12', 'Screenshot 2026-11-12 at 10.51', 'Untitled design 3']) expect(n(x)).toBe('In fintech, search is'); expect(n('Search campaign')).toBe('Search campaign');
  });
  it('never changes the designs', () => { const d = [thumb('First title of the week'), thumb('Second one about oil')], was = JSON.stringify(d); detectLayouts(d); expect(JSON.stringify(d)).toBe(was); });
});

describe('designs that fit a layout already there', () => {
  const made = () => detectLayouts([thumb('First title of the week'), thumb('Second one about oil')])[0];
  it('the same look is already there; a new presenter is a new version of it', () => {
    const l = { id: 'x', name: 'Thumbnail', ...made() }, r = detectLayouts([thumb('Another title for Hani'), thumb('Now with Milad', 'Milad Azar', '/milad.webp')], { layouts: [l] });
    expect(r).toHaveLength(1); expect(r[0]).toMatchObject({ into: 'x', from: [0, 1], versions: [{ name: 'Milad Azar' }] }); expect(fieldsOf(r[0].versions[0].layers).map((f) => f.name)).toEqual(['Title', 'Background']);
  });
});
