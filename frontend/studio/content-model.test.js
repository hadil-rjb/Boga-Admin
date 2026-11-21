import { describe, expect, it } from 'vitest';
import { columns, canMove, readyToSend, carouselSlides, ideaId, migrateIdeas, ideasFrom, designGone, newContent,
  starterSlides, editSlides, moveSlide, captionRoom, slideHint, statusMoves, newSlide, withBrandDefaults } from './content-model.js';

describe('content model', () => {
  it('approval off: hides In review and labels Approved as Ready', () => {
    expect(columns(false).map((c) => c.label)).toEqual(['Idea', 'Writing', 'Ready', 'In design']);
    expect(columns(true).map((c) => c.label)).toEqual(['Idea', 'Writing', 'In review', 'Approved', 'In design']);
  });
  it('only Owners approve', () => {
    const c = { status: 'In review', copy: { hook: 'h' }, brief: { message: 'm' } };
    expect(canMove(c, 'Approved', { role: 'editor', approveRequired: true })).toEqual({ ok: false, reason: 'Only Owners can approve content' });
    expect(canMove(c, 'Approved', { role: 'admin', approveRequired: true }).ok).toBe(true);
  });
  it('viewers move nothing', () => { expect(canMove({ status: 'Idea' }, 'Writing', { role: 'viewer', approveRequired: false }).ok).toBe(false); });
  it('approval off: Writing → Ready needs hook and key message', () => {
    expect(canMove({ status: 'Writing', copy: { hook: '' }, brief: { message: 'm' } }, 'Approved', { role: 'editor', approveRequired: false }))
      .toEqual({ ok: false, reason: 'Add a hook first' });
    expect(canMove({ status: 'Writing', copy: { hook: 'h' }, brief: { message: '' } }, 'Approved', { role: 'editor', approveRequired: false }).reason)
      .toBe('Add the key message first');
  });
  it('In review is unavailable when approval is off', () => {
    expect(canMove({ status: 'Writing' }, 'In review', { role: 'editor', approveRequired: false }).reason).toBe('Approval is off for this brand');
  });
  it('In design cannot be dragged to by hand', () => {
    expect(canMove({ status: 'Approved' }, 'In design', { role: 'admin', approveRequired: true }).reason).toBe('Use Send to Studio');
  });
  it('readyToSend respects approval', () => {
    const c = { status: 'Writing', copy: { hook: 'h' }, brief: { message: 'm' } };
    expect(readyToSend(c, true)).toEqual({ ok: false, missing: 'Needs approval from an Owner' });
    expect(readyToSend(c, false).ok).toBe(true);
    expect(readyToSend({ ...c, status: 'Approved' }, true).ok).toBe(true);
  });
  it('migrates ideas once, keyed by text', () => {
    const ideas = [{ t: 'Explain CPI', cat: 'Education', p: 66, tpl: 'quote' }];
    const first = migrateIdeas(ideas, []);
    expect(first).toHaveLength(1); expect(first[0]).toMatchObject({ id: ideaId('Explain CPI'), status: 'Idea', title: 'Explain CPI', cat: 'Education', p: 66, brief: { idea: 'Explain CPI', tpl: 'quote' } });
    expect(migrateIdeas(ideas, first)).toEqual([]);
  });
  it('ideasFrom lists only status Idea', () => {
    expect(ideasFrom([{ id: 'a', status: 'Idea', title: 'X', cat: 'Edu', brief: { tpl: 'quote' } }, { id: 'b', status: 'Writing', title: 'Y' }]))
      .toEqual([{ t: 'X', cat: 'Edu', p: 50, tpl: 'quote', cid: 'a' }]);
  });
  it('linked first and last slides follow hook and CTA until edited', () => {
    const c = { copy: { hook: 'H', cta: 'C' }, slides: [{ type: 'hook', title: '', linked: true }, { type: 'point', title: 'P' }, { type: 'cta', title: '', linked: true }] };
    expect(carouselSlides(c).map((s) => s.title)).toEqual(['H', 'P', 'C']);
    expect(c.slides[0].title).toBe('');
    const edited = { ...c, slides: [{ type: 'hook', title: 'mine', linked: false }, ...c.slides.slice(1)] };
    expect(carouselSlides(edited)[0].title).toBe('mine');
  });
  it('designGone when the linked design no longer exists', () => {
    expect(designGone({ status: 'In design', designId: 'd9' }, [{ id: 'd1' }])).toBe(true);
    expect(designGone({ status: 'In design', designId: 'd1' }, [{ id: 'd1' }])).toBe(false);
    expect(designGone({ status: 'Writing' }, [])).toBe(false);
  });
  it('newContent seeds from the brand', () => {
    const c = newContent({ by: 'u1', brand: { audience: 'SMEs', cta: 'Book a call' } });
    expect(c).toMatchObject({ status: 'Writing', by: 'u1', slides: [], comments: [], brief: { audience: 'SMEs', format: 'single' }, copy: { cta: 'Book a call' } });
    expect(c.id).toMatch(/^c[0-9a-z]+$/);
  });
});

describe('content page helpers', () => {
  it('a carousel starts with a linked hook, two points and a linked CTA', () => {
    const s = starterSlides();
    expect(s.map((x) => x.type)).toEqual(['hook', 'point', 'point', 'cta']);
    expect(s.map((x) => !!x.linked)).toEqual([true, false, false, true]);
    expect(new Set(s.map((x) => x.id)).size).toBe(4);
  });
  it('a linked slide that leaves its end keeps the text it showed and stops following', () => {
    const c = { copy: { hook: 'Hook!', cta: 'Book' }, slides: starterSlides() };
    const out = editSlides(c, (a) => moveSlide(a, 0, 2));
    expect(out[2]).toMatchObject({ type: 'hook', linked: false, title: 'Hook!' });
    expect(out[3].linked).toBe(true); // the CTA is still last
  });
  it('adding a slide before the CTA keeps both links', () => {
    const c = { copy: { hook: 'H', cta: 'C' }, slides: starterSlides() };
    const out = editSlides(c, (a) => { a.splice(a.length - 1, 0, newSlide()); return a; });
    expect(out.length).toBe(5);
    expect([out[0].linked, out[4].linked]).toEqual([true, true]);
  });
  it('moveSlide puts the slide at the target index', () => {
    expect(moveSlide(['a', 'b', 'c', 'd'], 0, 3)).toEqual(['b', 'c', 'd', 'a']);
    expect(moveSlide(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c']);
  });
  it('caption room uses the smallest limit of the chosen networks', () => {
    const L = { ig: 2200, x: 280, li: 3000 };
    expect(captionRoom('hello', ['ig', 'x'], L)).toEqual({ net: 'x', limit: 280, left: 275 });
    expect(captionRoom('x'.repeat(300), ['x'], L).left).toBe(-20);
    expect(captionRoom('hi', [], L)).toBeNull();
  });
  it('slide hint is soft and only past the limits', () => {
    expect(slideHint({ title: 'x'.repeat(60), body: 'y'.repeat(220) })).toBe('');
    expect(slideHint({ title: 'x'.repeat(61) })).toMatch(/title 61\/60/);
    expect(slideHint({ body: 'y'.repeat(221) })).toMatch(/body 221\/220/);
  });
  it('status moves follow canMove', () => {
    const c = { status: 'In review', copy: { hook: 'h' }, brief: { message: 'm' } };
    expect(statusMoves(c, { role: 'admin', approveRequired: false })).toEqual(['Idea', 'Writing', 'Approved']);
    expect(statusMoves({ status: 'Writing', copy: {}, brief: {} }, { role: 'editor', approveRequired: false })).toEqual(['Idea']);
    expect(statusMoves(c, { role: 'viewer', approveRequired: true })).toEqual([]);
  });
  it('In review with approval on: editors get no moves, Owners only Approved', () => {
    const c = { status: 'In review', copy: { hook: 'h' }, brief: { message: 'm' } };
    expect(statusMoves(c, { role: 'editor', approveRequired: true })).toEqual([]);
    expect(statusMoves(c, { role: 'admin', approveRequired: true })).toEqual(['Approved']);
    expect(statusMoves({ ...c, copy: { hook: '' } }, { role: 'admin', approveRequired: true })).toEqual([]);
  });
  it('brand defaults fill only empty audience and CTA', () => {
    const brand = { audience: 'Founders', cta: 'Book a call' };
    const c = { id: 'c1', brief: { audience: '', message: 'm' }, copy: { hook: 'h', cta: '  ' } };
    const out = withBrandDefaults(c, brand);
    expect(out.brief).toEqual({ audience: 'Founders', message: 'm' });
    expect(out.copy).toEqual({ hook: 'h', cta: 'Book a call' });
    expect(c.brief.audience).toBe(''); // pure
    const kept = withBrandDefaults({ brief: { audience: 'Mine' }, copy: { cta: 'Mine too' } }, brand);
    expect([kept.brief.audience, kept.copy.cta]).toEqual(['Mine', 'Mine too']);
    expect(withBrandDefaults({}, {}).copy).toEqual({});
  });
});
