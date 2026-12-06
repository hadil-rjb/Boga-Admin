/* Approval of a planned post, from its preview in the planner: Approve, or Request changes as comments.
   The decision lives on the post as `approval` ({ state, note, comments, by, at, was }). A comment says what it is
   about (design, caption, time, other) and can be pinned on a slide (x, y in % of the image, page) or quote the
   caption. Asking for changes holds a scheduled post as a Draft so it doesn't go out; approving it puts it back as
   it was. Pure, no DOM. */

const GONE = ['published', 'partial', 'publishing'];
export const ABOUT = ['design', 'caption', 'time', 'other'];

/** Can this post still be approved or sent back? (not once it went out; automation runs have their own approval) */
export const canReview = (p) => !p.auto && p.status !== 'Published' && !(p.publish && GONE.includes(p.publish.state));

/** Where the post stands: pending (nobody decided yet), approved, changes, or done (published) */
export function approvalOf(p) {
  if (p.status === 'Published' || (p.publish && GONE.includes(p.publish.state))) return { state: 'done' };
  return p.approval && p.approval.state ? { ...p.approval } : { state: 'pending' };
}

/** The change requests on a post, oldest first (a note from before comments existed reads as one "other" comment) */
export function commentsOf(p) {
  const a = p.approval; if (!a) return [];
  if (Array.isArray(a.comments)) return a.comments;
  return a.state === 'changes' && a.note ? [{ id: 'c1', about: 'other', text: a.note, by: a.by, at: a.at }] : [];
}

/** How many change requests are still open */
export const openCount = (p) => commentsOf(p).filter((c) => !c.done).length;

/** A copy of the post, approved; a post held for changes goes back to the status it had. The comments stay, for the
    record, and the ones still open count as fixed by whoever approved. */
export function approve(p, by, now = new Date()) {
  const held = p.approval && p.approval.state === 'changes' && p.approval.was, at = now.toISOString();
  const cs = commentsOf(p).map((c) => (c.done ? c : { ...c, done: true, doneBy: by, doneAt: at }));
  return { ...p, status: held || p.status, approval: { state: 'approved', by, at, ...(cs.length ? { comments: cs } : {}) } };
}

const clean = (c) => {
  const o = { about: ABOUT.includes(c.about) ? c.about : 'other', text: String(c.text || '').trim() };
  if (c.quote) o.quote = String(c.quote).trim().slice(0, 200);
  if (Number.isFinite(c.x) && Number.isFinite(c.y)) { o.x = Math.max(0, Math.min(100, +c.x.toFixed(2))); o.y = Math.max(0, Math.min(100, +c.y.toFixed(2))); o.page = c.page | 0; o.about = 'design'; }
  return o;
};

/** A copy of the post sent back with comments (or one note); they add to the comments already there.
    A scheduled post is held as a Draft until it's approved. */
export function requestChanges(p, input, by, now = new Date()) {
  const was = (p.approval && p.approval.state === 'changes' && p.approval.was) || p.status, at = now.toISOString();
  const add = (Array.isArray(input) ? input : [{ about: 'other', text: input }]).map(clean).filter((c) => c.text);
  const prev = commentsOf(p), n = prev.reduce((m, c) => Math.max(m, +String(c.id).slice(1) || 0), 0);
  const comments = [...prev, ...add.map((c, i) => ({ id: 'c' + (n + i + 1), ...c, by, at }))];
  return { ...p, status: p.status === 'Scheduled' ? 'Draft' : p.status, approval: { state: 'changes', note: comments.filter((c) => !c.done).map((c) => c.text).join('\n'), comments, by, at, was } };
}

/** A copy of the post with one comment marked fixed (or open again) */
export function resolveComment(p, id, done, by, now = new Date()) {
  const comments = commentsOf(p).map((c) => (c.id !== id ? c : done ? { ...c, done: true, doneBy: by, doneAt: now.toISOString() } : (({ done: _d, doneBy: _b, doneAt: _a, ...rest }) => rest)(c)));
  return { ...p, approval: { ...p.approval, comments, note: comments.filter((c) => !c.done).map((c) => c.text).join('\n') } };
}

/** A copy of the post without one comment; removing the last one of a change request withdraws it (the post gets
    back the status it had and waits for review again) */
export function deleteComment(p, id) {
  const comments = commentsOf(p).filter((c) => c.id !== id), a = p.approval || {};
  if (!comments.length && a.state === 'changes') { const { approval: _a, ...rest } = p; return { ...rest, status: a.was || p.status }; }
  return { ...p, approval: { ...a, comments, note: comments.filter((c) => !c.done).map((c) => c.text).join('\n') } };
}
