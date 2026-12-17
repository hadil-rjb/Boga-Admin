import { describe, it, expect } from 'vitest';
import { VISUALS, visualTopic, visualHTML, shapeFor, placeElements } from './content-visual.js';

const h = { ic: (n) => `<i data-ic="${n}"></i>`, esc: (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;') };
const st = (o) => ({ visual: 'picture', models: ['cloudflare'], pics: [], picked: [], busy: 0, err: '', inspo: 0, backs: [], back: '', ...o });

describe('the visual of a post', () => {
  it('four kinds, an element on the brand’s background first', () => expect(VISUALS.map((v) => v.k)).toEqual(['element', 'picture', 'graphic', 'text']));
  it('its topic is the title, then the words, the message and the idea, once each', () => {
    expect(visualTopic({ title: 'Christmas', copy: { hook: 'Merry Christmas' }, brief: { message: 'Seasonal greetings', idea: 'Seasonal greetings' } })).toBe('Christmas. Merry Christmas. Seasonal greetings'); expect(visualTopic({ title: 'x'.repeat(400) })).toHaveLength(300); expect(visualTopic({ title: 'Untitled content', copy: { hook: 'Gold is up' } })).toBe('Gold is up'); expect(visualTopic({})).toBe('');
  });
  it('asks for pictures only when an AI picture is chosen', () => { expect(visualHTML(st(), h)).toContain('data-cv="make"'); expect(visualHTML(st({ visual: 'text' }), h)).not.toContain('data-cv="make"'); });
  it('says the inspiration is followed', () => { expect(visualHTML(st({ inspo: 1 }), h)).toContain('your inspiration picture'); expect(visualHTML(st({ inspo: 3 }), h)).toContain('your 3 inspiration pictures'); expect(visualHTML(st(), h)).not.toContain('inspiration'); });
  it('shows each picture as a choice, the one picked checked, and those on their way', () => {
    const html = visualHTML(st({ pics: [{ url: '/a"b' }, { url: '/c' }], picked: [1], busy: 1 }), h); expect((html.match(/data-cv-pic/g) || []).length).toBe(2); expect(html).toMatch(/value="1" checked/); expect(html).toContain('/a&quot;b'); expect((html.match(/class="skel"/g) || []).length).toBe(1); expect(html).toMatch(/data-cv="make" disabled/);
  });
  it('several elements can be kept, one full picture', () => { const p = { pics: [{ url: '/a' }, { url: '/b' }], picked: [0, 1] }, e = visualHTML(st({ visual: 'element', ...p }), h); expect((e.match(/type="checkbox" data-cv-pic/g) || []).length).toBe(2); expect((e.match(/ checked/g) || []).length).toBe(3); expect(visualHTML(st({ ...p, picked: [0] }), h)).not.toContain('checkbox'); });
  it('the brand’s backgrounds are offered, except under a full picture', () => {
    const b = { backs: [{ id: 'bg-1', name: 'Blue <glow>', preview: 'PV' }], back: 'bg-1' }, e = visualHTML(st({ visual: 'element', ...b }), h); expect(e).toContain('Blue &lt;glow>'); expect(e).toMatch(/data-cv-back="bg-1" checked/); expect(e).toContain('data-cv-back=""'); for (const v of ['graphic', 'text']) expect(visualHTML(st({ visual: v, ...b }), h)).toContain('data-cv-back="bg-1"'); expect(visualHTML(st({ visual: 'picture', ...b }), h)).not.toContain('data-cv-back'); expect(visualHTML(st({ visual: 'element' }), h)).not.toContain('data-cv-back');
  });
  it('places elements whole, the first one largest, clear of where the words go', () => {
    const [a] = placeElements([{ w: 600, h: 1000 }], [1080, 1350]); expect(a.h / a.w).toBeCloseTo(1000 / 600, 1); expect(a.y + a.h).toBeLessThan(1350 * 0.72); expect(Math.abs(a.x + a.w / 2 - 540)).toBeLessThanOrEqual(1);
    const [w] = placeElements([{ w: 800, h: 800 }], [1920, 1080]); expect(w.x).toBeGreaterThan(960); const three = placeElements([{ w: 500, h: 500 }, { w: 500, h: 500 }, { w: 500, h: 500 }], [1080, 1080]); expect(three[1].w).toBeLessThan(three[0].w * 0.6); three.forEach((p) => { expect(p.x).toBeGreaterThanOrEqual(0); expect(p.x + p.w).toBeLessThanOrEqual(1080); });
  });
  it('without an image model, says where to add one and offers the other kinds', () => { const html = visualHTML(st({ models: [] }), h); expect(html).toContain('Settings → AI images'); expect(html).not.toContain('data-cv="make"'); });
  it('shows what went wrong', () => expect(visualHTML(st({ err: 'You reached the limit' }), h)).toContain('You reached the limit'));
  it('a picture’s shape', () => expect([[1080, 1350], [1080, 1080], [1080, 1920], [1920, 1080]].map(shapeFor)).toEqual(['tall', 'square', 'tall', 'wide']));
});
