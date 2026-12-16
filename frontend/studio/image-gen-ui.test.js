import { describe, expect, it } from 'vitest';
import { fitInside, placeBackground } from './image-gen-ui.js';
const W = 1080, H = 1350, R = (id, o = {}) => ({ id, type: 'rect', x: 0, y: 0, w: W, h: H, fill: '#fff', ...o }), T = { id: 't', type: 'text', x: 50, y: 50, w: 400, h: 90, text: 'Hi' }, img = { id: 'n', type: 'image', fill: 'url(x)' };
const ids = (L) => L.map((l) => l.id);
describe('placeBackground', () => {
  it('goes over what covers the page and under the content', () => {
    expect(ids(placeBackground([R('a'), T], img, [W, H]))).toEqual(['a', 'n', 't']);
    expect(ids(placeBackground([T], img, [W, H]))).toEqual(['n', 't']);
    expect(ids(placeBackground([], img, [W, H]))).toEqual(['n']);
  });
  it('keeps a card or a picture that does not fill the page in front', () => {
    expect(ids(placeBackground([R('a'), R('card', { x: 80, y: 80, w: 500, h: 500 }), T], img, [W, H]))).toEqual(['a', 'n', 'card', 't']);
  });
  it('replaces the background it set before, and fills the page', () => {
    const one = placeBackground([R('a'), T], { ...img, id: 'old' }, [W, H]), two = placeBackground(one, img, [W, H]);
    expect(ids(two)).toEqual(['a', 'n', 't']); expect(two[1]).toMatchObject({ x: 0, y: 0, w: W, h: H, locked: true });
  });
});
it('fitInside centers within 70% of the page', () => {
  expect(fitInside([1600, 900], [1000, 1000])).toEqual({ x: 150, y: 303, w: 700, h: 394 });
  const tall = fitInside([900, 1600], [1600, 900]); expect(tall.h).toBe(630);
});
