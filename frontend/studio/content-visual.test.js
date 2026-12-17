import { describe, it, expect } from 'vitest';
import { VISUALS, visualTopic, visualHTML, shapeFor } from './content-visual.js';

const h = { ic: (n) => `<i data-ic="${n}"></i>`, esc: (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;') };
const st = (o) => ({ visual: 'picture', models: ['cloudflare'], pics: [], busy: 0, pick: -1, err: '', inspo: 0, ...o });

describe('the visual of a post', () => {
  it('three kinds, the AI picture first', () => expect(VISUALS.map((v) => v.k)).toEqual(['picture', 'graphic', 'text']));
  it('its topic is the title, then the words, the message and the idea, once each', () => {
    expect(visualTopic({ title: 'Christmas', copy: { hook: 'Merry Christmas' }, brief: { message: 'Seasonal greetings', idea: 'Seasonal greetings' } })).toBe('Christmas. Merry Christmas. Seasonal greetings'); expect(visualTopic({ title: 'x'.repeat(400) })).toHaveLength(300); expect(visualTopic({ title: 'Untitled content', copy: { hook: 'Gold is up' } })).toBe('Gold is up'); expect(visualTopic({})).toBe('');
  });
  it('asks for pictures only when an AI picture is chosen', () => { expect(visualHTML(st(), h)).toContain('data-cv="make"'); expect(visualHTML(st({ visual: 'text' }), h)).not.toContain('data-cv="make"'); });
  it('says the inspiration is followed', () => { expect(visualHTML(st({ inspo: 1 }), h)).toContain('your inspiration picture'); expect(visualHTML(st({ inspo: 3 }), h)).toContain('your 3 inspiration pictures'); expect(visualHTML(st(), h)).not.toContain('inspiration'); });
  it('shows each picture as a choice, the one picked checked, and those on their way', () => {
    const html = visualHTML(st({ pics: [{ url: '/a"b' }, { url: '/c' }], pick: 1, busy: 1 }), h); expect((html.match(/data-cv-pic/g) || []).length).toBe(2); expect(html).toMatch(/value="1" checked/); expect(html).toContain('/a&quot;b'); expect((html.match(/class="skel"/g) || []).length).toBe(1); expect(html).toMatch(/data-cv="make" disabled/);
  });
  it('without an image model, says where to add one and offers the other kinds', () => { const html = visualHTML(st({ models: [] }), h); expect(html).toContain('Settings → AI images'); expect(html).not.toContain('data-cv="make"'); });
  it('shows what went wrong', () => expect(visualHTML(st({ err: 'You reached the limit' }), h)).toContain('You reached the limit'));
  it('a picture’s shape', () => expect([[1080, 1350], [1080, 1080], [1080, 1920], [1920, 1080]].map(shapeFor)).toEqual(['tall', 'square', 'tall', 'wide']));
});
