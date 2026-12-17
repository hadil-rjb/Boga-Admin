import { describe, it, expect } from 'vitest';
import fixture from './fixtures/thumbnails.json';
import { candidates, fieldsOf, withFields, transfer, problems, lacking, layoutsIn, buildPage, createRun, createSlots, rescale, freeSpots } from './layouts.js';

const SIZE = [1280, 720], by = (ls, id) => ls.find((l) => l.id === id);
/** One line per 10 characters, whatever the size: the text decides its height */
const lines = (l) => String(l.text).split('\n').reduce((n, p) => n + Math.max(1, Math.ceil(p.length / 10)), 0) * l.size * (l.lh || 1.2);
const CARD = [
  { id: 'bg', type: 'image', name: 'image 7', x: 0, y: 0, w: 1280, h: 720, fill: 'url(/old.jpg) center/cover no-repeat' },
  { id: 'box', type: 'rect', name: 'Card', x: 60, y: 120, w: 600, h: 300, fill: '#ffffff' },
  { id: 't', type: 'text', name: 'Headline', x: 90, y: 220, w: 540, h: 120, text: 'two lines here!!', size: 50, lh: 1.2 },
  { id: 's', type: 'text', name: 'Summary', x: 90, y: 350, w: 540, h: 24, text: 'one line', size: 20, lh: 1.2 },
  { id: 'logo', type: 'image', name: 'Logo', x: 1150, y: 30, w: 90, h: 40, fill: 'url(/logo.png) center/contain no-repeat' },
  { id: 'photo', type: 'image', name: 'Photo', x: 760, y: 200, w: 400, h: 300, r: 24, fill: 'url(/p.jpg) center/cover no-repeat' },
];
const F = [{ name: 'Title', kind: 'text', layer: 't', box: 'box' }, { name: 'Summary', kind: 'text', layer: 's', box: 'box' }, { name: 'Background', kind: 'ai', layer: 'bg', box: null }, { name: 'Photo', kind: 'own', layer: 'photo', box: null }];
const V = { bg: '#000', layers: withFields(CARD, F) };
const make = (values, pictures = {}, v = V, m = lines) => buildPage(v, { values, pictures }, m, SIZE);

describe('fields', () => {
  it('are marked on the layers and read back, the biggest text first', () => {
    expect(fieldsOf(V.layers)).toEqual(F); expect(fieldsOf(CARD)).toEqual([]);
    expect(fieldsOf(withFields(V.layers, F.slice(0, 1)))).toEqual(F.slice(0, 1));
  });
  it('suggests the headline and the background, not the logo, a name tag or a web address', () => {
    const c = candidates([...CARD, { id: 'tag', type: 'text', x: 90, y: 140, w: 200, h: 30, text: 'Hani Abuagla', size: 20 }, { id: 'web', type: 'text', x: 90, y: 680, w: 400, h: 20, text: 'www.a-very-long-address.com', size: 14 }], SIZE), on = c.filter((x) => x.on);
    expect(on.map((x) => [x.layer, x.name, x.kind, x.box])).toEqual([['t', 'Title', 'text', 'box'], ['bg', 'Background', 'ai', null]]);
    expect(c.map((x) => x.layer).sort()).toEqual(['bg', 'logo', 'photo', 's', 't', 'tag', 'web']);
  });
  it('suggests a long second text, named after its layer unless that is its own words', () => {
    const c = (name) => candidates(CARD.map((l) => (l.id === 's' ? { ...l, name, text: 'A long summary of the news of the week' } : l)), SIZE).find((x) => x.layer === 's');
    expect(c('Summary')).toMatchObject({ on: true, name: 'Summary' }); expect(c('A long summary of the')).toMatchObject({ name: 'Subtitle' }); expect(c('Text')).toMatchObject({ name: 'Subtitle' });
  });
  it('leaves a disclaimer alone, and a layer named after old words takes a plain name', () => {
    const c = (name) => candidates(CARD.map((l) => (l.id === 's' ? { ...l, name, text: 'Trading involves risk and may not suit every investor' } : l)), SIZE).find((x) => x.layer === 's'); expect(c('Risk disclaimer').on).toBe(false); expect(c('Muhammad Kaleem')).toMatchObject({ on: true, name: 'Subtitle' }); expect(c('Subline').name).toBe('Subline');
  });
  it('names a text by its place: above the title, under it, in a button, or long', () => {
    const t = (id, y, text, o) => ({ id, type: 'text', name: 'Text', x: 90, y, w: 400, h: 24, text, size: 20, ...o }), L = [CARD[0], { ...CARD[2], y: 200 }, t('up', 150, 'How do you decide today?'), t('sub', 340, 'A short line under it'), { id: 'b', type: 'rect', x: 80, y: 400, w: 200, h: 50, fill: '#d00' }, t('go', 412, 'Read more', { x: 90, w: 180 }), t('long', 480, 'x '.repeat(80))], n = Object.fromEntries(candidates(L, SIZE).map((c) => [c.layer, c.name]));
    expect(n).toMatchObject({ t: 'Title', up: 'Intro', sub: 'Subtitle', go: 'Button', long: 'Body' });
  });
  it('a textured or rendered background is not suggested, nor very small print', () => {
    const on = (o) => candidates(CARD.map((l) => (l.id === 'bg' ? { ...l, ...o } : l)), SIZE).find((c) => c.layer === 'bg').on; expect(on({})).toBe(true); expect(on({ name: 'BG 6' })).toBe(false); expect(on({ fill: 'url(/x.webp) center/100% 100% no-repeat' })).toBe(false);
    expect(candidates([...CARD, { id: 'tiny', type: 'text', name: 'Text', x: 90, y: 690, w: 400, h: 12, text: 'Trading carries a high level of danger for everyone', size: 10 }], SIZE).find((c) => c.layer === 'tiny').on).toBe(false);
  });
  it('a saved layout shows its own choices again', () => expect(candidates(V.layers, SIZE).filter((x) => x.on).map((x) => x.name)).toEqual(['Title', 'Summary', 'Background', 'Photo']));
  it('says what stops a layout', () => {
    const t = (name) => ({ name, kind: 'text', layer: name });
    expect(problems(F)).toEqual([]); expect(problems([])[0]).toMatch(/at least one text/); expect(problems([F[2]])[0]).toMatch(/at least one text/);
    expect(problems([t('A'), t('a ')])[0]).toMatch(/Two fields/); expect(problems([t(' ')])[0]).toMatch(/needs a name/);
    expect(problems([t('A'), F[2], { ...F[3], kind: 'ai' }])[0]).toMatch(/Only one picture/); expect(problems([...'ABCDEFGHI'].map(t))[0]).toMatch(/8 texts/);
    expect(problems([t('Version')])[0]).toMatch(/Version/);
  });
  it('marks the same parts in another version, by layer name, then by place in the order', () => {
    const other = CARD.map((l) => ({ ...l, id: l.id + '2', ...(l.id === 't' ? { name: 'العنوان' } : {}) }));
    expect(fieldsOf(transfer(V.layers, other)).map((f) => [f.name, f.layer, f.box])).toEqual([['Title', 't2', 'box2'], ['Summary', 's2', 'box2'], ['Background', 'bg2', null], ['Photo', 'photo2', null]]);
    expect(fieldsOf(transfer(V.layers, other.filter((l) => l.id !== 'photo2' && l.id !== 'logo2'))).map((f) => f.name)).toEqual(['Title', 'Summary', 'Background']);
  });
});

describe('the layouts of a brand', () => {
  const old = (id, name) => ({ id, name, category: 'Thumbnails', ratio: '1280x720', bg: '#000000', layers: fixture.layout.layers });
  it('thumbnail layouts made before are one layout, a version per presenter', () => {
    const [x, ...more] = layoutsIn({ templates: [old('1', 'Hani'), old('2', 'Milad')] }); expect(more).toEqual([]);
    expect(x).toMatchObject({ name: 'Thumbnails', versions: [{ id: '1:', name: 'Hani', tid: '1' }, { id: '2:', name: 'Milad', tid: '2' }] }); expect(x.fields.map((f) => [f.name, f.kind])).toEqual([['Title', 'text'], ['Background', 'ai']]);
  });
  it('a template with fields is a layout with its versions; live and plain templates are not', () => {
    const t = { id: 'a', name: 'News', ratio: '1:1', layers: V.layers, versions: [{ id: 'v1', name: 'Dark', layers: withFields(CARD, F.slice(0, 1)) }, { id: 'v2', name: 'Plain', layers: CARD }] };
    const l = layoutsIn({ templates: [t, { ...t, id: 'b', live: {} }, { id: 'c', name: 'x', ratio: '1:1', layers: CARD }] }); expect(l).toHaveLength(1);
    expect(l[0].versions.map((v) => [v.id, v.name, v.ratio])).toEqual([['a:', 'Original', '1:1'], ['a:v1', 'Dark', '1:1']]); expect(layoutsIn({ templates: [{ ...t, layers: V.layers.map((x, i) => (i ? x : { ...x, fvn: 'Hani' })) }] })[0].versions[0].name).toBe('Hani'); expect(lacking(l[0], l[0].versions[1])).toEqual(['Summary', 'Background', 'Photo']);
    expect(layoutsIn({})).toEqual([]);
  });
});

describe('a page from a row', () => {
  it('gives thumbnails made before exactly as they were', () => {
    const m = (l) => Math.max(1, Math.ceil((String(l.text).length * l.size * 0.45) / l.w)) * l.size * (l.lh || 1.2);
    fixture.cases.forEach((c) => { const r = buildPage(fixture.layout, { values: { Title: c.title }, pictures: { Background: c.url } }, m, SIZE); expect(r.page).toEqual(c.page); expect(r.long.length === 0).toBe(c.ok); });
  });
  it('a longer title grows its card and moves what is under it in the card, nothing else', () => {
    const { page: p, long } = make({ Title: 'three lines of text here', Summary: 'one line' });
    expect(long).toEqual([]); expect(by(p.layers, 't')).toMatchObject({ y: 220, h: 180, size: 50 }); expect(by(p.layers, 's').y).toBe(410); expect(by(p.layers, 'box').h).toBe(360); expect(by(p.layers, 'photo')).toEqual(by(V.layers, 'photo'));
  });
  it('a shorter one brings them closer', () => { const { page: p } = make({ Title: 'short', Summary: 'one line' }); expect(by(p.layers, 's').y).toBe(290); expect(by(p.layers, 'box').h).toBe(240); });
  it('two texts that grow add up', () => { const { page: p } = make({ Title: 'three lines of text here', Summary: 'now on two lines' }); expect(by(p.layers, 'box').h).toBe(384); });
  it('an empty text is hidden and its card closes the gap', () => {
    const { page: p } = make({ Title: 'two lines here!!', Summary: '' }); expect(by(p.layers, 's').hidden).toBe(true); expect(by(p.layers, 'box').h).toBe(266); // 24 of text, 10 of gap
    const q = make({ Title: '', Summary: 'one line' }).page; expect(by(q.layers, 's').y).toBe(220); expect(by(q.layers, 'box').h).toBe(170);
  });
  const alone = (t) => ({ bg: '#000', layers: withFields([CARD[0], { ...CARD[2], ...t }], [{ ...F[0], box: null }]) });
  it('a text on its own keeps the lines it was designed with', () => {
    const fit = (l) => Math.ceil((String(l.text).length * l.size) / 500) * l.size * 1.2; // smaller type holds more
    const r = make({ Title: 'x'.repeat(24) }, {}, alone(), fit); expect(r.long).toEqual([]); expect(by(r.page.layers, 't').size).toBe(41);
    const s = make({ Title: 'x'.repeat(90) }, {}, alone(), fit); expect(s.long).toEqual(['Title']); expect(by(s.page.layers, 't').size).toBe(35);
  });
  it('a one-line text takes the free room beside it before it shrinks', () => {
    const wide = (l) => Math.ceil((String(l.text).length * l.size * 0.5) / l.w) * l.size * 1.2, one = alone({ w: 100, h: 60, text: 'Gold' });
    const r = make({ Title: 'Silver hits a record' }, {}, one, wide); expect(by(r.page.layers, 't')).toMatchObject({ size: 50, h: 60, x: 90 }); expect(by(r.page.layers, 't').w).toBeGreaterThanOrEqual(500);
    const right = make({ Title: 'Silver hits a record' }, {}, alone({ x: 1100, w: 100, h: 60, text: 'Gold', align: 'right' }), wide), t = by(right.page.layers, 't'); expect(t.x + t.w).toBe(1200); expect(t.size).toBe(50);
  });
  it('that room stops at the next picture', () => {
    const wide = (l) => Math.ceil((String(l.text).length * l.size * 0.5) / l.w) * l.size * 1.2, v = { bg: '#000', layers: withFields([CARD[0], { ...CARD[2], w: 100, h: 60, text: 'Gold' }, { ...CARD[5], x: 300 }], [{ ...F[0], box: null }]) };
    const t = by(make({ Title: 'Silver hits a record' }, {}, v, wide).page.layers, 't'); expect(t.x + t.w).toBeLessThanOrEqual(300);
  });
  it('says which text leaves the page', () => {
    const low = { bg: '#000', layers: withFields(CARD.map((l) => (['box', 't', 's'].includes(l.id) ? { ...l, y: l.y + 270 } : l)), F) };
    expect(make({ Title: 'three lines of text here', Summary: 'one line' }, {}, low).long).toEqual(['Title']);
  });
  it('a picture keeps its place and corners; one that covered the page covers it again; a fitted one stays fitted', () => {
    const { page: p } = make({ Title: 'two lines here!!' }, { Photo: '/n.png', Background: '/b.png' });
    expect(by(p.layers, 'photo')).toMatchObject({ x: 760, y: 200, w: 400, h: 300, r: 24, fill: 'url(/n.png) center/cover no-repeat' }); expect(by(p.layers, 'bg')).toMatchObject({ x: 0, w: 1280, fill: 'url(/b.png) center/cover no-repeat' });
    const v = { bg: '#000', layers: withFields(CARD, [F[0], { name: 'Logo', kind: 'own', layer: 'logo', box: null }]) }; expect(by(make({}, { Logo: '/l.png' }, v).page.layers, 'logo').fill).toBe('url(/l.png) center/contain no-repeat');
  });
  it('a text not given keeps the layout’s words, an unknown field is ignored, the layout is never changed', () => {
    const was = JSON.stringify(V), { page: p } = make({ Nope: 'x' }); expect(by(p.layers, 't').text).toBe('two lines here!!'); expect(JSON.stringify(V)).toBe(was);
  });
  it('new words drop the old mixed styles and turn right to left when they are Arabic', () => {
    const v = { bg: '#000', layers: V.layers.map((l) => (l.id === 't' ? { ...l, runs: [1], rt: 'x' } : l)) }, t = by(make({ Title: 'هل عادت' }, {}, v).page.layers, 't');
    expect(t).toMatchObject({ dir: 'rtl' }); expect(t.runs).toBeUndefined(); expect(t.rt).toBeUndefined();
  });
});

describe('texts that share a box', () => {
  const T = (id, x, y, w, text, more = {}) => ({ id, type: 'text', name: id, x, y, w, h: 24, text, size: 20, lh: 1.2, ...more }), R = (id, x, y, w, h) => ({ id, type: 'rect', name: id, x, y, w, h, fill: '#fff' });
  const row = [CARD[0], R('box', 60, 100, 600, 200), T('l', 80, 140, 200, 'left one'), T('r', 400, 140, 200, 'right one'), T('foot', 80, 230, 300, 'footer')], ff = (n, b = 'box') => ({ name: n, kind: 'text', layer: n, box: b });
  const build = (ls, fs, values) => buildPage({ bg: '#000', layers: withFields(ls, fs) }, { values }, lines, SIZE), at = (r, id) => by(r.page.layers, id);
  it('side by side, the longer one counts, once', () => {
    const r = build(row, [ff('l'), ff('r')], { l: 'on two lines now', r: 'on two lines too' }); expect(at(r, 'box').h).toBe(224); expect(at(r, 'foot').y).toBe(254); expect(at(r, 'r').y).toBe(140);
    const one = build(row, [ff('l'), ff('r')], { l: 'on two lines now', r: 'short' }); expect(at(one, 'box').h).toBe(224);
  });
  it('one of two emptied moves nothing; both emptied, the footer takes their place', () => {
    const r = build(row, [ff('l'), ff('r')], { l: '', r: 'right one' }); expect(at(r, 'foot').y).toBe(230); expect(at(r, 'box').h).toBe(200);
    const none = build(row, [ff('l'), ff('r')], { l: '', r: '' }); expect(at(none, 'foot').y).toBe(140); expect(at(none, 'box').h).toBe(110);
  });
  it('a box with nothing left in it goes', () => expect(at(build([CARD[0], R('box', 60, 100, 600, 200), T('l', 80, 140, 200, 'x y')], [ff('l')], { l: '' }), 'box').hidden).toBe(true));
  it('a box inside a box pushes what is under it and the box around', () => {
    const r = build([CARD[0], R('outer', 40, 80, 700, 400), R('box', 60, 100, 600, 100), T('l', 80, 130, 200, 'left one'), T('under', 80, 230, 300, 'below')], [ff('l')], { l: 'on two lines now' });
    expect(at(r, 'box').h).toBe(124); expect(at(r, 'under').y).toBe(254); expect(at(r, 'outer').h).toBe(424);
  });
  it('a picture beside the texts does not hold them back', () => {
    const r = build([...row.slice(0, 3), { ...T('foot', 80, 180, 200, 'footer') }, { ...CARD[5], id: 'pic', x: 450, y: 120, w: 180, h: 160 }], [ff('l')], { l: 'on two lines now' }); expect(at(r, 'foot').y).toBe(204); expect(at(r, 'pic').y).toBe(120);
  });
  it('in an auto layout without a box, a text keeps its lines', () => {
    const r = build([CARD[0], { id: 'fr', type: 'frame', x: 60, y: 100, w: 600, h: 24, fill: 'transparent', al: { d: 'v', hh: true } }, T('l', 80, 100, 200, 'two lines here!!', { h: 48, pid: 'fr' })], [ff('l', null)], { l: 'three lines of text here' }); expect(r.long).toEqual(['l']);
  });
});

describe('designs as they really are', () => {
  it('a glass box made of several layers, a picture among them, grows as one', () => {
    const glass = [{ id: 'g1', type: 'path', x: 60, y: 120, w: 600, h: 300, fill: '#fff' }, { id: 'g2', type: 'image', x: 60, y: 120, w: 600, h: 299, fill: 'url(/grain.webp) center/cover no-repeat' }, { id: 'g3', type: 'path', x: 62, y: 122, w: 597, h: 297, fill: 'linear-gradient(1deg, #fff, #000)' }];
    const r = make({ Title: 'three lines of text here', Summary: 'one line' }, {}, { bg: '#000', layers: [V.layers[0], ...glass, ...V.layers.slice(1)] }); expect(['box', 'g1', 'g2', 'g3'].map((x) => by(r.page.layers, x).h)).toEqual([360, 360, 359, 357]);
  });
  const post = { bg: '#000', layers: withFields([{ ...CARD[0] }, { id: 'hl', type: 'rect', x: 84, y: 152, w: 320, h: 60, fill: 'rgba(253,13,47,.42)' }, { ...CARD[2], y: 100, h: 120, text: 'two lines here!!' }, { ...CARD[3], y: 250 }, { id: 'btn', type: 'rect', x: 90, y: 300, w: 200, h: 50, fill: '#d00' }, { id: 'foot', type: 'text', x: 90, y: 660, w: 200, h: 24, text: 'uxboga.com', size: 20, lh: 1.2 }], [{ ...F[0], box: null }]) };
  it('a shorter title on its own brings the texts and button under it closer, not the footer', () => {
    const p = make({ Title: 'short' }, {}, post).page.layers; expect([by(p, 's').y, by(p, 'btn').y, by(p, 'foot').y]).toEqual([190, 240, 660]);
  });
  it('a picture under the title stays, and so does what is below it', () => {
    const v = { ...post, layers: [...post.layers.filter((l) => l.id !== 'btn'), { id: 'shot', type: 'image', x: 200, y: 290, w: 700, h: 300, fill: 'url(/g.png) center/cover no-repeat' }, { id: 'logo2', type: 'rect', x: 90, y: 600, w: 50, h: 40, fill: '#fff' }] }, p = make({ Title: 'short' }, {}, v).page.layers; expect([by(p, 's').y, by(p, 'shot').y, by(p, 'logo2').y]).toEqual([190, 290, 600]);
  });
  it('the highlight behind a line follows the last line and its width', () => {
    const at = (text) => by(buildPage(post, { values: { Title: text } }, lines, SIZE, undefined, { lastLine: () => 200 }).page.layers, 'hl'); expect(at('short')).toMatchObject({ x: 84, y: 92, w: 212, h: 60 }); expect(at('two lines too')).toMatchObject({ y: 152, w: 212 });
    expect(by(make({ Title: '' }, {}, post).page.layers, 'hl').hidden).toBe(true);
  });
  it('the highlight keeps its width when nothing can measure the line', () => expect(by(make({ Title: 'short' }, {}, post).page.layers, 'hl').w).toBe(320));
});

describe('versions with fields of their own', () => {
  const t = { id: 'a', name: 'News', ratio: '1:1', layers: withFields(CARD, F.slice(0, 1)), versions: [{ id: 'v1', name: 'Q', layers: withFields(CARD, [F[0], { ...F[1], name: 'Quote' }]) }] };
  it('every field of every version has its column', () => expect(layoutsIn({ templates: [t] })[0].fields.map((f) => f.name)).toEqual(['Title', 'Quote']));
  it('two layers of one name are one column, with the same words', () => {
    const two = withFields(CARD, F.slice(0, 1)).map((l) => (l.id === 's' ? { ...l, fld: 'Title', fk: 'text' } : l)); expect(layoutsIn({ templates: [{ ...t, layers: two, versions: [] }] })[0].fields).toHaveLength(1);
    const p = make({ Title: 'Same' }, {}, { bg: '#000', layers: two }).page; expect([by(p.layers, 't').text, by(p.layers, 's').text]).toEqual(['Same', 'Same']);
  });
  it('a version’s own name stays apart from how it is shown', () => expect(layoutsIn({ templates: [{ id: 'h', name: 'Hani', category: 'Thumbnails', ratio: '1280x720', layers: V.layers, versions: [{ id: 'v', name: 'Blue', layers: V.layers }] }] })[0].versions.map((v) => [v.name, v.raw])).toEqual([['Hani', 'Hani'], ['Hani · Blue', 'Blue']]));
});

describe('Arabic words in a layout designed in English', () => {
  const t = (o, text, v = V) => by(buildPage({ ...v, layers: v.layers.map((l) => (l.id === 't' ? { ...l, font: 'Inter', ...o } : l)) }, { values: { Title: text } }, lines, SIZE, undefined, { arabicFont: 'Tajawal' }).page.layers, 't');
  it('read from the right, in the brand’s Arabic font', () => {
    expect(t({}, 'النفط')).toMatchObject({ align: 'right', font: 'Tajawal', dir: 'rtl' }); expect(t({ align: 'center' }, 'النفط')).toMatchObject({ align: 'center', font: 'Tajawal' }); expect(t({}, 'Oil').font).toBe('Inter');
  });
  it('a layout already in Arabic keeps its own font and side', () => expect(t({ text: 'هل عادت', align: 'left', font: 'Cairo' }, 'النفط')).toMatchObject({ align: 'left', font: 'Cairo' }));
});

describe('where a background can be seen', () => {
  const v = (...l) => ({ layers: [CARD[0], ...l] }), glass = { ...CARD[1], x: 53, y: 118, w: 601, h: 412, bbl: 12 }, man = { ...CARD[5], x: 600, y: 60, w: 680, h: 660 };
  it('a thumbnail: under and over the text box, not behind the presenter', () => { const s = freeSpots(v(glass, man), SIZE); expect(s[0]).toBe('bottom left'); expect(s.some((x) => /right/.test(x))).toBe(false); });
  it('a story with its words at the bottom: the top', () => { const s = freeSpots(v({ ...CARD[1], x: 0, y: 420, w: 1280, h: 300 }), SIZE); expect(s.length).toBeGreaterThan(0); expect(s.every((x) => !/bottom/.test(x))).toBe(true); });
  it('three places at most, and all of it free gives none', () => { expect(freeSpots(v({ ...CARD[1], x: 500, y: 300, w: 250, h: 120 }), SIZE).length).toBeLessThanOrEqual(3); expect(freeSpots(v(), SIZE)).toEqual([]); });
});

describe('layouts as Figma makes them', () => {
  const al = (box, more = []) => ({ bg: '#000', layers: withFields([...CARD.map((l) => (l.id === 'box' ? { ...l, type: 'frame', ...box } : ['t', 's'].includes(l.id) ? { ...l, pid: 'box' } : l)), ...more], F) });
  it('forgets the boxes the engine remembered, so nothing is moved twice', () => expect(by(make({}, {}, { bg: '#000', layers: [...V.layers, { id: 'g', type: 'group', x: 1, y: 1, w: 2, h: 2, _x: 1, _y: 2, _w: 3, _h: 4 }] }).page.layers, 'g')).toEqual({ id: 'g', type: 'group', x: 1, y: 1, w: 2, h: 2 }));
  it('an auto layout card hugs its texts; the engine moves them; it is checked once sized', () => {
    const sized = (h) => buildPage(al({ al: { d: 'v', hh: false } }), { values: { Title: 'three lines of text here', Summary: '' }, pictures: {} }, lines, SIZE, (pg) => { const b = by(pg.layers, 'box'); if (b.al.hh) b.h = h; });
    expect(by(sized(240).page.layers, 'box')).toMatchObject({ h: 240, al: { hh: true } }); expect(by(sized(240).page.layers, 's')).toMatchObject({ y: 350, hidden: true }); expect(sized(240).long).toEqual([]); expect(sized(700).long).toEqual(['Title']);
  });
  it('a title centred or at the bottom of its text box stays where it is drawn', () => {
    const at = (va) => by(make({ Title: 'two lines here!!' }, {}, { bg: '#000', layers: V.layers.map((l) => (l.id === 't' ? { ...l, y: 190, h: 150, va } : l)) }).page.layers, 't').y;
    expect(at('middle')).toBe(205); expect(at('bottom')).toBe(220); expect(at(undefined)).toBe(190);
  });
  it('rescales what a resized page leaves out: mixed text sizes and cropped pictures', () => {
    const [x] = rescale([{ id: 'a', _x: 1, _w: 2, runs: [{ s: 0, e: 2, size: 60, ls: 3 }], fill: 'url(/a-30px.png) -150px 0px/1500.5px 900px no-repeat' }], 2 / 3);
    expect(x).toEqual({ id: 'a', runs: [{ s: 0, e: 2, size: 40, ls: 2 }], fill: 'url(/a-30px.png) -100px 0px/1000.33px 600px no-repeat' });
  });
});

/** makePicture under the test's control: calls[i].ok(url) / .no(message) */
function rig(n = 5, scenes, more = {}) {
  const calls = [], asked = []; let now = 0, most = 0;
  const run = createRun({
    rows: Array.from({ length: n }, (_, i) => ({ values: { Title: 'T' + i }, version: 'hani' })), options: 2, onChange() {}, ...more,
    scenes: scenes || (async (titles, avoid) => { asked.push({ titles, avoid }); return titles.map((t) => [`${t} A${asked.length}`, `${t} B${asked.length}`]); }),
    makePicture: (prompt) => { now++; most = Math.max(most, now); return new Promise((ok, no) => calls.push({ prompt, ok: (u) => { now--; ok({ url: u }); }, no: (m) => { now--; no(new Error(m)); } })); },
  });
  return { run, calls, asked, most: () => most };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('a run', () => {
  it('makes every option A before any B, 3 at once at most', async () => {
    const x = rig(5); x.run.start(); await tick();
    expect(x.calls).toHaveLength(3);
    for (let i = 0; i < 10; i++) { x.calls[i].ok('/' + i); await tick(); }
    expect(x.calls.slice(0, 5).every((c) => / A1$/.test(c.prompt))).toBe(true); expect(x.calls).toHaveLength(10); expect(x.most()).toBe(3);
    expect(x.run.items.every((it) => it.options.every((o) => o.state === 'done'))).toBe(true);
  });
  it('at the hourly limit, the first titles have a thumbnail and the others say why', async () => {
    const x = rig(5); x.run.start(); await tick();
    for (let i = 0; i < 10; i++) { if (i < 3) x.calls[i].ok('/' + i); else x.calls[i].no('You reached the limit'); await tick(); }
    expect(x.run.items.map((it) => it.options[0].state)).toEqual(['done', 'done', 'done', 'error', 'error']);
    expect(x.run.items[4].options[0].error).toBe('You reached the limit');
    const other = JSON.stringify(x.run.items[3]); x.run.retry(x.run.items[4].id, 0); await tick(); x.calls[10].ok('/again'); await tick();
    expect(x.run.items[4].options[0]).toMatchObject({ state: 'done', url: '/again' }); expect(JSON.stringify(x.run.items[3])).toBe(other);
    expect(x.calls[10].prompt).toBe('T4 A1'); // the same scene: it was never drawn
  });
  it('a picture lands on a title changed meanwhile', async () => {
    const x = rig(1); x.run.start(); await tick(); x.run.set(x.run.items[0].id, { values: { Title: 'New' }, version: 'milad' }); x.calls[0].ok('/a'); await tick();
    expect(x.run.items[0]).toMatchObject({ values: { Title: 'New' }, version: 'milad' }); expect(x.run.items[0].options[0].url).toBe('/a');
  });
  it('scenes that fail can be asked again for one title', async () => {
    let fail = true; const x = rig(2, async (t) => { if (fail) throw new Error('No AI key'); return t.map((y) => [y + ' A', y + ' B']); });
    x.run.start(); await tick(); expect(x.run.items.every((it) => it.options.every((o) => o.state === 'error' && o.error === 'No AI key'))).toBe(true);
    fail = false; x.run.retry(x.run.items[1].id, 1); await tick(); expect(x.calls[0].prompt).toBe('T1 B');
  });
  it('a new background avoids the old scenes and keeps the old picture until it is ready', async () => {
    const x = rig(1); x.run.start(); await tick(); x.calls[0].ok('/a'); x.calls[1].ok('/b'); await tick();
    const it0 = x.run.items[0]; x.run.retry(it0.id, 0); await tick();
    expect(x.asked[1]).toEqual({ titles: ['T0'], avoid: ['T0 A1', 'T0 B1'] }); expect(it0.options[0].url).toBe('/a');
    x.calls[2].no('Busy'); await tick(); expect(it0.options[0]).toMatchObject({ state: 'done', url: '/a', error: 'Busy' });
  });
  it('an uploaded picture wins over one still being made', async () => {
    const x = rig(1); x.run.start(); await tick(); x.run.setPicture(x.run.items[0].id, 0, '/mine'); x.calls[0].ok('/ai'); await tick();
    expect(x.run.items[0].options[0]).toMatchObject({ state: 'done', url: '/mine' });
  });
  it('picks B only when A failed, and never after the person picked', async () => {
    const a = rig(1); a.run.start(); await tick(); a.calls[1].ok('/b'); await tick(); expect(a.run.items[0].pick).toBe(0); a.calls[0].no('x'); await tick(); expect(a.run.items[0].pick).toBe(1);
    const b = rig(1); b.run.start(); await tick(); b.run.set(b.run.items[0].id, { pick: 0 }); b.calls[0].no('x'); b.calls[1].ok('/b'); await tick(); expect(b.run.items[0].pick).toBe(0);
  });
  it('both options of a changed title get scenes for the new title', async () => {
    const x = rig(1); x.run.start(); await tick(); x.calls[0].no('x'); x.calls[1].no('x'); await tick();
    const id = x.run.items[0].id; x.run.set(id, { values: { Title: 'New' } }); x.run.retry(id, 0); await tick(); x.run.retry(id, 1); await tick();
    expect(x.calls.slice(2).map((c) => c.prompt.split(' ')[0])).toEqual(['New', 'New']);
  });
  it('stop asks for no more pictures', async () => {
    const x = rig(5); x.run.start(); await tick(); x.run.stop(); x.calls[0].ok('/0'); await tick(); expect(x.calls).toHaveLength(3);
  });
  it('a layout without an AI picture is ready at once and asks for nothing', async () => {
    const x = rig(3, undefined, { options: 1, ai: false }); x.run.start(); await tick();
    expect(x.run.items.map((it) => it.options)).toEqual([0, 1, 2].map(() => [{ state: 'done', url: null, error: '' }])); expect(x.calls).toHaveLength(0); expect(x.asked).toHaveLength(0);
  });
  it('two runs share the same 3 places', async () => {
    const slots = createSlots(3), a = rig(4, undefined, { slots }), b = rig(4, undefined, { slots }); a.run.start(); b.run.start(); await tick();
    expect(a.calls.length + b.calls.length).toBe(3); a.run.stop(); a.calls.forEach((c, i) => c.ok('/' + i)); await tick(); expect(b.calls.length).toBe(3);
  });
  it('changing one field keeps the others, and scenes are asked with all the words', async () => {
    const x = rig(1, undefined, { rows: [{ values: { Title: 'Gold', Sub: 'Weekly' }, version: 'a' }] }); x.run.start(); await tick(); expect(x.asked[0].titles).toEqual(['Gold. Weekly']);
    x.run.set(x.run.items[0].id, { values: { Sub: 'Daily' } }); expect(x.run.items[0].values).toEqual({ Title: 'Gold', Sub: 'Daily' });
  });
  it('keeps a person’s own picture for a field', async () => {
    const x = rig(1, undefined, { ai: false, options: 1 }); x.run.setOwn(x.run.items[0].id, 'Photo', '/p.png'); expect(x.run.items[0].own).toEqual({ Photo: '/p.png' });
  });
  it('a row whose version has no AI picture asks for none', async () => {
    const x = rig(0, undefined, { rows: [{ values: { Title: 'A' }, version: 'a', ai: false }, { values: { Title: 'B' }, version: 'b' }] }); x.run.start(); await tick();
    expect(x.asked[0].titles).toEqual(['B']); expect(x.calls).toHaveLength(2); expect(x.run.items[0].options[0].state).toBe('done');
  });
  it('renames a field in every row', () => { const x = rig(2, undefined, { ai: false, options: 1 }); x.run.rename(new Map([['Title', 'Headline']])); expect(x.run.items.map((i) => i.values)).toEqual([{ Headline: 'T0' }, { Headline: 'T1' }]); });
  it('a screen that fails to draw does not keep a place', async () => {
    let bad = false; const slots = createSlots(1), x = rig(1, undefined, { slots, options: 1, onChange: () => { if (bad) throw new Error('draw'); } }); x.run.start(); await tick(); bad = true; x.calls[0].ok('/a'); await tick(); expect(slots.take()).toBe(true);
  });
});
