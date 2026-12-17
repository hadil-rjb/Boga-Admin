import { describe, it, expect } from 'vitest';
import { detectLayouts, fits } from './layout-detect.js';
import { fieldsOf, layoutsIn } from './layouts.js';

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
/** An XTB thumbnail as Figma gives it. Every import stores its pictures again, so the same photo has another address each time */
let up = 0; const P = (name, x, y, w, h, fill) => ({ id: id(), type: 'path', name, x, y, w, h, fill });
const xtb = (who, title, o = {}) => { const u = (n2) => `/media/${++up}-${n2}`, glass = o.flat ? [I('image 12', 53, 118, 601, 412, u('glass.webp'))] : o.simple ? [P('Vector', 53, 118, 601, 412, 'linear-gradient(138deg, rgba(40,40,40,0.3), #282828)')] : [P('Vector blur', 53, 118, 601, 412, 'none'), P('Vector shape', 53, 118, 601, 412, '#FFFFFF'), P('Vector', 53, 118, 601, 412, 'linear-gradient(138deg, rgba(40,40,40,0.3), #282828)'), P('Vector stroke', 53, 118, 601, 412, 'linear-gradient(124deg, #fff, #000)'), I('image 6', 53, 118, 601, 411, u('grain.webp')), P('Vector', 55, 120, 598, 409, 'linear-gradient(124deg, #fff, #000)')];
  const men = { 'Hani Abuagla': [['A71V1220-Edit-3 2', 563, -46, 717, 840]], 'Milad Azar': [['milad 1', 700, 60, 560, 700]], 'Hani & Milad': [['A71V1220-Edit-3 3', 470, 90, 560, 660], ['milad 2', 800, 110, 500, 640]] }[who];
  return { name: o.name || title, ratio: '1280x720', page: { bg: '#000', layers: [R('Background', 0, 0, 1280, 720, '#000000'), I('image 709', -5, -3, 1285, 723, u('bg.jpg')), P('Vector 1', 538, 47, 910, 752, '#1070FF'), ...glass, R('Rectangle 1', 141, 167, 353, 86, o.dark ? '#1E1E1E' : '#FFFFFF'), T(who, 179, 189, 289, 60, who, 50, { color: o.dark ? '#fff' : '#111' }), P('Vector', 514, 170, 80, 80, '#FFFFFF'), P('Vector', 511, 167, 86, 86, '#FB0601'), ...men.map(([n2, ...b]) => I(n2, ...b, u('man.webp'))), T(title, 55, 291, 543, 220, title, 53)] } }; };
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

describe('thumbnails of several presenters, imported one by one', () => {
  const hani = (t, o) => xtb('Hani Abuagla', t, o), milad = (t, o) => xtb('Milad Azar', t, { dark: true, simple: true, ...o }), both = (t, o) => xtb('Hani & Milad', t, { simple: true, ...o });
  const want = (r, versions) => { expect(r).toHaveLength(1); expect(names(r[0])).toEqual(['Title:text', 'Background:ai']); expect(r[0].versions.map((v) => v.name)).toEqual(versions); r[0].versions.forEach((v) => expect(fieldsOf(v.layers).map((f) => f.name)).toEqual(['Title', 'Background'])); };
  it('one each: one layout, a version per presenter', () => want(detectLayouts([hani('هل حسمت بيانات التضخم قرار الفدرالي'), both('الفضة و حرب الخليج صعود ام هدوء'), milad('هل عادت الفضة للاتجاه الصعودي')]), ['Hani Abuagla', 'Hani & Milad', 'Milad Azar']));
  it('several each, the same photo under other addresses: still a version per presenter', () => want(detectLayouts([hani('واشنطن تدعو للحوار وطهران تنفي'), hani('قبل نهاية العام أسبوع حاسم', { dark: true }), both('الفضة و حرب الخليج'), both('الذهب إلى أين بعد القرار'), milad('هل عادت الفضة'), milad('النفط تحت الضغط اليوم')]), ['Hani Abuagla', 'Hani & Milad', 'Milad Azar']));
  it('the same title for two of them: the presenter is still the version', () => want(detectLayouts([hani('هل حسمت بيانات التضخم'), both('هل حسمت بيانات التضخم'), milad('هل عادت الفضة')]), ['Hani Abuagla', 'Hani & Milad', 'Milad Azar']));
  it('a glass box flattened into one picture is the same box', () => want(detectLayouts([hani('عنوان أول للفيديو'), both('عنوان ثان للفيديو', { flat: true })]), ['Hani Abuagla', 'Hani & Milad']));
  it('the very same title on all three: the presenter is the version, title and background still change', () => {
    const same = 'هل حسمت بيانات التضخم قرار الفدرالي المقبل'; want(detectLayouts([both(same), milad(same), hani(same, { name: 'قبل نهاية 2026.. أسبوع حاسم للأسواق: الفائدة والتضخم' })]), ['Hani & Milad', 'Milad Azar', 'Hani Abuagla']); want(detectLayouts([both(same, { dark: true }), milad(same, { dark: false }), hani(same)]), ['Hani & Milad', 'Milad Azar', 'Hani Abuagla']);
  });
  it('its column is the presenter; colours and languages have theirs', () => {
    const axis = (r) => layoutsIn({ templates: [{ id: 't', name: r.name, ratio: r.ratio, layers: r.versions[0].layers.map((l, i) => (l.fld === 'Title' ? { ...l, fvn: r.versions[0].name } : l)), versions: r.versions.slice(1).map((v, i) => ({ id: 'v' + i, ...v })) }] })[0].axis;
    expect(axis(detectLayouts([both('عنوان أول'), milad('عنوان ثان'), hani('عنوان ثالث')])[0])).toBe('Presenter'); expect(axis(detectLayouts([qa('Q&A 1 · Blue', 'Blue', ...Q), qa('Q&A 1 · White', 'White', ...Q)])[0])).toBe('Color'); expect(axis(detectLayouts([hani('عنوان')])[0])).toBe('Version');
  });
  it('tells which layouts a design fits', () => { const l = { id: 'x', name: 'T', ...detectLayouts([hani('عنوان أول للفيديو')])[0] }; expect(fits({ name: '', ratio: '1280x720', page: milad('عنوان آخر').page }, l)).toBe(true); expect(fits(astro('A', 'b'), l)).toBe(false); });
  it('small differences from one presenter to the next don’t split them', () => {
    const move = (d, f) => { d.page.layers.forEach((l) => f(l)); return d; }, glass = (l) => l.x >= 50 && l.x <= 56 && l.w > 560, pill = (l) => /Rectangle 1|Azar|Milad$/.test(l.name) && l.y > 160 && l.y < 200;
    const m = () => move(milad('هل عادت الفضة للاتجاه الصعودي'), (l) => { if (glass(l)) { l.y += 22; l.h -= 64; } if (pill(l)) { l.x += 48; l.y += 18; } if (l.size === 53) Object.assign(l, { y: 318, h: 147, size: 56 }); });
    const one = () => { const d = both('الفضة و حرب الخليج صعود ام هدوء'), L = d.page.layers.filter((l) => l.name !== 'milad 2'); L.find((l) => /A71V/.test(l.name)).w = 780; d.page.layers = L; return d; }; // both people in one picture
    want(detectLayouts([hani('هل حسمت بيانات التضخم قرار الفدرالي'), one(), m()]), ['Hani Abuagla', 'Hani & Milad', 'Milad Azar']);
  });
  it('is called Thumbnail, not after a long title', () => { expect(detectLayouts([hani('هل حسمت بيانات التضخم', { name: 'قبل نهاية 2026.. أسبوع حاسم للأسواق: الفائدة والتضخم' })])[0].name).toBe('Thumbnail'); expect(detectLayouts([hani('a b c d'), milad('e f g h')])[0].name).toBe('Thumbnail'); });
  it('later, a new title of Hani is already there and Milad joins as a version', () => {
    const made = detectLayouts([hani('عنوان أول للفيديو'), both('عنوان ثان للفيديو')])[0], r = detectLayouts([hani('عنوان ثالث للفيديو'), milad('عنوان رابع للفيديو')], { layouts: [{ id: 'x', name: 'Thumbnail', ...made }] }); expect(r).toHaveLength(1); expect(r[0]).toMatchObject({ into: 'x', versions: [{ name: 'Milad Azar' }] });
  });
  it('a category above a news photo is not a presenter: both are filled', () => {
    const n = (cat, t, u) => { const d = news(t, 'A body that changes with ' + t, u); d.page.layers.push(T('Text', 99, 790, 300, 40, cat, 30)); return d; }, r = detectLayouts([n('Gold', 'Gold is up today', '/g.jpg'), n('Oil', 'Oil falls again', '/o.jpg'), n('Silver', 'Silver waits for the Fed', '/s.jpg')]); expect(r[0].versions).toHaveLength(1); expect(names(r[0]).map((x) => x.split(':')[1]).sort()).toEqual(['own', 'text', 'text', 'text']);
  });
});

describe('what a brand puts on everything', () => {
  it('a logo made of many shapes, a web address and small print don’t make two designs one layout', () => {
    const q = qa('Q&A 1', 'Black', ...Q), ad = qa('Bonus Ads', 'Black', 'Get a 50% bonus', 'x', 'y'), keep = /^(Background|BG|image 3|Vector|This is not|neomarkets)/; ad.page.layers = [...ad.page.layers.filter((l) => keep.test(l.name)), T('Bonus', 90, 420, 700, 260, 'Get a 50% bonus', 96), T('Line', 90, 720, 700, 60, 'On your first deposit this month', 36), R('Button', 90, 840, 300, 80, '#1B55EC'), T('Open', 110, 860, 260, 40, 'Open account', 30), I('coins', 560, 700, 520, 560, '/coins.webp')];
    q.page.layers.push(...[602, 528, 478, 433, 383, 254].map((x) => P('Vector', x, 224, 42, 42, '#fff'))); ad.page.layers.push(...[602, 528, 478, 433, 383, 254].map((x) => P('Vector', x, 224, 42, 42, '#fff')));
    expect(detectLayouts([q, ad]).map((l) => l.name)).toEqual(['Q&A 1', 'Bonus Ads']);
  });
  it('the same name on two compositions doesn’t make them one', () => { const r = detectLayouts([astro('ONE TITLE', 'sub one here', { name: 'Christmas' }), { ...google, name: 'Christmas' }, astro('TWO TITLES', 'sub two here', { name: 'New Year' }), { ...google, name: '53' }]); expect(r.map((l) => l.from)).toEqual([[0, 2], [1, 3]]); });
  it('a card at the same place with its texts elsewhere is another layout', () => {
    const q = qa('Q&A 1', 'Blue', ...Q, { ratio: '9:16' }), ad = { name: 'Bonus Ads', ratio: '9:16', page: { bg: '#163891', layers: [R('Background', 0, 0, 1080, 1920, '#163891'), I('coins', 116, 500, 850, 405, '/c.webp'), R('Rectangle 2', 355, 1298, 370, 86, '#1B55EC'), I('Flare copy 1', 300, 384, 353, 120, '/f.webp'), T('Deposit', 170, 1090, 741, 97, 'Deposit bonus up to', 70), T('Boost', 170, 1216, 741, 66, 'Boost your margin today', 40), T('Claim', 355, 1319, 370, 44, 'Claim bonus', 40)] } }; expect(detectLayouts([q, ad])).toHaveLength(2);
  });
  it('posts with the same title place but another composition stay apart', () => expect(detectLayouts([astro('ONE TITLE', 'sub one here'), astro('TWO TITLES', 'sub two here'), { ...google, name: '53' }]).map((l) => l.from.length)).toEqual([2, 1]));
});

describe('designs that fit a layout already there', () => {
  const made = () => detectLayouts([thumb('First title of the week'), thumb('Second one about oil')])[0];
  it('the same look is already there; a new presenter is a new version of it', () => {
    const l = { id: 'x', name: 'Thumbnail', ...made() }, r = detectLayouts([thumb('Another title for Hani'), thumb('Now with Milad', 'Milad Azar', '/milad.webp')], { layouts: [l] });
    expect(r).toHaveLength(1); expect(r[0]).toMatchObject({ into: 'x', from: [0, 1], versions: [{ name: 'Milad Azar' }] }); expect(fieldsOf(r[0].versions[0].layers).map((f) => f.name)).toEqual(['Title', 'Background']);
  });
});
