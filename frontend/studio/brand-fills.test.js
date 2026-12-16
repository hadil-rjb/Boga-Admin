import { describe, expect, it } from 'vitest';
import { brandFills, withFill } from './brand-fills.js';
const neo = { colors: [{ hex: '#1B55EC' }, { hex: '#001C42' }, { hex: '#F4F4F4' }], designSystem: { colors: { roles: [{ role: 'accent', hex: '#F7633B' }], gradients: ['linear-gradient(180deg, #1B55EC 0%, #163891 100%)', 'radial-gradient(ellipse at 50% 50%, rgba(0,0,0,0) 0%, #000000 100%)', 'linear-gradient(180deg, rgba(233,1,34,0.47) 0%, #E90122 100%)'] } } };
describe('brandFills', () => {
  it("starts with the brand's own gradients, without see-through ones, then uses its colours only", () => {
    const f = brandFills(neo); expect(f[0]).toEqual({ name: 'Brand gradient', css: 'linear-gradient(180deg, #1B55EC 0%, #163891 100%)' }); expect(f.filter((x) => /^Brand/.test(x.name))).toHaveLength(1);
    expect(f.map((x) => x.name)).toEqual(['Brand gradient', 'Corner glow', 'Low glow', 'Accent glow', 'Two colors', 'Dark', 'Light']); expect(f.find((x) => x.name === 'Accent glow').css).toContain('#F7633B'); expect(f.find((x) => x.name === 'Corner glow').css).toContain('#001C42');
  });
  it('always leaves room for a dark and a light one', () => { const g = neo.designSystem.colors, f = brandFills({ ...neo, designSystem: { colors: { ...g, gradients: ['linear-gradient(#111111, #222222)', 'linear-gradient(#333333, #222222)', 'linear-gradient(#444444, #222222)'] } } }); expect(f).toHaveLength(8); expect(f.slice(-2).map((x) => x.name)).toEqual(['Dark', 'Light']); });
  it('a brand with colours only, one colour only, or none', () => {
    const mpf = brandFills({ colors: ['#22A24C', '#030504', '#FFFFFF', '#145A2D'].map((hex) => ({ hex })) }); expect(mpf[0].name).toBe('Brand color'); expect(mpf.some((x) => x.name === 'Accent glow')).toBe(false); expect(mpf.length).toBeGreaterThan(3);
    expect(brandFills({ colors: [{ hex: '#FD0E35' }] }).every((x) => !/NaN|undefined/.test(x.css))).toBe(true); expect(brandFills({ colors: [{ hex: 'red' }] })).toEqual([]); expect(brandFills(null)).toEqual([]);
  });
});
describe('withFill', () => {
  const make = (w, h, fill) => ({ id: 'new', type: 'rect', x: 0, y: 0, w, h, fill, name: 'Background', locked: true }), T = { id: 't', type: 'text', x: 10, y: 10, w: 100, h: 20 }, full = { id: 'b', type: 'rect', x: 0, y: 0, w: 100, h: 100, fill: '#fff' };
  it('goes under the content and replaces any earlier background', () => {
    const r = withFill([{ ...full, id: 'o', bgOf: 'x' }, full, { ...full, id: 'ai', type: 'image', aiBg: true }, T], 'G', [100, 100], make); expect(r.map((l) => l.id)).toEqual(['b', 't']); expect(r[0]).toMatchObject({ fill: 'G', locked: true });
    expect(withFill([T], 'G', [100, 100], make).map((l) => l.id)).toEqual(['new', 't']);
  });
  it('keeps a card at the bottom that does not fill the page', () => expect(withFill([{ ...full, id: 'card', w: 60 }, T], 'G', [100, 100], make).map((l) => l.id)).toEqual(['new', 'card', 't']));
});
