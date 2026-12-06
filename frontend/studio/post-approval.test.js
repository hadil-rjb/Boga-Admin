import { describe, it, expect } from 'vitest';
import { approvalOf, approve, requestChanges, canReview, commentsOf, openCount, resolveComment, deleteComment } from './post-approval.js';

const NOW = new Date('2026-12-06T10:00:00Z');

describe('approvalOf', () => {
  it('a post nobody looked at waits for review', () => {
    expect(approvalOf({ status: 'Scheduled' }).state).toBe('pending');
  });
  it('reads a decision already made', () => {
    expect(approvalOf({ status: 'Draft', approval: { state: 'changes', note: 'Fix the date' } })).toMatchObject({ state: 'changes', note: 'Fix the date' });
  });
  it('a published post is past review', () => {
    expect(approvalOf({ status: 'Published' }).state).toBe('done');
  });
});

describe('requestChanges', () => {
  it('holds a scheduled post as a draft so it does not go out, and keeps the note', () => {
    const p = requestChanges({ status: 'Scheduled' }, 'Wrong logo', 'Hadil', NOW);
    expect(p.status).toBe('Draft');
    expect(p.approval).toMatchObject({ state: 'changes', note: 'Wrong logo', by: 'Hadil', at: NOW.toISOString(), was: 'Scheduled' });
    expect(p.approval.comments).toEqual([{ id: 'c1', about: 'other', text: 'Wrong logo', by: 'Hadil', at: NOW.toISOString() }]);
  });
  it('a draft stays a draft', () => {
    expect(requestChanges({ status: 'Draft' }, '', 'A', NOW)).toMatchObject({ status: 'Draft', approval: { was: 'Draft' } });
  });
  it('asking twice keeps the status it had before the first request', () => {
    const once = requestChanges({ status: 'Scheduled' }, 'a', 'A', NOW);
    expect(requestChanges(once, 'b', 'A', NOW).approval.was).toBe('Scheduled');
  });
  it('trims the note', () => {
    expect(requestChanges({ status: 'Draft' }, '  Shorter caption  ', 'A', NOW).approval.note).toBe('Shorter caption');
  });
});

describe('approve', () => {
  it('marks the post approved and keeps its status', () => {
    const p = approve({ status: 'Scheduled' }, 'Hadil', NOW);
    expect(p.status).toBe('Scheduled');
    expect(p.approval).toEqual({ state: 'approved', by: 'Hadil', at: NOW.toISOString() });
  });
  it('keeps the comments for the record', () => {
    const held = requestChanges({ status: 'Draft' }, 'x', 'A', NOW);
    const ok = approve(held, 'B', NOW);
    expect(ok.approval.comments).toHaveLength(1);
    expect(ok.approval.comments[0]).toMatchObject({ done: true, doneBy: 'B' });
    expect(openCount(ok)).toBe(0);
  });
  it('puts a post held for changes back on the schedule', () => {
    const held = requestChanges({ status: 'Scheduled' }, 'x', 'A', NOW);
    expect(approve(held, 'B', NOW).status).toBe('Scheduled');
  });
  it('a draft that was a draft before stays a draft', () => {
    const held = requestChanges({ status: 'Draft' }, 'x', 'A', NOW);
    expect(approve(held, 'B', NOW).status).toBe('Draft');
  });
  it('does not change the post it was given', () => {
    const p = { status: 'Scheduled' };
    approve(p, 'A', NOW);
    expect(p).toEqual({ status: 'Scheduled' });
  });
});

describe('canReview', () => {
  it('only posts that have not gone out', () => {
    expect(canReview({ status: 'Scheduled' })).toBe(true);
    expect(canReview({ status: 'Draft' })).toBe(true);
    expect(canReview({ status: 'Published' })).toBe(false);
    expect(canReview({ status: 'Scheduled', publish: { state: 'publishing' } })).toBe(false);
  });
  it('automation runs are reviewed through their own approval', () => {
    expect(canReview({ status: 'In Review', auto: { id: 'a' } })).toBe(false);
  });
});

describe('comments', () => {
  it('a pin on the image is a design comment, kept inside the image', () => {
    const p = requestChanges({ status: 'Draft' }, [{ about: 'caption', text: 'Logo too small', x: 120.456, y: 33.333, page: 1 }], 'A', NOW);
    expect(p.approval.comments[0]).toMatchObject({ about: 'design', x: 100, y: 33.33, page: 1 });
  });
  it('keeps a caption quote, and drops empty comments', () => {
    const p = requestChanges({ status: 'Draft' }, [{ about: 'caption', text: 'Shorter', quote: ' New year, new goals ' }, { about: 'time', text: '  ' }], 'A', NOW);
    expect(p.approval.comments).toHaveLength(1);
    expect(p.approval.comments[0]).toMatchObject({ about: 'caption', quote: 'New year, new goals' });
  });
  it('a second request adds to the first, with new ids', () => {
    const once = requestChanges({ status: 'Draft' }, [{ about: 'design', text: 'a' }], 'A', NOW);
    const twice = requestChanges(once, [{ about: 'time', text: 'b' }], 'B', NOW);
    expect(twice.approval.comments.map((c) => [c.id, c.text, c.by])).toEqual([['c1', 'a', 'A'], ['c2', 'b', 'B']]);
  });
  it('an unknown topic is "other"', () => {
    expect(requestChanges({ status: 'Draft' }, [{ about: 'music', text: 'x' }], 'A', NOW).approval.comments[0].about).toBe('other');
  });
  it('reads a note saved before comments existed', () => {
    expect(commentsOf({ approval: { state: 'changes', note: 'Old note', by: 'A' } })).toEqual([{ id: 'c1', about: 'other', text: 'Old note', by: 'A', at: undefined }]);
  });
  it('marks a comment fixed and open again; the open count and note follow', () => {
    const p = requestChanges({ status: 'Draft' }, [{ about: 'design', text: 'a' }, { about: 'caption', text: 'b' }], 'A', NOW);
    const fixed = resolveComment(p, 'c1', true, 'B', NOW);
    expect(fixed.approval.comments[0]).toMatchObject({ done: true, doneBy: 'B' });
    expect(openCount(fixed)).toBe(1);
    expect(fixed.approval.note).toBe('b');
    const back = resolveComment(fixed, 'c1', false, 'B', NOW);
    expect(back.approval.comments[0].done).toBeUndefined();
    expect(openCount(back)).toBe(2);
  });
});

describe('deleteComment', () => {
  it('removes one comment and keeps the others', () => {
    const p = requestChanges({ status: 'Draft' }, [{ about: 'design', text: 'a' }, { about: 'caption', text: 'b' }], 'A', NOW);
    const q = deleteComment(p, 'c1');
    expect(q.approval.comments.map((c) => c.id)).toEqual(['c2']);
    expect(q.approval.note).toBe('b');
    expect(q.approval.state).toBe('changes');
  });
  it('removing the last one withdraws the request: the post is scheduled again', () => {
    const p = requestChanges({ status: 'Scheduled' }, 'only one', 'A', NOW);
    const q = deleteComment(p, 'c1');
    expect(q.approval).toBeUndefined();
    expect(q.status).toBe('Scheduled');
    expect(approvalOf(q).state).toBe('pending');
  });
  it('on an approved post the record just gets shorter', () => {
    const p = approve(requestChanges({ status: 'Draft' }, 'x', 'A', NOW), 'B', NOW);
    const q = deleteComment(p, 'c1');
    expect(q.approval.state).toBe('approved');
    expect(q.approval.comments).toEqual([]);
  });
});
