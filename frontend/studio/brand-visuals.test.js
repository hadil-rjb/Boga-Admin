import { describe, expect, it } from 'vitest';
import { brandPictures, pickRefs, visualKey, forAgentVisuals } from './brand-visuals.js';

const id = (n) => String(n).padStart(24, '0'), U = (n) => `url(http://x/api/media/${id(n)}.png) center/cover no-repeat`;
const img = (n, o) => ({ type: 'image', w: 600, h: 600, fill: U(n), ...o }), dims = () => [1080, 1350], T = (...layers) => ({ id: 't', ratio: '4:5', layers });
describe('a brand’s earlier visuals', () => {
  it('its pictures, once each, versions included; not effects, faint ones, small ones or logos', () => {
    const b = { logos: [{ src: `http://x/api/media/${id(9)}.png` }], templates: [{ ...T(img(1), img(1), img(2, { blend: 'screen' }), img(3, { op: 0.4 }), img(4, { w: 90, h: 90 }), img(9), { type: 'text', text: 'a' }), versions: [T(img(5))] }, T(img(6, { hidden: true }), img(7, { blend: 'normal' }))] };
    expect(brandPictures(b, [], dims)).toEqual([id(1), id(5), id(7)]);
  });
  it('without any in its templates, those of its designs, but not the AI’s own', () => {
    const d = [{ ratio: '4:5', pages: [{ layers: [img(1, { name: 'AI image' }), img(2, { name: 'Element' }), img(3, { name: 'coins' })] }] }]; expect(brandPictures({ templates: [] }, d, dims)).toEqual([id(3)]); expect(brandPictures({ templates: [T(img(8))] }, d, dims)).toEqual([id(8)]);
  });
  it('48 at most', () => expect(brandPictures({ templates: [T(...Array.from({ length: 80 }, (_, i) => img(i)))] }, [], dims)).toHaveLength(48));
  it('the key changes only when the pictures do', () => { expect(visualKey([id(1), id(2)])).toBe(visualKey([id(2), id(1)])); expect(visualKey([id(1)])).not.toBe(visualKey([id(2)])); });
  const V = { element: 'Glossy 3D', scene: 'Dark', pictures: [{ id: 'a', kind: 'element', what: 'stacked gold bars' }, { id: 'b', kind: 'scene', what: 'a mosque at night' }, { id: 'c', kind: 'element', what: 'blue glass coins' }, { id: 'd', kind: 'element', what: 'blue metal candlesticks' }, { id: 'e', kind: 'element', what: 'copper number' }] };
  it('refers to the closest visuals of the same kind, three at most', () => {
    expect(pickRefs(V, 'A pile of shiny coins and candlesticks', true).ids).toEqual(['c', 'd', 'a']); expect(pickRefs(V, 'A Christmas tree', true).ids).toHaveLength(3); expect(pickRefs(V, 'The sea', false)).toEqual({ ids: ['b'], look: 'Dark' }); expect(pickRefs(V, 'x', true).look).toBe('Glossy 3D');
    expect(pickRefs(null, 'x', true)).toEqual({ ids: [], look: '' });
  });
  it('tells the Agent what they are', () => { expect(forAgentVisuals(V)).toEqual({ elementStyle: 'Glossy 3D', sceneStyle: 'Dark', made: ['stacked gold bars', 'a mosque at night', 'blue glass coins', 'blue metal candlesticks', 'copper number'] }); expect(forAgentVisuals(null)).toBeUndefined(); });
});
