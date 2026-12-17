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
/** A Q&A post in four colours: each colour has its own backdrop pictures, white has none */
const qa = (name, colour, title, intro, outro, o = {}) => { const C = { Blue: ['#163891', '#FFFFFF', ['/b7.webp', '/b8.webp'], 'rgba(255,255,255,0.2)'], Orange: ['#B53E1F', '#1E1E1E', ['/o7.webp', '/o8.webp'], 'rgba(255,255,255,0.2)'], Black: ['#0F0F0F', '#FFFFFF', ['/k6.webp'], 'rgba(27,85,236,0.2)'], White: ['#F3F3F3', '#1E1E1E', [], 'rgba(27,85,236,0.2)'] }[colour], st = (n2, x, y, w, h, u) => ({ ...I(n2, x, y, w, h, u), fill: `url(${u}) center/100% 100% no-repeat` });
  return { name, family: o.family, ratio: o.ratio || '4:5', page: { bg: '#000', layers: [R('Background', 0, 0, 1080, 1350, `radial-gradient(62.5% 51.6% at 50% 50%, ${C[0]} 0%, ${C[0]} 100%)`), ...C[2].map((u, i) => (C[2].length === 1 ? st('BG 6', -2205, -1317, 4070, 4070, u) : i ? st('BG 8', -1821, -547, 2822, 2822, u) : st('BG 7', -178, -740, 3147, 3147, u))), I('image 3', -949, -1075, 2186, 1639, '/wave.jpg'), R('Rectangle 3', 99, 493, 883, 405, `linear-gradient(90deg, ${C[3]} 0%, #0000 100%)`), R('Rectangle 2', 299, 442, 481, 104, 'linear-gradient(90deg, #1B55EC 0%, #163891 100%)'), I('Flare copy 1', 300, 387, 353, 120, '/flare.webp'), T('Q&A', 367, 457, 347, 73, 'Q&A', 50), ...[794, 765, 720, 683].map((x) => ({ id: id(), type: 'path', name: 'Vector', x, y: 224, w: 32, h: 42, fill: C[1] })), T('When to Take Profi', 198, 673, 685, 140, title, o.size || 70, { color: C[1] }), T('How do you decide', 198, 609, 685, 32, intro, 40, { color: C[1] }), T('Add your opinion i', 201, 940, 619, 41, outro, 40, { color: '#FF6A3D' }), st('Group 20', 837, 951, 28, 31, `data:image/png;base64,${colour}`), T('This is not invest', 79, 1244, 386, 43, 'This is not investment advice. Past performance is no guide.', 14), T('neomarkets.ae', 725, 1246, 277, 45, 'neomarkets.ae', 25)] } }; };
const Q = ['When to Take Profits or Cut Losses?', 'How do you decide', 'Add your opinion in the comments'], names = (l) => fieldsOf(l.versions[0].layers).map((f) => `${f.name}:${f.kind}`);

describe('layouts found in several designs', () => {
  it('thumbnails of two presenters are one layout: the title and background change, the presenter is the version', () => {
    const r = detectLayouts([thumb('First title of the week'), thumb('Second one about oil'), thumb('Third, with Milad today', 'Milad Azar', '/milad.webp')]);
    expect(r).toHaveLength(1); expect(names(r[0])).toEqual(['Title:text', 'Background:ai']); expect(r[0].versions.map((v) => v.name)).toEqual(['Hani Abuagla', 'Milad Azar']); expect(r[0].name).toBe('Thumbnail'); expect(r[0].from).toEqual([0, 1, 2]);
    expect(fieldsOf(r[0].versions[1].layers).map((f) => f.name)).toEqual(['Title', 'Background']);
  });
  it('posts with the same picture are one layout, where only the words change; what never changes is left alone', () => {
    const r = detectLayouts([astro('WHICH FESTIVE\nMONEY MOMENT', 'Budgeting, gifting?'), google, astro('NEW YEAR', 'Is your product ready?', { size: 70 }), astro('HAPPY NEW YEAR', 'Here’s to fintech')]);
    expect(r).toHaveLength(2); const a = r.find((l) => l.from.length === 3); expect(names(a)).toEqual(['Title:text', 'Subtitle:text']); expect(a.versions).toHaveLength(1); expect(a.from).toEqual([0, 2, 3]); expect(a.name).toBe('Portrait post');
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
  it('another picture behind and another composition is not the same layout', () => {
    const red = astro('A LONGER MESSAGE', 'from us'), L = red.page.layers.filter((l) => l.name !== 'pramod' && !(l.name === 'Shape' && l.y === 330)); L[0].fill = '#d0021b'; L.push(T('Text', 100, 330, 600, 90, 'UX BOGA', 80)); red.page.layers = L; expect(detectLayouts([astro('ONE', 'sub'), astro('TWO', 'sub b'), red]).map((l) => l.from.length)).toEqual([2, 1]);
  });
  it('a version whose layers come in another order has the same parts marked', () => {
    const other = astro('NEW LOOK TITLE', 'New look subtitle'), L = other.page.layers, moved = { ...other, page: { bg: '#000', layers: [...L.slice(0, 3), L[6], L[7], L[4], { ...L[5], fill: '#00ff00' }, L[3], L[8]] } }, r = detectLayouts([astro('ONE TITLE\nOF TWO LINES', 'sub one'), astro('TWO', 'sub two'), moved]);
    expect(r[0].versions).toHaveLength(2); const v = r[0].versions[1].layers; expect(v.filter((l) => l.fld).map((l) => [l.fld, l.text]).sort()).toEqual([['Subtitle', 'New look subtitle'], ['Title', 'NEW LOOK TITLE']]);
  });
  it('a file name says nothing: the layout takes the first words of its title', () => {
    const n = (name) => detectLayouts([{ ...google, name }])[0].name; for (const x of ['53', 'Frame 12', 'Screenshot 2026-11-12 at 10.51', 'Untitled design 3']) expect(n(x)).toBe('In fintech, search is'); expect(n('Search campaign')).toBe('Search campaign');
  });
  it('never changes the designs', () => { const d = [thumb('First title of the week'), thumb('Second one about oil')], was = JSON.stringify(d); detectLayouts(d); expect(JSON.stringify(d)).toBe(was); });
});

describe('one design in several colours', () => {
  const four = () => [qa('A Q&A post asking our followers: do you…', 'Black', 'Gold or Silver?', 'Which do you prefer trading?', 'Tell us your pick in the comments', { size: 112 }), qa('Q&A 1 · Orange · 4:5', 'Orange', ...Q), qa('Q&A 1 · Black · 4:5', 'Black', ...Q), qa('Q&A 1 · White · 4:5', 'White', ...Q), qa('Q&A 1-Blue', 'Blue', ...Q)];
  it('is one layout, whatever pictures make its background, with the name and colours its designs say', () => {
    const r = detectLayouts(four()); expect(r).toHaveLength(1); expect(r[0].name).toBe('Q&A 1'); expect(r[0].versions.map((v) => v.name).sort()).toEqual(['Black', 'Blue', 'Orange', 'White']);
  });
  it('its three questions change; the colours’ backgrounds, a small icon and the small print don’t', () => expect(names(detectLayouts(four())[0])).toEqual(['Title:text', 'Intro:text', 'Subtitle:text']));
  it('the same words in each colour: still one layout, its background is not a field', () => { const r = detectLayouts(four().slice(1)); expect(r).toHaveLength(1); expect(names(r[0]).some((x) => /:(ai|own)/.test(x))).toBe(false); expect(r[0].versions).toHaveLength(4); });
  it('every version has every field', () => detectLayouts(four())[0].versions.forEach((v) => expect(fieldsOf(v.layers).map((f) => f.name)).toEqual(['Title', 'Intro', 'Subtitle'])));
  it('another size of it carries the size in its name', () => { const st = (c) => qa(`Q&A 1 · ${c} · 9:16`, c, ...Q, { ratio: '9:16' }); expect(detectLayouts([...four(), st('Black'), st('White')]).map((l) => l.name)).toEqual(['Q&A 1', 'Q&A 1 · Story']); });
  it('a copy whose colours are written a little differently is not another version, and a colour gives its name when the design doesn’t', () => {
    const a = qa('Q&A 1', 'Blue', ...Q), b = qa('Q&A', 'Orange', ...Q), c = qa('Q&A 1', 'Blue', ...Q); c.page.layers.find((l) => l.name === 'Background').fill = 'radial-gradient(60% 50% at 50% 50%, #17398A 0%, #12307a 100%)'; const r = detectLayouts([a, b, c]); expect(r).toHaveLength(1); expect(r[0].versions.map((v) => v.name)).toEqual(['Blue', 'Orange']);
  });
  it('the title is found in an Arabic version even when it stands elsewhere, and that version comes after', () => {
    const en = astro('50,000', 'Active traders and counting today'), ar = astro('٥٠ ألف متداول', 'متداول نشط والعدد في ازدياد'), t = ar.page.layers.find((l) => l.y === 150); Object.assign(t, { name: 'عنوان', x: 560, y: 520, w: 420, size: 120 }); const r = detectLayouts([ar, en].map((d) => ({ ...d, family: 'x' })));
    expect(r).toHaveLength(1); expect(r[0].versions.map((v) => v.layers.find((l) => l.fld === 'Title').text)).toEqual(['50,000', '٥٠ ألف متداول']);
  });
  it('a size word that is part of the name stays; page numbers are not versions; field numbers have no gaps', () => {
    const n = (...x) => detectLayouts(x.map((name, i) => ({ ...astro('Title ' + i + ' words here', 'Sub ' + i + ' of it'), name })))[0].name; expect(n('Reel English')).toBe('Reel English'); expect(n('Campaign ideas · 1', 'Campaign ideas · 2')).toBe('Campaign ideas'); expect(n('Launch · Story')).toBe('Launch');
    const two = [astro('One two', 'same words in both'), astro('Three four', 'same words in both')].map((d, i) => { d.page.layers.push(T('Text', 100, 700, 700, 41, 'Changing line ' + i, 34)); return d; }); expect(names(detectLayouts(two)[0])).toEqual(['Title:text', 'Subtitle:text']);
  });
  it('cards of several people under one title: each has a photo to upload, never someone else’s', () => {
    const card = (who, job, u, box) => { const d = astro('LET’S CONNECT', who + ' is ' + job); d.page.layers[1] = { ...I('portrait', ...box, u) }; return d; }, people = (box) => ['Omar', 'Dom', 'Sara'].map((w, i) => card(w, 'a manager in city ' + i, `/${w}.webp`, box));
    expect(names(detectLayouts(people([240, 300, 700, 900]))[0])).toContain('Portrait:own'); expect(names(detectLayouts(people([-60, 300, 1200, 1300]))[0]).some((x) => /:(own|ai)/.test(x))).toBe(true);
  });
  it('English and Arabic are told apart by all their words, even when the title is a number', () => {
    const ar = astro('50,000', 'متداول نشط والعدد في ازدياد كل يوم'); expect(detectLayouts([astro('50,000', 'Active traders and counting every day'), ar].map((d) => ({ ...d, family: 'x' })))[0].versions.map((v) => v.name)).toEqual(['English', 'Arabic']);
    expect(names(detectLayouts([astro('A bold title', 'Active traders and counting every day'), astro('عنوان قوي', 'متداول نشط والعدد في ازدياد كل يوم')].map((d) => ({ ...d, family: 'x' })))[0])).toEqual(['Title:text', 'Subtitle:text', 'Background:ai']); // a translation is no proof: the usual suggestion
  });
  it('versions of one design stay together even when one of them was changed more', () => {
    const a = qa('Post', 'Blue', ...Q, { family: 'f' }), b = qa('Other name', 'White', ...Q, { family: 'f' }); b.page.layers = b.page.layers.filter((l) => !['Flare copy 1', 'Rectangle 2', 'Q&A', 'Vector'].includes(l.name)); expect(detectLayouts([a, b])).toHaveLength(1);
  });
  it('one colour alone, with the template’s other colours to compare, leaves the background alone', () => {
    const [, o, k, w] = four(), bg = { ...I('photo of a city', 0, 0, 1080, 1350, '/x.jpg') }, put = (d, u) => ({ ...d, page: { ...d.page, layers: [d.page.layers[0], { ...bg, id: id(), fill: `url(${u}) center/cover no-repeat` }, ...d.page.layers.slice(1)] } });
    expect(names(detectLayouts([put(w, '/1.jpg')])[0])).toContain('Background:ai'); expect(names(detectLayouts([{ ...put(w, '/1.jpg'), also: [put(o, '/2.jpg'), put(k, '/3.jpg')].map((x) => ({ name: x.name, ratio: x.ratio, page: x.page })) }])[0]).some((x) => /Background/.test(x))).toBe(false);
  });
});

describe('designs that fit a layout already there', () => {
  const made = () => detectLayouts([thumb('First title of the week'), thumb('Second one about oil')])[0];
  it('the same look is already there; a new presenter is a new version of it', () => {
    const l = { id: 'x', name: 'Thumbnail', ...made() }, r = detectLayouts([thumb('Another title for Hani'), thumb('Now with Milad', 'Milad Azar', '/milad.webp')], { layouts: [l] });
    expect(r).toHaveLength(1); expect(r[0]).toMatchObject({ into: 'x', from: [0, 1], versions: [{ name: 'Milad Azar' }] }); expect(fieldsOf(r[0].versions[0].layers).map((f) => f.name)).toEqual(['Title', 'Background']);
  });
});
