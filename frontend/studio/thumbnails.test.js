import { describe, it, expect } from 'vitest';
import { parseTitles, detectRoles, withRoles, rolesOf, missing, presenterName, fitTitle, buildThumb, createRun, rescale } from './thumbnails.js';

const SIZE = [1280, 720];
const L = [
  { id: 'bg', type: 'image', x: 0, y: 0, w: 1280, h: 720, fill: 'url(/old.jpg) center/cover no-repeat' },
  { id: 'line', type: 'path', x: 600, y: 0, w: 600, h: 720, fill: '#1473ff' },
  { id: 'box', type: 'rect', x: 60, y: 120, w: 600, h: 300, fill: 'rgba(255,255,255,.1)', bbl: 12 },
  { id: 'pill', type: 'rect', x: 120, y: 150, w: 300, h: 50, fill: '#ffffff' },
  { id: 'tag', type: 'text', x: 130, y: 155, w: 280, h: 40, text: 'Hani Abuagla', size: 28 },
  { id: 't', type: 'text', x: 90, y: 220, w: 540, h: 120, text: 'أزمة التشفير أم قرار الفدرالي من يحرك الأسواق؟', size: 40, lh: 1.5, rt: '<b>x</b>', runs: [1] },
  { id: 'man', type: 'image', x: 700, y: 80, w: 560, h: 640, fill: 'url(/hani.png) center/contain no-repeat' },
];
const R = withRoles(L, detectRoles(L, SIZE));
const by = (ls, id) => ls.find((l) => l.id === id);

describe('titles', () => {
  it('cleans a pasted list and keeps a leading year', () => {
    expect(parseTitles('1. هل عادت الفضة؟\n\n• Gold\nGold\n2026 outlook\n ٢) النفط اليوم').titles).toEqual(['هل عادت الفضة؟', 'Gold', '2026 outlook', 'النفط اليوم']);
  });
  it('takes 10 and says how many are left out', () => {
    const r = parseTitles(Array.from({ length: 12 }, (_, i) => 'Title ' + i).join('\n'));
    expect(r.titles).toHaveLength(10); expect(r.extra).toBe(2);
  });
});

describe('titles as people paste them', () => {
  it('drops more kinds of list marks, not numbers that belong to the title', () => {
    expect(parseTitles('1- Gold\n2 - Oil\n3.Silver\n\u200f4. الفضة\n2.5 million barrels\n3-year bonds\n- 5 reasons').titles).toEqual(['Gold', 'Oil', 'Silver', 'الفضة', '2.5 million barrels', '3-year bonds', '5 reasons']);
  });
  it('keeps the titles past 10 for the next run', () => expect(parseTitles(Array.from({ length: 12 }, (_, i) => 'Title ' + i).join('\n')).rest).toEqual(['Title 10', 'Title 11']));
});

describe('layouts', () => {
  it('finds the title, the background and the glass box', () => expect(detectRoles(L, SIZE)).toEqual({ title: 't', bg: 'bg', box: 'box' }));
  it('keeps the roles on the layers and moves them when corrected', () => {
    expect(rolesOf(R)).toEqual({ title: 't', bg: 'bg', box: 'box' });
    expect(rolesOf(withRoles(R, { title: 't', bg: 'man', box: null }))).toEqual({ title: 't', bg: 'man', box: null });
  });
  it('reads the presenter from the name tag', () => expect(presenterName(L, 't')).toBe('Hani Abuagla'));
  it('names what a layout is missing', () => {
    const no = L.filter((l) => l.id !== 'bg');
    expect(missing(withRoles(no, detectRoles(no, SIZE)))).toEqual(['background picture']);
    expect(missing([])).toEqual(['title', 'background picture']);
  });
});

describe('fitting the title', () => {
  it('grows the box with a third line, at the same size', () => {
    const r = fitTitle(R, () => 180, SIZE);
    expect(r.ok).toBe(true); expect(by(r.layers, 't')).toMatchObject({ h: 180, size: 40, y: 220 }); expect(by(r.layers, 'box').h).toBe(360);
  });
  it('shrinks the box with a shorter title', () => expect(by(fitTitle(R, (l) => (l.text === 'Gold' ? 60 : 120), SIZE, 'Gold').layers, 'box').h).toBe(240));
  it('shrinks the text past 3 lines', () => {
    const r = fitTitle(R, (l) => (l.size > 32 ? 240 : 144), SIZE);
    expect(r.ok).toBe(true); expect(by(r.layers, 't').size).toBe(32);
  });
  it('stops at 70% and says it does not fit', () => {
    const r = fitTitle(R, () => 400, SIZE);
    expect(r.ok).toBe(false); expect(by(r.layers, 't').size).toBe(28);
  });
  it('does not fit when the box would leave the page', () => {
    const low = R.map((l) => (l.id === 'box' ? { ...l, y: 400, h: 300 } : l.id === 't' ? { ...l, y: 500 } : l));
    expect(fitTitle(low, () => 180, SIZE).ok).toBe(false);
  });
  it('grows a blur layer drawn at the same place as the box', () => {
    const two = [...R, { id: 'blur', type: 'rect', x: 60, y: 120, w: 600, h: 300, fill: 'transparent', bbl: 20 }];
    expect(by(fitTitle(two, () => 180, SIZE).layers, 'blur').h).toBe(360);
  });
  it('leaves an auto layout box to the engine', () => {
    const al = R.map((l) => (l.id === 'box' ? { ...l, type: 'frame', al: { d: 'v' } } : l.id === 't' ? { ...l, pid: 'box' } : l));
    expect(by(fitTitle(al, () => 180, SIZE).layers, 'box').h).toBe(300);
  });
});

describe('building a thumbnail', () => {
  const layout = { id: 'tpl', bg: '#000', layers: R };
  it('changes the title, the background and the box only, and never the layout', () => {
    const before = JSON.stringify(layout), { page, ok } = buildThumb(layout, { title: 'هل عادت الفضة؟', url: '/new.png' }, () => 60, SIZE);
    expect(ok).toBe(true); expect(JSON.stringify(layout)).toBe(before);
    expect(by(page.layers, 'bg')).toMatchObject({ fill: 'url(/new.png) center/cover no-repeat', x: 0, y: 0, w: 1280, h: 720 });
    expect(by(page.layers, 't').text).toBe('هل عادت الفضة؟'); expect(by(page.layers, 't').rt).toBeUndefined(); expect(by(page.layers, 't').runs).toBeUndefined();
    for (const id of ['line', 'pill', 'tag', 'man']) expect(by(page.layers, id)).toEqual(by(R, id));
  });
  it('keeps the shade drawn over the picture, and the old picture without a new one', () => {
    const shade = { ...layout, layers: R.map((l) => (l.id === 'bg' ? { ...l, fill: 'linear-gradient(90deg, rgba(0,0,0,.5), transparent), url(/old.jpg) center/cover no-repeat' } : l)) };
    expect(by(buildThumb(shade, { title: 'Gold', url: '/n.png' }, () => 60, SIZE).page.layers, 'bg').fill).toBe('linear-gradient(90deg, rgba(0,0,0,.5), transparent), url(/n.png) center/cover no-repeat');
    expect(by(buildThumb(layout, { title: 'Gold', url: null }, () => 60, SIZE).page.layers, 'bg').fill).toContain('/old.jpg');
  });
});

describe('layouts as Figma makes them', () => {
  const layout = (layers) => ({ bg: '#000', layers });
  it('forgets the boxes the engine remembered, so nothing is moved twice', () => {
    const L2 = [...R, { id: 'g', type: 'group', x: 10, y: 10, w: 20, h: 20, _x: 1, _y: 2, _w: 3, _h: 4 }], g = by(buildThumb(layout(L2), { title: 'Gold', url: null }, () => 60, SIZE).page.layers, 'g');
    expect(g).toEqual({ id: 'g', type: 'group', x: 10, y: 10, w: 20, h: 20 });
  });
  it('an auto layout box of fixed height hugs the title, and is checked once sized', () => {
    const al = layout(R.map((l) => (l.id === 'box' ? { ...l, type: 'frame', al: { d: 'v', hh: false } } : l.id === 't' ? { ...l, pid: 'box' } : l)));
    const sized = (h) => buildThumb(al, { title: 'Gold', url: null }, () => 60, SIZE, (pg) => { const b = by(pg.layers, 'box'); if (b.al.hh) b.h = h; });
    expect(by(sized(240).page.layers, 'box')).toMatchObject({ h: 240, al: { hh: true } }); expect(sized(240).ok).toBe(true); expect(sized(700).ok).toBe(false);
  });
  it('a title centred or at the bottom of its text box stays where it is drawn', () => {
    const at = (va) => by(fitTitle(R.map((l) => (l.id === 't' ? { ...l, h: 200, va } : l)), () => 120, SIZE).layers, 't').y;
    expect(at('middle')).toBe(260); expect(at('bottom')).toBe(300); expect(at(undefined)).toBe(220);
  });
  it('rescales what a resized page leaves out: mixed text sizes and cropped pictures', () => {
    const [x] = rescale([{ id: 'a', _x: 1, _w: 2, runs: [{ s: 0, e: 2, size: 60, ls: 3 }], fill: 'url(/a-30px.png) -150px 0px/1500.5px 900px no-repeat' }], 2 / 3);
    expect(x).toEqual({ id: 'a', runs: [{ s: 0, e: 2, size: 40, ls: 2 }], fill: 'url(/a-30px.png) -100px 0px/1000.33px 600px no-repeat' });
  });
});

/** makePicture under the test's control: calls[i].ok(url) / .no(message) */
function rig(n = 5, scenes) {
  const calls = [], asked = []; let now = 0, most = 0;
  const run = createRun({
    titles: Array.from({ length: n }, (_, i) => 'T' + i), presenter: 'hani', onChange() {},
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
    const x = rig(1); x.run.start(); await tick(); x.run.set(x.run.items[0].id, { title: 'New', presenter: 'milad' }); x.calls[0].ok('/a'); await tick();
    expect(x.run.items[0]).toMatchObject({ title: 'New', presenter: 'milad' }); expect(x.run.items[0].options[0].url).toBe('/a');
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
    const id = x.run.items[0].id; x.run.set(id, { title: 'New' }); x.run.retry(id, 0); await tick(); x.run.retry(id, 1); await tick();
    expect(x.calls.slice(2).map((c) => c.prompt.split(' ')[0])).toEqual(['New', 'New']);
  });
  it('stop asks for no more pictures', async () => {
    const x = rig(5); x.run.start(); await tick(); x.run.stop(); x.calls[0].ok('/0'); await tick(); expect(x.calls).toHaveLength(3);
  });
});
