/* ============================================================
   Studio Content UI: the Content board (#/content), the content page (#/content/:id) and, in later tasks, the AI rail
   and Send to Studio.
   installContent(ctx) registers PAGES.content and the ACT.ct* actions. The board shows one column per status
   (content-model columns()), cards you drag between them (canMove() decides; a refusal snaps back with a toast),
   a title search and network chips. Under 768px the CSS turns the columns into a list grouped by status.
   ============================================================ */
import { STATUSES, SLIDE_TYPES, OBJECTIVES, columns, canMove, newContent, designGone, readyToSend, carouselSlides, newSlide, starterSlides, editSlides, moveSlide, captionRoom, slideHint, statusMoves, withBrandDefaults } from './content-model.js';

export function installContent(ctx) {
  const { S, ACT, PAGES, ic, esc, toast, modal, user, brand, saveContent, persist, PLATFORMS } = ctx;
  const B = { q: '', pf: new Set() }; // board filters
  const approveOn = () => !!(brand() || {}).approveContent;
  const role = () => (persist.readOnly ? 'viewer' : user.role);
  const list = () => S.contents || [];
  const find = (id) => list().find((c) => c.id === id);
  const initials = (n) => { const w = String(n || '').trim().split(/\s+/).filter(Boolean); return w.length ? (w[0][0] + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase() : '?'; };
  const netIc = (k) => PLATFORMS[k] ? `<span class="pf" title="${esc(PLATFORMS[k].n)}" style="background:${PLATFORMS[k].c}">${ic('net_' + k, 12)}</span>` : '';
  const goto = (id) => { location.hash = '#/content/' + id; };
  /** Fills an empty brief audience and CTA from the brand (never overwrites); true when something changed */
  const fillDefaults = (c) => {
    const n = withBrandDefaults(c, brand()), changed = n.brief.audience !== (c.brief || {}).audience || n.copy.cta !== (c.copy || {}).cta;
    if (changed) { c.brief = n.brief; c.copy = n.copy; }
    return changed;
  };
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

  /* ============================================================
     The content page (#/content/:id): header (title, status, Saved, Send to Studio), Brief, Copy, Slides (carousel)
     and Review/Comments, with an empty AI rail (data-ct-rail) beside it. Typing changes the content at once and saves
     600 ms after the last keystroke, without re-rendering (focus and caret stay); only the dependent bits update.
     Clicks (chips, format, slides, status) save at once and repaint the page in place (the rail node is kept).
     ============================================================ */
  const P = { id: null, t: 0, dirty: null, open: {}, mounted: [] };
  const LIMITS = ctx.CAPTION_LIMITS || {};
  const FIELDS = new Set(['title', 'brief.idea', 'brief.audience', 'brief.message', 'copy.hook', 'copy.body', 'copy.cta', 'copy.caption']);
  const label = (s) => (!approveOn() && s === 'Approved' ? 'Ready' : s);
  const getP = (o, path) => path.split('.').reduce((x, k) => (x == null ? x : x[k]), o);
  const setP = (o, path, v) => { const ks = path.split('.'), last = ks.pop(); ks.reduce((x, k) => (x[k] = x[k] && typeof x[k] === 'object' ? x[k] : {}), o)[last] = v; };
  const capWord = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const when = (t) => (t ? new Date(t).toLocaleString('en', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
  const pageEl = () => document.querySelector('.ct-page[data-cid]');
  const cur = (a) => { const el = a && a.closest && a.closest('.ct-page[data-cid]'); return el ? find(el.dataset.cid) : null; };
  const opts = () => ({ role: role(), approveRequired: approveOn() });
  /** may the current user change this content? (viewers never; while In review, only Owners) */
  const canEdit = (c) => !!c && role() !== 'viewer' && !(approveOn() && c.status === 'In review' && role() !== 'admin');
  /** approved with approval on: fields stay read-only until the user confirms it goes back to Writing */
  const locked = (c) => !!c && approveOn() && c.status === 'Approved' && canEdit(c);
  const ro = (c) => (!canEdit(c) || locked(c) ? 'readonly' : '');
  const dis = (c) => (canEdit(c) ? '' : 'disabled');

  /* ---------- saving ---------- */
  const setSaved = (t) => { const el = document.querySelector('[data-ct-saved]'); if (el) el.textContent = t; };
  function flush() {
    clearTimeout(P.t); P.t = 0; if (!P.dirty) return;
    const c = find(P.dirty); P.dirty = null; if (c) saveContent(c); setSaved('Saved');
  }
  function queue(c) { P.dirty = c.id; setSaved('Saving…'); clearTimeout(P.t); P.t = setTimeout(flush, 600); }
  function commit(c) { clearTimeout(P.t); P.t = 0; P.dirty = null; saveContent(c); setSaved('Saved'); }
  addEventListener('hashchange', flush); addEventListener('pagehide', flush);

  /* ---------- pieces ---------- */
  function statusMenu(c) {
    const moves = statusMoves(c, opts()), now = `<span class="ct-dot" data-s="${esc(c.status)}"></span>${esc(label(c.status))}`;
    // an Owner reviewing: Approve (a move) or Request changes (a note, then Writing), nothing that skips the note
    const reviewing = approveOn() && c.status === 'In review' && role() === 'admin';
    if (!moves.length && !reviewing) return `<span class="chip ct-stat">${now}</span>`;
    return `<div class="dd ct-st"><button type="button" class="ddb" data-act="ddt" aria-haspopup="true" aria-label="Status: ${esc(label(c.status))}. Change status"><span class="grow">${now}</span>${ic('chevD', 16)}</button>
      <div class="ddm" hidden>${moves.map((s) => `<button type="button" data-act="ctSetStatus" data-to="${esc(s)}">${c.status === 'In review' && s === 'Approved' ? 'Approve' : 'Move to ' + esc(label(s))}</button>`).join('')}${reviewing ? '<button type="button" data-act="ctReqChanges">Request changes</button>' : ''}</div></div>`;
  }
  function sendBtn(c) {
    const r = readyToSend(c, approveOn()), why = role() === 'viewer' ? 'View only' : r.ok ? '' : r.missing;
    return `<span class="ct-send" data-ct-send-wrap title="${esc(why)}"><button type="button" class="btn primary sm" data-act="ctSend" data-ct-send data-cid="${esc(c.id)}" ${why ? 'disabled aria-disabled="true"' : ''}>Send to Studio${ic('chevR', 16)}</button></span>`;
  }
  function capInfo(c) {
    const r = captionRoom((c.copy || {}).caption, (c.brief || {}).pf, LIMITS);
    if (!r) return { t: 'Pick networks in the brief to see the limit', cls: '' };
    const n = PLATFORMS[r.net] ? PLATFORMS[r.net].n : r.net;
    return r.left >= 0 ? { t: `${r.left.toLocaleString('en')} left (${n})`, cls: r.left < r.limit * 0.1 ? 'near' : '' } : { t: `${(-r.left).toLocaleString('en')} over (${n})`, cls: 'over' };
  }
  const briefSum = (c) => { const b = c.brief || {}; return [b.objective, b.format === 'carousel' ? 'Carousel' : 'Single', (b.pf || []).filter((k) => PLATFORMS[k]).map((k) => PLATFORMS[k].n).join(', '), b.message].filter(Boolean).join(' · '); };
  const copySum = (c) => String((c.copy || {}).hook || '').trim() || 'No hook yet';
  const netList = (pf) => { const L = Object.keys(PLATFORMS).filter((k) => (S.platforms || {})[k] || pf.includes(k)); return L.length ? L : Object.keys(PLATFORMS); };

  function sec(key, title, sum, body, openDef) {
    const open = key in P.open ? P.open[key] : openDef;
    return `<details class="ct-sec card" data-ct-sec="${key}" ${open ? 'open' : ''}><summary><b>${title}</b><span class="ct-sum xs-t muted" data-ct-sum="${key}">${esc(sum)}</span>${ic('chevD', 16, 'ct-chev')}</summary><div class="ct-sb">${body}</div></details>`;
  }
  function field(c, path, lab, { area, req, ph, rows = 3, extra = '' } = {}) {
    const id = 'ctf-' + path.replace('.', '-'), v = getP(c, path) || '';
    const a = `id="${id}" data-ctf="${path}" placeholder="${esc(ph || '')}" ${ro(c)}${req ? ' aria-required="true"' : ''}`;
    return `<div class="ct-f" data-ct-field="${path}"><div class="ct-fl"><label for="${id}">${lab}${req ? '<i class="ct-req" aria-hidden="true">*</i>' : ''}</label><span class="ct-fx" data-ct-fx="${path}"></span>${extra}</div>
      ${area ? `<textarea class="inp ta" rows="${rows}" ${a}>${esc(v)}</textarea>` : `<input class="inp" ${a} value="${esc(v)}">`}</div>`;
  }

  function briefSec(c) {
    const b = c.brief || {}, pf = b.pf || [], d = dis(c), carousel = b.format === 'carousel';
    const obj = `<div class="ct-f"><div class="ct-fl"><span class="ct-lab" id="ctObjL">Objective</span></div><div class="chips" role="group" aria-labelledby="ctObjL">${OBJECTIVES.map((o) => `<button type="button" class="chip ${b.objective === o ? 'on' : ''}" data-act="ctObj" data-v="${esc(o)}" aria-pressed="${b.objective === o}" ${d}>${esc(o)}</button>`).join('')}</div></div>`;
    const fmt = `<div class="ct-f"><div class="ct-fl"><span class="ct-lab" id="ctFmtL">Format</span></div><div class="seg ct-fmt" role="group" aria-labelledby="ctFmtL">${[['single', 'Single'], ['carousel', 'Carousel']].map(([v, l]) => `<button type="button" class="${(v === 'carousel') === carousel ? 'on' : ''}" data-act="ctFmt" data-v="${v}" aria-pressed="${(v === 'carousel') === carousel}" ${d}>${l}</button>`).join('')}</div></div>`;
    const nets = `<div class="ct-f"><div class="ct-fl"><span class="ct-lab" id="ctPfL">Networks</span><span class="xs-t muted">Sets the caption limit</span></div><div class="chips" role="group" aria-labelledby="ctPfL">${netList(pf).map((k) => `<button type="button" class="chip ${pf.includes(k) ? 'on' : ''}" data-act="ctNetPick" data-k="${k}" aria-pressed="${pf.includes(k)}" ${d}>${esc(PLATFORMS[k].n)}</button>`).join('')}</div></div>`;
    const filled = !!(String(b.message || '').trim() && b.objective && pf.length);
    return sec('brief', 'Brief', briefSum(c), field(c, 'brief.idea', 'Idea', { ph: 'One line: what is this post about?' }) + obj
      + field(c, 'brief.audience', 'Audience', { area: 1, rows: 2, ph: 'Who it is for' })
      + field(c, 'brief.message', 'Key message', { req: 1, ph: 'The one sentence people should remember' })
      + `<div class="ct-two">${fmt}${nets}</div>`, !filled);
  }
  function copySec(c) {
    const k = capInfo(c);
    return sec('copy', 'Copy', copySum(c), field(c, 'copy.hook', 'Hook', { req: 1, ph: 'The first line that stops the scroll' })
      + field(c, 'copy.body', 'Body', { area: 1, rows: 4, ph: 'The post text' })
      + field(c, 'copy.cta', 'Call to action', { ph: 'What should people do next?' })
      + field(c, 'copy.caption', 'Caption', { area: 1, rows: 4, ph: 'The caption that goes out with the post', extra: `<span class="ct-cnt xs-t ${k.cls}" data-ct-cap aria-live="polite">${esc(k.t)}</span>` }), true);
  }
  function slideRow(c, s, i, shown) {
    const v = shown[i] || s, ed = canEdit(c), d = dis(c), r = ro(c), hint = slideHint(v), n = i + 1;
    return `<li class="ct-slide" data-ct-slide="${esc(s.id)}">
      <button type="button" class="ct-grip" ${ed ? 'draggable="true"' : 'disabled'} data-ct-grip="${esc(s.id)}" aria-label="Move slide ${n}: drag, or press the up and down arrows" title="Drag to reorder">${ic('menu', 16)}</button>
      <span class="ct-sn" aria-hidden="true">${n}</span>
      <div class="ct-sf">
        <div class="ct-srow"><select class="field ct-stype" data-cts="type" aria-label="Slide ${n} type" ${d}>${SLIDE_TYPES.map((t) => `<option value="${t}" ${s.type === t ? 'selected' : ''}>${capWord(t)}</option>`).join('')}</select>
          ${s.linked ? `<span class="chip ct-link" data-ct-link>Follows the ${i === 0 ? 'hook' : 'CTA'}</span>` : ''}<span class="grow"></span>
          <button type="button" class="btn ghost icon sm" data-act="ctSlideDup" data-sid="${esc(s.id)}" title="Duplicate" aria-label="Duplicate slide ${n}" ${d}>${ic('copy', 16)}</button>
          <button type="button" class="btn ghost icon sm" data-act="ctSlideDel" data-sid="${esc(s.id)}" title="Delete" aria-label="Delete slide ${n}" ${d}>${ic('trash', 16)}</button></div>
        <input class="inp" data-cts="title" value="${esc(v.title)}" placeholder="Title" aria-label="Slide ${n} title" ${r}>
        <textarea class="inp ta ct-sbody" data-cts="body" rows="2" placeholder="Body (optional)" aria-label="Slide ${n} body" ${r}>${esc(v.body)}</textarea>
        <p class="ct-hint xs-t" data-ct-hint ${hint ? '' : 'hidden'}>${ic('alert', 14)}<span>${esc(hint)}</span></p>
      </div></li>`;
  }
  function slidesSec(c) {
    const list = c.slides || [], shown = carouselSlides(c);
    return sec('slides', 'Slides', list.length + ' slide' + (list.length === 1 ? '' : 's'), `<ol class="ct-slides">${list.map((s, i) => slideRow(c, s, i, shown)).join('')}</ol>
      <button type="button" class="btn secondary sm" data-act="ctSlideAdd" ${dis(c)}>${ic('plus', 16)}Add slide</button>`, true);
  }
  const approveBtns = () => `<button type="button" class="btn primary sm" data-act="ctApprove">${ic('check', 16)}Approve</button><button type="button" class="btn secondary sm" data-act="ctReqChanges">Request changes</button>`;
  function reviewSec(c) {
    const on = approveOn(), r = role(), rv = c.review || {}, cms = c.comments || [];
    let acts = '';
    if (on && c.status === 'In review') acts = r === 'admin' ? approveBtns() : '<p class="sm-t muted">Waiting for an Owner to review. You can still comment.</p>';
    else if (on && c.status === 'Writing' && r !== 'viewer') acts = `<button type="button" class="btn primary sm" data-act="ctSubmit">${ic('send', 16)}Submit for review</button><span class="xs-t muted">An Owner approves it before it goes to Studio</span>`;
    else if (on && (c.status === 'Approved' || c.status === 'In design') && rv.by && !rv.note) acts = `<p class="sm-t muted">${ic('check', 14)} Approved by ${esc(rv.by)}${rv.at ? ' · ' + esc(when(rv.at)) : ''}</p>`;
    const list = cms.map((m) => `<li class="ct-cm"><span class="ct-by" aria-hidden="true">${esc(initials(m.by))}</span><div class="grow"><p class="xs-t muted"><b>${esc(m.by || 'Someone')}</b> · ${esc(when(m.at))}</p><p class="sm-t ct-pre">${esc(m.text)}</p></div></li>`).join('');
    const add = r === 'viewer' ? '' : `<div class="ct-cadd"><textarea class="inp ta" id="ctComment" rows="2" maxlength="2000" placeholder="Add a comment" aria-label="Add a comment"></textarea><button type="button" class="btn secondary sm" data-act="ctComment">Comment</button></div>`;
    return sec('review', on ? 'Review' : 'Comments', cms.length ? cms.length + ' comment' + (cms.length > 1 ? 's' : '') : 'No comments yet',
      `${acts ? `<div class="ct-racts">${acts}</div>` : ''}<ul class="ct-cms">${list || '<li class="xs-t muted">No comments yet</li>'}</ul>${add}`, true);
  }
  function banners(c) {
    const rv = c.review || {}, out = [];
    if (rv.note) out.push(`<div class="note warn ct-pin" data-ct-note>${ic('alert', 16)}<div class="grow"><b>Changes requested${rv.by ? ' by ' + esc(rv.by) : ''}</b>${rv.at ? ` <span class="muted">· ${esc(when(rv.at))}</span>` : ''}<p class="ct-pre">${esc(rv.note)}</p></div></div>`);
    if (approveOn() && c.status === 'In review') out.push(role() === 'admin'
      ? `<div class="note ct-revbar">${ic('clock', 16)}<span class="grow">Waiting for your review</span>${approveBtns()}</div>`
      : `<div class="note">${ic('lock', 16)}<span>In review: an Owner approves it or asks for changes. You can still comment.</span></div>`);
    else if (locked(c)) out.push(`<div class="note">${ic('check', 16)}<span>Approved${rv.by ? ' by ' + esc(rv.by) : ''}. Editing sends it back to Writing to be approved again.</span></div>`);
    if (persist.readOnly) out.push(`<div class="note">${ic('eye', 16)}<span>View only</span></div>`);
    return out.join('');
  }
  function page(id) {
    const c = find(id);
    if (!c) return `<div class="ct-page"><a class="btn ghost sm" href="#/content">${ic('chevL', 16)}Content</a><div class="empty">${ic('doc', 28)}<p>This content isn’t in ${esc((brand() || {}).name || 'this brand')}. It was deleted, or it belongs to another brand.</p></div></div>`;
    if (P.id !== id) {
      flush(); P.id = id; P.open = {};
      if (c.status === 'Writing' && role() !== 'viewer' && fillDefaults(c)) saveContent(c); // brand audience and CTA in empty fields
    }
    const carousel = (c.brief || {}).format === 'carousel';
    return `<div class="ct-page" data-cid="${esc(c.id)}"${locked(c) ? ' data-ct-locked' : ''}>
      <header class="ct-head"><a class="btn ghost sm" href="#/content">${ic('chevL', 16)}Content</a>
        <input class="ct-title" data-ctf="title" value="${esc(c.title)}" placeholder="Untitled content" aria-label="Title" maxlength="140" ${ro(c)}>
        <div class="ct-hact">${statusMenu(c)}<span class="ct-saved xs-t muted" data-ct-saved aria-live="polite">${P.dirty ? 'Saving…' : 'Saved'}</span>${sendBtn(c)}</div></header>
      ${banners(c)}
      <div class="ct-wrap"><div class="ct-main">${briefSec(c)}${copySec(c)}${carousel ? slidesSec(c) : ''}${reviewSec(c)}</div>
        <aside class="ct-rail" data-ct-rail data-cid="${esc(c.id)}" aria-label="AI suggestions"></aside></div></div>`;
  }
  function mounted(el) { const c = el && el.dataset.cid ? find(el.dataset.cid) : null; if (c) P.mounted.forEach((f) => { try { f(el, c); } catch (e) { console.error(e); } }); }
  /** Repaints the page in place after a click (scroll kept; the rail node, a draft comment and the focused field kept) */
  function paint() {
    const el = pageEl(); if (!el) return;
    const rail = el.querySelector('[data-ct-rail]'), cm = el.querySelector('#ctComment'), draft = cm ? cm.value : '';
    const f = document.activeElement, sel = f && el.contains(f) && f.dataset && f.dataset.ctf ? `[data-ctf="${f.dataset.ctf}"]` : null;
    const tmp = document.createElement('div'); tmp.innerHTML = page(el.dataset.cid);
    const next = tmp.firstElementChild, nr = next.querySelector('[data-ct-rail]');
    if (rail && nr && rail.dataset.cid === next.dataset.cid) nr.replaceWith(rail);
    el.replaceWith(next);
    const ncm = next.querySelector('#ctComment'); if (ncm && draft) ncm.value = draft;
    if (sel) { const n = next.querySelector(sel); n && n.focus(); }
    mounted(next);
  }
  /** The bits that depend on what was typed: caption counter, linked slide titles, length hints, Send button, summaries */
  function deps(el, c) {
    const k = capInfo(c), cap = el.querySelector('[data-ct-cap]');
    if (cap) { cap.textContent = k.t; cap.className = 'ct-cnt xs-t ' + k.cls; }
    const shown = carouselSlides(c);
    (c.slides || []).forEach((s, i) => {
      const row = el.querySelector(`[data-ct-slide="${CSS.escape(s.id)}"]`); if (!row) return;
      const t = row.querySelector('[data-cts="title"]');
      if (s.linked && t && t !== document.activeElement && t.value !== shown[i].title) t.value = shown[i].title;
      hintOf(row, shown[i]);
    });
    const w = el.querySelector('[data-ct-send-wrap]'); if (w) w.outerHTML = sendBtn(c);
    const bs = el.querySelector('[data-ct-sum="brief"]'); if (bs) bs.textContent = briefSum(c);
    const cs = el.querySelector('[data-ct-sum="copy"]'); if (cs) cs.textContent = copySum(c);
  }
  function hintOf(row, s) {
    const h = row.querySelector('[data-ct-hint]'), t = slideHint(s); if (!h) return;
    h.hidden = !t; const sp = h.querySelector('span'); if (sp) sp.textContent = t;
  }
  /** Approved content (approval on): confirm, move it back to Writing, then run `then` */
  function unlock(c, then) {
    if (!c) return;
    if (!locked(c)) return then && then();
    if (document.querySelector('[data-ct-unlock]')) return;
    modal(`<div class="mh"><h2>Edit approved content?</h2><button class="btn ghost icon sm" data-close aria-label="Close">${ic('x')}</button></div>
      <div class="mb"><p class="sm-t">This will need approval again. It goes back to Writing, and an Owner approves it again before it goes to Studio.</p></div>
      <div class="mf"><button class="btn secondary" data-close>Cancel</button><button class="btn primary" data-ct-unlock>Edit</button></div>`, {
      onMount: (bg, close) => {
        const go = bg.querySelector('[data-ct-unlock]'); setTimeout(() => go.focus(), 30);
        go.addEventListener('click', () => {
          close(); flush(); const x = find(c.id); if (!x) return;
          const m = canMove(x, 'Writing', opts()); if (!m.ok) return toast(m.reason);
          x.status = 'Writing'; commit(x); paint(); then && then();
        });
      },
    });
  }
  /** A click action that edits the content: refused for read-only users, asks first on approved content */
  const edit = (fn) => (a, e) => {
    const c = cur(a); if (!c) return;
    if (!canEdit(c)) return toast(role() === 'viewer' ? 'View only' : 'In review: only an Owner can change it now');
    if (locked(c)) return unlock(c, () => { const x = find(c.id); x && fn(x, a, e); });
    fn(c, a, e);
  };
  function setStatus(c, to) {
    flush(); c = find(c.id); if (!c || c.status === to) return;
    const on = approveOn(), m = canMove(c, to, opts()); if (!m.ok) return toast(m.reason);
    if (!statusMoves(c, opts()).includes(to)) return toast(on && c.status === 'In review' ? 'In review: an Owner approves it or requests changes' : 'You can’t move it there');
    if (c.status === 'Idea') fillDefaults(c);
    if (to === 'Approved') {
      if (on) c.review = { by: user.name, at: Date.now() };
      else if (c.review && c.review.note) { const { note, ...rest } = c.review; c.review = rest; }
    }
    c.status = to; commit(c); paint();
    toast(to === 'In review' ? 'Submitted for review' : to === 'Approved' && on ? 'Approved' : 'Moved to ' + label(to));
  }
  const focusSlide = (id, what = 'title') => { const n = document.querySelector(`[data-ct-slide="${CSS.escape(id)}"] ${what === 'grip' ? '[data-ct-grip]' : `[data-cts="${what}"]`}`); n && n.focus(); };
  function reorder(c, id, to) {
    const a = c.slides || [], from = a.findIndex((s) => s.id === id);
    if (from < 0 || to < 0 || to >= a.length || from === to) return false;
    c.slides = editSlides(c, (arr) => moveSlide(arr, from, to)); commit(c); paint(); return true;
  }

  ACT.ctObj = edit((c, a) => { const b = c.brief || (c.brief = {}); b.objective = b.objective === a.dataset.v ? '' : (OBJECTIVES.includes(a.dataset.v) ? a.dataset.v : ''); commit(c); paint(); });
  ACT.ctFmt = edit((c, a) => {
    const b = c.brief || (c.brief = {}), v = a.dataset.v === 'carousel' ? 'carousel' : 'single'; if (b.format === v) return;
    b.format = v;
    if (v === 'carousel' && !(c.slides || []).length) { c.slides = starterSlides(); P.open.slides = true; }
    commit(c); paint();
  });
  ACT.ctNetPick = edit((c, a) => {
    const b = c.brief || (c.brief = {}), k = a.dataset.k; if (!PLATFORMS[k]) return;
    const pf = new Set(b.pf || []); pf.has(k) ? pf.delete(k) : pf.add(k);
    b.pf = Object.keys(PLATFORMS).filter((x) => pf.has(x)); commit(c); paint();
  });
  ACT.ctSlideAdd = edit((c) => {
    const s = newSlide('point');
    c.slides = editSlides(c, (arr) => { const at = arr.length && arr[arr.length - 1].type === 'cta' ? arr.length - 1 : arr.length; arr.splice(at, 0, s); return arr; });
    commit(c); paint(); focusSlide(s.id);
  });
  ACT.ctSlideDup = edit((c, a) => {
    const id = a.dataset.sid, i = (c.slides || []).findIndex((s) => s.id === id); if (i < 0) return;
    const copy = { ...c.slides[i], title: carouselSlides(c)[i].title, id: newSlide().id, linked: false };
    c.slides = editSlides(c, (arr) => { arr.splice(i + 1, 0, copy); return arr; }); commit(c); paint(); focusSlide(copy.id);
  });
  ACT.ctSlideDel = edit((c, a) => { c.slides = editSlides(c, (arr) => arr.filter((s) => s.id !== a.dataset.sid)); commit(c); paint(); });
  ACT.ctSetStatus = (a) => { const c = cur(a); if (c && STATUSES.includes(a.dataset.to)) setStatus(c, a.dataset.to); };
  ACT.ctSubmit = (a) => { const c = cur(a); if (c) setStatus(c, 'In review'); };
  ACT.ctApprove = (a) => { const c = cur(a); if (!c) return; if (role() !== 'admin') return toast('Only Owners can approve content'); setStatus(c, 'Approved'); };
  ACT.ctReqChanges = (a) => {
    const c0 = cur(a); if (!c0) return;
    if (role() !== 'admin' || !approveOn()) return toast('Only Owners can ask for changes');
    modal(`<div class="mh"><h2>Request changes</h2><button class="btn ghost icon sm" data-close aria-label="Close">${ic('x')}</button></div>
      <div class="mb"><label class="lab">What should change?<textarea class="inp ta" id="ctNote" rows="4" maxlength="1000" placeholder="Shown at the top of the content and on its card"></textarea></label></div>
      <div class="mf"><button class="btn secondary" data-close>Cancel</button><button class="btn primary" id="ctNoteGo">Send back to Writing</button></div>`, {
      onMount: (bg, close) => {
        const i = bg.querySelector('#ctNote'); setTimeout(() => i.focus(), 30);
        bg.querySelector('#ctNoteGo').addEventListener('click', () => {
          const note = i.value.trim(); if (!note) { i.focus(); return toast('Add a note so the author knows what to change'); }
          flush(); const c = find(c0.id); if (!c) return close();
          const m = canMove(c, 'Writing', opts()); if (!m.ok) { close(); return toast(m.reason); }
          c.status = 'Writing'; c.review = { by: user.name, at: Date.now(), note };
          commit(c); close(); paint(); toast('Sent back to Writing with your note');
        });
      },
    });
  };
  ACT.ctComment = (a) => {
    const c = cur(a); if (!c) return;
    if (role() === 'viewer') return toast('Viewers can’t comment');
    const i = document.getElementById('ctComment'), text = ((i && i.value) || '').trim();
    if (!text) { i && i.focus(); return; }
    flush();
    c.comments = [...(c.comments || []), { id: 'm' + Math.random().toString(36).slice(2, 10), by: user.name, at: Date.now(), text: text.slice(0, 2000) }];
    i.value = ''; commit(c); paint();
  };
  /* Send to Studio is wired in Task 9; until then a click says so */
  if (!ACT.ctSend) ACT.ctSend = () => toast('Coming soon');

  /* typing: change the content now, save 600 ms after the last key, update only what depends on it */
  document.addEventListener('input', (e) => {
    const t = e.target, el = t.closest && t.closest('.ct-page[data-cid]'); if (!el) return;
    const c = find(el.dataset.cid); if (!c || !canEdit(c) || locked(c)) return;
    if (t.dataset.ctf) { if (!FIELDS.has(t.dataset.ctf)) return; setP(c, t.dataset.ctf, t.value); deps(el, c); return queue(c); }
    const row = t.closest('[data-ct-slide]'), k = t.dataset.cts;
    if (!row || (k !== 'title' && k !== 'body')) return;
    const s = (c.slides || []).find((x) => x.id === row.dataset.ctSlide); if (!s) return;
    s[k] = t.value;
    if (k === 'title' && s.linked) { s.linked = false; const l = row.querySelector('[data-ct-link]'); l && l.remove(); }
    deps(el, c); queue(c);
  });
  document.addEventListener('change', (e) => {
    const t = e.target; if (!t.dataset || t.dataset.cts !== 'type') return;
    const row = t.closest('[data-ct-slide]'), el = t.closest('.ct-page[data-cid]'); if (!row || !el) return;
    const c = find(el.dataset.cid), s = c && (c.slides || []).find((x) => x.id === row.dataset.ctSlide), v = t.value;
    if (!s || !canEdit(c) || !SLIDE_TYPES.includes(v)) return;
    if (locked(c)) { t.value = s.type; return unlock(c, () => { const x = find(c.id), y = x && (x.slides || []).find((z) => z.id === s.id); if (y) { y.type = v; commit(x); paint(); } }); }
    s.type = v; commit(c);
  });
  document.addEventListener('toggle', (e) => { const d = e.target; if (d && d.matches && d.matches('[data-ct-sec]')) P.open[d.dataset.ctSec] = d.open; }, true);
  /* approved content: typing into a field asks first; arrows on a slide's grip move the slide */
  const editKey = (e) => (e.key && e.key.length === 1 && !e.ctrlKey && !e.metaKey) || ['Backspace', 'Delete', 'Enter'].includes(e.key) || ((e.ctrlKey || e.metaKey) && ['v', 'x'].includes(String(e.key).toLowerCase()));
  document.addEventListener('keydown', (e) => {
    const t = e.target; if (!t || !t.closest) return;
    const g = t.closest('[data-ct-grip]');
    if (g && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault(); const c = cur(g); if (!c || !canEdit(c)) return;
      const id = g.dataset.ctGrip, go = (x) => { const i = (x.slides || []).findIndex((s) => s.id === id); if (reorder(x, id, i + (e.key === 'ArrowUp' ? -1 : 1))) focusSlide(id, 'grip'); };
      return locked(c) ? unlock(c, () => { const x = find(c.id); x && go(x); }) : go(c);
    }
    if (!editKey(e) || !askEdit(t)) return;
    e.preventDefault();
  });
  /* touch and mouse: pressing a read-only approved field asks too (a press is one attempt; Cancel just closes) */
  document.addEventListener('pointerdown', (e) => { const t = e.target; if (t && t.readOnly && askEdit(t)) e.preventDefault(); });
  /** On approved content, a field the user tries to edit opens the "needs approval again" confirm; true when it did */
  function askEdit(t) {
    const ds = (t && t.dataset) || {}; if (!(ds.ctf || ds.cts === 'title' || ds.cts === 'body')) return false;
    const el = t.closest('.ct-page[data-ct-locked]'); if (!el) return false;
    const row = t.closest('[data-ct-slide]'), sel = ds.ctf ? `[data-ctf="${ds.ctf}"]` : `[data-ct-slide="${CSS.escape(row.dataset.ctSlide)}"] [data-cts="${ds.cts}"]`;
    unlock(find(el.dataset.cid), () => { const n = document.querySelector(sel); n && n.focus(); });
    return true;
  }

  /* drag a slide by its grip to reorder (native HTML5 drag and drop) */
  const clearIns = () => document.querySelectorAll('.ct-slide.ins-a,.ct-slide.ins-b,.ct-slide.dragging').forEach((x) => x.classList.remove('ins-a', 'ins-b', 'dragging'));
  const slideDrag = (e) => !!(e.dataTransfer && [...e.dataTransfer.types].includes('text/ct-slide'));
  document.addEventListener('dragstart', (e) => {
    const g = e.target.closest && e.target.closest('[data-ct-grip]'); if (!g) return;
    const row = g.closest('.ct-slide'); e.dataTransfer.setData('text/ct-slide', g.dataset.ctGrip); e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setDragImage(row, 16, 16); } catch (x) { /* older browsers drag the grip */ }
    row.classList.add('dragging');
  });
  document.addEventListener('dragover', (e) => {
    const row = e.target.closest && e.target.closest('.ct-slide'); if (!row || !slideDrag(e)) return;
    e.preventDefault(); const r = row.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2;
    document.querySelectorAll('.ct-slide.ins-a,.ct-slide.ins-b').forEach((x) => x !== row && x.classList.remove('ins-a', 'ins-b'));
    row.classList.toggle('ins-a', after); row.classList.toggle('ins-b', !after);
  });
  document.addEventListener('drop', (e) => {
    const row = e.target.closest && e.target.closest('.ct-slide'); if (!row || !slideDrag(e)) return;
    e.preventDefault();
    const id = e.dataTransfer.getData('text/ct-slide'), after = row.classList.contains('ins-a'), over = row.dataset.ctSlide; clearIns();
    const c = cur(row); if (!c || !canEdit(c) || id === over) return;
    const go = (x) => {
      const a = x.slides || [], from = a.findIndex((s) => s.id === id); let to = a.findIndex((s) => s.id === over);
      if (from < 0 || to < 0) return; if (after) to++; if (from < to) to--; reorder(x, id, to);
    };
    locked(c) ? unlock(c, () => { const x = find(c.id); x && go(x); }) : go(c);
  });
  document.addEventListener('dragend', clearIns);

  /** For the AI rail (Task 8) and Send to Studio (Task 9) */
  ctx.ct = {
    /** The content open on the page, or null */
    current: () => { const el = pageEl(); return el ? find(el.dataset.cid) : null; },
    canEdit, locked, paint, flush, find,
    /** Runs fn(pageEl, content) after every render of the page (the rail node survives repaints, not route changes) */
    onMount: (fn) => { P.mounted.push(fn); },
    /** Reads a field by path ('copy.hook', 'brief.message', …) */
    get: (path) => { const c = ctx.ct.current(); return c && FIELDS.has(path) ? getP(c, path) || '' : ''; },
    /**
     * Sets a field by path as if the user typed it, saves at once and updates the page. Asks first on approved
     * content; refused (false) for read-only users or unknown paths. `then` runs once applied.
     */
    setField(path, value, then) {
      const c = ctx.ct.current(); if (!c || !FIELDS.has(path) || !canEdit(c)) return false;
      const apply = (x) => {
        setP(x, path, String(value ?? '')); commit(x);
        const el = pageEl(), inp = el && el.querySelector(`[data-ctf="${path}"]`); if (inp) inp.value = getP(x, path);
        if (el) deps(el, x); then && then();
      };
      if (locked(c)) { unlock(c, () => { const x = find(c.id); x && apply(x); }); return true; }
      apply(c); return true;
    },
    /** Replaces the slide list (switching to carousel), saves and repaints; same rules as setField */
    setSlides(list, then) {
      const c = ctx.ct.current(); if (!c || !canEdit(c)) return false;
      const apply = (x) => { x.slides = (list || []).map((s) => ({ ...newSlide(), ...s, id: s.id || newSlide().id })); (x.brief || (x.brief = {})).format = 'carousel'; P.open.slides = true; commit(x); paint(); then && then(); };
      if (locked(c)) { unlock(c, () => { const x = find(c.id); x && apply(x); }); return true; }
      apply(c); return true;
    },
  };

  PAGES.content = {
    t: 'Content', s: 'Plan and write posts before you design them',
    actions: () => (persist.readOnly || location.hash.split('/')[2] ? '' : `<button class="btn primary" data-act="ctNew">${ic('plus')}New content</button>`),
    view: (arg) => { if (!arg) return board(); setTimeout(() => mounted(pageEl())); return page(decodeURIComponent(arg)); },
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
      fillDefaults(c); c.status = 'Writing'; saveContent(c);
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
    const approve = approveOn(), o = { role: role(), approveRequired: approve }, m = canMove(c, to, o);
    if (!m.ok) { toast(m.reason); return rerender(); }
    // in review (approval on): only an Owner moves it, and only to Approved; changes go through the note on the page
    if (!statusMoves(c, o).includes(to)) { toast(role() === 'admin' ? 'Open it and use Request changes' : 'Waiting for an Owner’s review'); return rerender(); }
    if (c.status === 'Idea') fillDefaults(c);
    c.status = to;
    if (to === 'Approved' && approve) c.review = { ...(c.review || {}), by: user.name, at: Date.now(), note: '' };
    saveContent(c); rerender();
  });
}
