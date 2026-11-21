/* ============================================================
   Studio Content: the model behind the Content board and page, with no DOM.
   A Content is one piece of writing (brief, copy, carousel slides) that moves Idea → Writing → (In review →)
   Approved → In design and is then sent to a design. columns() gives the board, canMove() and readyToSend() the
   status rules (Owners approve, viewers read only), carouselSlides() the slide texts with the first and last
   slide following hook and CTA until edited, and migrateIdeas()/ideasFrom() keep the old idea list and contents
   in step (contents are the source of truth). Pure, unit-tested (content-model.test.js).
   ============================================================ */

export const STATUSES = ['Idea', 'Writing', 'In review', 'Approved', 'In design'];
export const SLIDE_TYPES = ['hook', 'point', 'quote', 'stat', 'cta'];
export const OBJECTIVES = ['Awareness', 'Engagement', 'Traffic', 'Leads', 'Sales'];

const str = (v) => (v == null ? '' : String(v));

/** A blank piece of content in Writing, seeded with the brand's audience and call to action */
export function newContent({ title = '', by, brand = {} } = {}) {
  const now = Date.now();
  return {
    id: 'c' + Math.random().toString(36).slice(2, 10),
    title, status: 'Writing',
    brief: { idea: '', objective: '', audience: str(brand.audience), message: '', format: 'single', pf: [] },
    copy: { hook: '', body: '', cta: str(brand.cta), caption: '' },
    slides: [], review: {}, comments: [],
    by, at: now, upd: now,
  };
}

/** The board's columns; with approval off In review is hidden and Approved reads Ready */
export function columns(approveRequired) {
  return STATUSES
    .filter((s) => approveRequired || s !== 'In review')
    .map((status) => ({ status, label: !approveRequired && status === 'Approved' ? 'Ready' : status }));
}

const hasHook = (c) => !!str(c && c.copy && c.copy.hook).trim();
const hasMessage = (c) => !!str(c && c.brief && c.brief.message).trim();

/** Whether a card may move to a status: { ok: true } or { ok: false, reason } */
export function canMove(c, to, { role, approveRequired } = {}) {
  if (role === 'viewer') return { ok: false, reason: "Viewers can't change content" };
  if (to === 'In design') return { ok: false, reason: 'Use Send to Studio' };
  if (to === 'In review' && !approveRequired) return { ok: false, reason: 'Approval is off for this brand' };
  if (to === 'Approved') {
    if (approveRequired && role !== 'admin') return { ok: false, reason: 'Only Owners can approve content' };
    if (!hasHook(c)) return { ok: false, reason: 'Add a hook first' };
    if (!hasMessage(c)) return { ok: false, reason: 'Add the key message first' };
  }
  return { ok: true };
}

/** Whether the content can be sent to Studio: { ok: true } or { ok: false, missing } */
export function readyToSend(c, approveRequired) {
  if (!hasHook(c)) return { ok: false, missing: 'Add a hook first' };
  if (!hasMessage(c)) return { ok: false, missing: 'Add the key message first' };
  if (approveRequired && c.status !== 'Approved' && c.status !== 'In design') return { ok: false, missing: 'Needs approval from an Owner' };
  return { ok: true };
}

/** The slides with fresh objects; a linked first slide shows the hook and a linked last slide the CTA */
export function carouselSlides(c) {
  const slides = (c.slides || []).map((s) => ({ ...s }));
  const hook = c.copy && c.copy.hook, cta = c.copy && c.copy.cta;
  if (slides.length && slides[0].linked) slides[0].title = str(hook);
  const last = slides.length - 1;
  if (last >= 0 && slides[last].linked) slides[last].title = str(cta);
  return slides;
}

/** A stable id for an idea from its text (djb2, base36), so migrating twice adds nothing */
export function ideaId(text) {
  let h = 5381; const s = str(text);
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return 'ci' + h.toString(36);
}

/** The contents to add for ideas not yet migrated (matched by ideaId) */
export function migrateIdeas(ideas, contents) {
  const have = new Set((contents || []).map((c) => c.id));
  const now = Date.now(), out = [];
  for (const i of ideas || []) {
    const id = ideaId(i.t);
    if (have.has(id)) continue;
    have.add(id);
    out.push({
      id, title: i.t, status: 'Idea', cat: i.cat, p: i.p,
      brief: { idea: i.t, objective: '', audience: '', message: '', format: 'single', pf: [], tpl: i.tpl },
      copy: { hook: '', body: '', cta: '', caption: '' },
      slides: [], review: {}, comments: [], at: now, upd: now,
    });
  }
  return out;
}

/** The idea list (S.ideas) derived from contents still in status Idea */
export function ideasFrom(contents) {
  return (contents || []).filter((c) => c.status === 'Idea')
    .map((c) => ({ t: c.title, cat: c.cat, p: c.p ?? 50, tpl: c.brief && c.brief.tpl, cid: c.id }));
}

/** True when the content points at a design that no longer exists */
export function designGone(c, designs) {
  return !!c.designId && !(designs || []).some((d) => d.id === c.designId);
}
