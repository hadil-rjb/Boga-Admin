/* ============================================================
   Studio Content UI: the Content board (#/content) and, in later tasks, the content page, AI rail and Send to Studio.
   installContent(ctx) registers PAGES.content and the ACT.ct* actions. The board shows one column per status
   (content-model columns()), cards you drag between them (canMove() decides; a refusal snaps back with a toast),
   a title search and network chips. Under 768px the CSS turns the columns into a list grouped by status.
   ============================================================ */
import { columns, canMove, newContent, designGone } from './content-model.js';

export function installContent(ctx) {
  const { S, ACT, PAGES, ic, esc, toast, user, brand, saveContent, persist, PLATFORMS } = ctx;
  const B = { q: '', pf: new Set() }; // board filters
  const approveOn = () => !!(brand() || {}).approveContent;
  const role = () => (persist.readOnly ? 'viewer' : user.role);
  const list = () => S.contents || [];
  const find = (id) => list().find((c) => c.id === id);
  const initials = (n) => { const w = String(n || '').trim().split(/\s+/).filter(Boolean); return w.length ? (w[0][0] + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase() : '?'; };
  const netIc = (k) => PLATFORMS[k] ? `<span class="pf" title="${esc(PLATFORMS[k].n)}" style="background:${PLATFORMS[k].c}">${ic('net_' + k, 12)}</span>` : '';
  const goto = (id) => { location.hash = '#/content/' + id; };
  const rerender = () => { const h = location.hash.split('/'); if (h[1] === 'content' && !h[2] && ctx.route) ctx.route(); };

  function card(c) {
    const b = c.brief || {}, n = (c.slides || []).length, fmt = b.format === 'carousel' ? 'Carousel' + (n ? ' · ' + n + ' slide' + (n > 1 ? 's' : '') : '') : 'Single';
    const changes = c.review && c.review.note, gone = designGone(c, S.designs), drag = role() !== 'viewer';
    return `<div class="ct-card" ${drag ? 'draggable="true"' : ''} data-ctdrag="${esc(c.id)}" data-act="ctOpen" data-cid="${esc(c.id)}" tabindex="0" role="button" aria-label="Open ${esc(c.title || 'Untitled content')}">
      <b class="ct-t">${esc(c.title || 'Untitled content')}</b>
      ${changes ? `<span class="ct-badge warn">Changes requested</span>` : ''}${gone ? `<span class="ct-badge off">Design deleted</span>` : ''}
      <div class="ct-meta"><span class="xs-t muted">${fmt}</span><span class="pfs">${(b.pf || []).map(netIc).join('')}</span><span class="ct-by" title="${esc(c.by || '')}">${esc(initials(c.by))}</span></div>
    </div>`;
  }

  function board() {
    const q = B.q.trim().toLowerCase(), all = list();
    const show = (c) => (!q || String(c.title || '').toLowerCase().includes(q)) && (!B.pf.size || ((c.brief || {}).pf || []).some((k) => B.pf.has(k)));
    const nets = Object.keys(PLATFORMS).filter((k) => all.some((c) => ((c.brief || {}).pf || []).includes(k)));
    const cols = columns(approveOn());
    const chips = nets.map((k) => `<button class="chip ${B.pf.has(k) ? 'on' : ''}" data-act="ctNet" data-k="${k}" aria-pressed="${B.pf.has(k)}">${esc(PLATFORMS[k].n)}</button>`).join('');
    return `<div class="ct-bar"><label class="lib-q">${ic('search', 16)}<input id="ctq" type="search" placeholder="Search content" value="${esc(B.q)}" aria-label="Search content"></label>
      <div class="chips ct-nets">${chips}</div></div>
    <div class="ct-board" style="--cols:${cols.length}">${cols.map(({ status, label }) => {
      // a card whose status has no column (In review with approval off) shows in Writing, its stored status unchanged
      const L = all.filter((c) => (c.status === status || (status === 'Writing' && !cols.some((k) => k.status === c.status))) && show(c));
      return `<section class="ct-col" data-ctcol="${esc(status)}" aria-label="${esc(label)}"><header><b>${esc(label)}</b><span class="ct-n">${L.length}</span></header>
        <div class="ct-list">${L.map(card).join('') || '<p class="ct-nil xs-t muted">Nothing here</p>'}</div></section>`;
    }).join('')}</div>`;
  }

  function placeholder(id) {
    const c = find(id);
    return `<div class="ct-page"><a class="btn ghost sm" href="#/content">${ic('chevL', 16)}Back to Content</a>
      <h2 style="font:600 20px var(--jak);margin:16px 0 4px">${c ? esc(c.title || 'Untitled content') : 'Content not found'}</h2>
      ${c ? `<p class="muted sm-t">${esc(c.status)}</p>` : ''}</div>`;
  }

  PAGES.content = {
    t: 'Content', s: 'Plan and write posts before you design them',
    actions: () => (persist.readOnly ? '' : `<button class="btn primary" data-act="ctNew">${ic('plus')}New content</button>`),
    view: (arg) => (arg ? placeholder(arg) : board()),
  };

  ACT.ctNew = () => {
    if (persist.readOnly) return toast('View only: ask an admin or editor to add content');
    const c = newContent({ title: 'Untitled content', by: user.name, brand: brand() });
    saveContent(c); goto(c.id);
  };
  ACT.ctOpen = (a) => { if (a.dataset.cid) goto(a.dataset.cid); };
  /* Idea → Writing, then open it */
  ACT.ctWrite = (a, e) => {
    e && e.preventDefault && e.preventDefault();
    const c = find(a.dataset.cid);
    if (!c) return toast('Switch to that brand to write this idea');
    if (c.status === 'Idea') {
      const m = canMove(c, 'Writing', { role: role(), approveRequired: approveOn() });
      if (!m.ok) return toast(m.reason);
      c.status = 'Writing'; saveContent(c);
    }
    goto(c.id);
  };
  ACT.ctNet = (a) => { const k = a.dataset.k; B.pf.has(k) ? B.pf.delete(k) : B.pf.add(k); rerender(); };

  document.addEventListener('input', (e) => {
    if (e.target.id !== 'ctq') return;
    B.q = e.target.value; const p = e.target.selectionStart; rerender();
    const n = document.getElementById('ctq'); if (n) { n.focus(); n.setSelectionRange(p, p); }
  });
  document.addEventListener('keydown', (e) => { // Enter on a focused card opens it
    const c = e.target.closest && e.target.closest('.ct-card');
    if (c && e.target === c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); goto(c.dataset.cid); }
  });

  /* drag a card to another column: canMove decides, a refusal leaves it where it was and says why */
  document.addEventListener('dragstart', (e) => {
    const c = e.target.closest && e.target.closest('[data-ctdrag]'); if (!c) return;
    e.dataTransfer.setData('text/content', c.dataset.ctdrag); e.dataTransfer.effectAllowed = 'move'; c.classList.add('dragging');
  });
  document.addEventListener('dragend', () => document.querySelectorAll('.ct-card.dragging,.ct-col.over').forEach((x) => x.classList.remove('dragging', 'over')));
  document.addEventListener('dragover', (e) => {
    const col = e.target.closest && e.target.closest('.ct-col'); if (!col || !e.dataTransfer || ![...e.dataTransfer.types].includes('text/content')) return;
    e.preventDefault(); document.querySelectorAll('.ct-col.over').forEach((x) => x !== col && x.classList.remove('over')); col.classList.add('over');
  });
  document.addEventListener('drop', (e) => {
    const col = e.target.closest && e.target.closest('.ct-col'); if (!col || !e.dataTransfer || ![...e.dataTransfer.types].includes('text/content')) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const c = find(e.dataTransfer.getData('text/content')), to = col.dataset.ctcol;
    document.querySelectorAll('.ct-col.over').forEach((x) => x.classList.remove('over'));
    if (!c || c.status === to) return;
    const approve = approveOn(), m = canMove(c, to, { role: role(), approveRequired: approve });
    if (!m.ok) { toast(m.reason); return rerender(); }
    c.status = to;
    if (to === 'Approved' && approve) c.review = { ...(c.review || {}), by: user.name, at: Date.now(), note: '' };
    saveContent(c); rerender();
  });
}
