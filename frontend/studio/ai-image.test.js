import { describe, expect, it } from 'vitest';
import { cutLayer, cutPlace, isCut, brandColors, brandLook, fillWith, modelsFor, pictureOf, placeBackground, ratioFor, targetOf } from './ai-image.js';
const W = 1080, H = 1350, R = (id, o = {}) => ({ id, type: 'rect', x: 0, y: 0, w: W, h: H, fill: '#fff', ...o }), T = { id: 't', type: 'text', x: 50, y: 50, w: 400, h: 90, text: 'Hi' }, img = { id: 'n', type: 'image', fill: 'url(x)' };
const ids = (L) => L.map((l) => l.id);
describe('placeBackground', () => {
  it('goes over what covers the page and under the content', () => {
    expect(ids(placeBackground([R('a'), T], img, [W, H]))).toEqual(['a', 'n', 't']); expect(ids(placeBackground([T], img, [W, H]))).toEqual(['n', 't']);
    expect(ids(placeBackground([R('a'), R('card', { x: 80, y: 80, w: 500, h: 500 }), T], img, [W, H]))).toEqual(['a', 'n', 'card', 't']);
  });
  it('replaces the background it set before, and fills the page', () => { const two = placeBackground(placeBackground([R('a'), T], { ...img, id: 'old' }, [W, H]), img, [W, H]); expect(ids(two)).toEqual(['a', 'n', 't']); expect(two[1]).toMatchObject({ x: 0, y: 0, w: W, h: H, locked: true }); });
});
describe('what the prompt works on', () => {
  const bg = R('bg', { name: 'Background', locked: true }), pic = { ...R('p', { w: 300, h: 200 }), type: 'image', fill: "url('https://x/api/media/a.png') center/cover" };
  it('nothing or the background selected: the page; a shape: the shape; a picture: that picture', () => {
    expect(targetOf(null, [bg], [W, H])).toMatchObject({ kind: 'page', id: null, picture: null }); expect(targetOf(bg, [bg], [W, H]).kind).toBe('page');
    expect(targetOf(R('s', { w: 100, h: 50 }), [], [W, H])).toEqual({ kind: 'layer', id: 's', w: 100, h: 50, picture: null }); expect(targetOf(pic, [], [W, H]).picture).toBe('https://x/api/media/a.png');
    expect(targetOf(null, [bg, { ...pic, aiBg: true }], [W, H])).toMatchObject({ kind: 'page', id: 'p', picture: 'https://x/api/media/a.png' });
  });
  it('a text, an icon or a vector holds no picture', () => { expect(targetOf(T, [], [W, H])).toBeNull(); expect(targetOf({ ...pic, icon: 'star' }, [], [W, H])).toBeNull(); expect(pictureOf({ type: 'image', fill: 'linear-gradient(red,blue)' })).toBeNull(); });
  it('a filled rectangle becomes a picture layer and keeps its shape; a circle stays a circle', () => {
    expect(fillWith(R('s', { name: 'Rectangle', r: 24 }), 'u')).toMatchObject({ type: 'image', name: 'AI image', r: 24, w: W }); expect(fillWith({ ...R('c'), type: 'ellipse', name: 'Circle' }, 'u')).toMatchObject({ type: 'ellipse', name: 'Circle' });
  });
  it('asks for the shape of the layer, within what models make', () => { expect(ratioFor(1080, 1350)).toBe('0.8:1'); expect(ratioFor(2000, 100)).toBe('3:1'); expect(ratioFor(10, 900)).toBe('0.334:1'); });
});
describe('brand style', () => {
  const b = { name: 'Neomarkets', colors: [{ hex: '#1B55EC' }, { hex: '#001C42' }], designSystem: {
    imagery: 'Glossy 3D renders (gold bars, coins, 300% numerals) and cut-out portraits blended into the background with bottom fades; full-bleed photos only for news, cropped to the top 60%.',
    summary: 'Neomarkets designs are bold, glossy trading ads on royal-blue gradient backgrounds with light streaks and soft glows. Heavy white headlines carry the message. Every post ends with a risk disclaimer and neomarkets.ae in the footer.',
    colors: { roles: [{ role: 'background', hex: '#163891' }, { role: 'text', hex: '#FFFFFF' }, { role: 'accent', hex: '#F7633B' }] } } };
  it('keeps the look, without names, fonts, footers or lists of objects', () => {
    const l = brandLook(b); expect(l).toMatch(/Glossy 3D renders/); expect(l).toMatch(/royal-blue gradient backgrounds with light streaks/); expect(l).not.toMatch(/Neomarkets|headline|footer|coins|portrait|\bads\b/i);
    expect(brandLook({ name: 'A (b', colors: [] })).toBe('');
  });
  it('real wording: textures are not text; crops, canvas notes, icons and font names go', () => {
    const look = (imagery, summary, type) => brandLook({ name: 'X', designSystem: { imagery, summary, type } });
    expect(look('Full-bleed photos only for news, cropped to the top 60%.', 'X designs are bold ads on near-black backgrounds layered with halftone dot textures and light streaks.')).toBe('bold images on near-black backgrounds layered with halftone dot textures and light streaks');
    expect(look('Dramatic photos and 3D renders: dark moody cutouts, red-lit scenes. Photos often bleed off the canvas edges.', 'Bold look built on saturated red (#DF0000), near-black and cool light grey, with Montserrat everywhere.', [{ font: 'Montserrat' }])).toBe('Dramatic photos and 3D renders. dark moody cutouts, red-lit scenes. Bold look built on saturated red, near-black and cool light grey');
    expect(look('No photos. Red line icons in tiles.', 'Dark images on pure black with soft red glow.')).toBe('Dark images on pure black with soft red glow');
  });
  it('gives the background and accents first', () => expect(brandColors(b)).toEqual(['#163891', '#f7633b', '#1b55ec', '#001c42']));
});
it('a free model is chosen unless the person picked another; only some can edit', () => {
  expect(modelsFor(['cloudflare', 'gemini'], false, null).cur).toBe('cloudflare'); expect(modelsFor(['cloudflare', 'gemini'], false, 'gemini').cur).toBe('gemini');
  expect(modelsFor(['cloudflare', 'gemini'], true, 'cloudflare')).toEqual({ list: ['gemini'], cur: 'gemini' }); expect(modelsFor(['cloudflare'], true, null).cur).toBeNull();
});
describe('an element without a background', () => {
  const Im = (x, y, w, h, fill, o) => ({ x, y, w, h, fill, type: 'image', ...o });
  it('keeps its shape, centred in the room it gets', () => { const l = cutLayer({ url: '/t.webp', w: 300, h: 600 }, { x: 100, y: 100, w: 600, h: 600 }, Im); expect(l).toMatchObject({ x: 250, y: 100, w: 300, h: 600, type: 'image' }); expect(l.fill).toBe('url(/t.webp) center/contain no-repeat'); });
});

describe('a picture that loses its background', () => {
  const l = (o) => ({ id: 'p', type: 'image', x: 100, y: 100, w: 400, h: 400, r: 24, stroke: '#fff', sw: 3, shb: 20, fill: 'url(/a.png) center/cover no-repeat', ...o }), pic = { url: '/cut.webp', source: { width: 1000, height: 1000 }, box: { x: 0.25, y: 0.1, w: 0.5, h: 0.8 } };
  it('the object stays where it was and as large as it was', () => expect(cutPlace(l(), pic)).toMatchObject({ x: 200, y: 140, w: 200, h: 320 }));
  it('a picture cropped by its frame: the object comes back whole, at its size', () => expect(cutPlace(l({ h: 200 }), pic)).toMatchObject({ x: 200, y: 40, w: 200, h: 320 }));
  it('a picture that fits inside its frame', () => expect(cutPlace(l({ w: 800, fill: 'url(/a.png) center/contain no-repeat' }), pic)).toMatchObject({ x: 400, y: 140, w: 200, h: 320 }));
  it('turned or mirrored, it stays in place', () => {
    const off = { ...pic, box: { x: 0, y: 0.25, w: 0.5, h: 0.5 } }, c = (p) => [p.x + p.w / 2, p.y + p.h / 2].map(Math.round);
    expect(c(cutPlace(l(), off))).toEqual([200, 300]); expect(c(cutPlace(l({ rot: 90 }), off))).toEqual([300, 200]); expect(c(cutPlace(l({ fx: true }), off))).toEqual([400, 300]);
  });
  it('a crop made by hand keeps its frame', () => { expect(cutPlace(l({ fill: 'url(/a.png) -20px -40px/900px 900px no-repeat' }), pic)).toBeNull(); expect(cutPlace(l({ clip: 'polygon(0 0,1px 1px)' }), pic)).toBeNull(); expect(cutPlace(l({ mask: true }), pic)).toBeNull(); });
  it('knows it has no background, until its picture is replaced', () => { const x = { type: 'image', fill: 'url(/cut.webp) center/contain no-repeat', cut: '/cut.webp' }; expect(isCut(x)).toBe(true); expect(isCut({ ...x, fill: 'url(/b.png) center/cover' })).toBe(false); expect(isCut(l())).toBe(false); });
});
