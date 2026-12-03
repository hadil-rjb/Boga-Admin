/* ============================================================
   Studio Strategy UI: the Strategy tab of the Brand kit (brand.strategy): content pillars (name, one line, target share,
   drag or arrow keys to reorder), posting rhythm, economic-calendar markets and the weekly-run switch. installStrategy(ctx)
   registers BKP.strategy and the ACT.sg* actions. Everything saved goes through normalizeStrategy() (shares add up to 100).
   ✦ Suggest pillars shows cards from POST /ai/social-content; nothing is written until the person adds them.
   Viewers (and read-only workspaces) only look; only Owners (admin) change the weekly switch.
   installStrategyView(ctx) is the Strategy view of Content (#/content/strategy): the inbox of proposals by week, the
   Trending now panel and Plan ▾ (see its own header below). It also lends the Content calendar its proposal cache and
   its approve, reject and suggest flows (STV.cachedProposals / approve / reject / suggest / focus) and tells it of
   every change through STV.changed.
   ============================================================ */
import { PILLAR_COLORS, COUNTRY_CODES, MAX_PILLARS, REJECT_REASONS, normalizeStrategy, cleanPillarSuggestions, addPillars, isSetUp, weekStart, weekProgress, pillarDeficits, openSlots, proposalToContent } from './strategy-model.js';
import { groupByWeek, whyChips, reconcile, planRange, pillarIndex, withPillarIds, runLine, weekTitle, dayLabel, runDraftBatch, approveNonce, decideApproval, undoApprovals } from './strategy-view.js';
import { aiRequest, aiError } from './content-ai.js';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function installStrategy(ctx) {
  const { ACT, BKP, ic, esc, toast, user, brand, save, persist, api, rerender } = ctx;
  const { document } = ctx.scope;
  const G = { sug: [], busy: false, bid: null }; // AI suggestion cards for the brand `bid`
  const ro = () => !!persist.readOnly || user.role === 'viewer';
  const cur = () => normalizeStrategy(brand().strategy, brand());
  const commit = (st) => { brand().strategy = normalizeStrategy(st, brand()); save(); rerender(); };
  /** Saves a text, share or slider edit without redrawing, so focus and clicks in progress survive; shares and the total are updated in place */
  const commitQuiet = (st) => {
    const n = brand().strategy = normalizeStrategy(st, brand()); save();
    n.pillars.forEach((p, i) => { const x = document.querySelector(`[data-sg="share"][data-i="${i}"]`); if (x && x.value !== String(p.share)) x.value = p.share; });
    const t = document.getElementById('sgTotal');
    if (t) { const sum = n.pillars.reduce((a, p) => a + p.share, 0); t.textContent = `Total ${sum}%${n.pillars.length < 3 ? ' · add at least 3 pillars for the planner to work from' : ''}`; t.classList.toggle('warn', sum !== 100); }
  };
  const suggestions = () => (G.bid === brand().id ? G.sug : []);

  const pillarRow = (p, i, d) => `<li class="st-pl" data-sgrow="${i}" ${d ? '' : 'draggable="true"'}>
      <button type="button" class="st-grip" data-sggrip="${i}" aria-label="Move ${esc(p.name || 'pillar')} (arrow keys)" ${d}>${ic('grid', 16)}</button>
      <i class="st-dot" style="background:${PILLAR_COLORS[i % PILLAR_COLORS.length]}" aria-hidden="true"></i>
      <div class="st-pn2"><input class="inp" data-sg="name" data-i="${i}" maxlength="60" value="${esc(p.name)}" placeholder="New pillar" aria-label="Pillar ${i + 1} name" ${d}>
        <input class="inp" data-sg="desc" data-i="${i}" maxlength="200" value="${esc(p.desc)}" placeholder="One line on what it covers" aria-label="Pillar ${i + 1} description" ${d}></div>
      <label class="st-sh"><input class="inp" type="number" min="0" max="100" data-sg="share" data-i="${i}" value="${p.share}" aria-label="Pillar ${i + 1} share in percent" ${d}><span>%</span></label>
      <button type="button" class="btn ghost sm st-x" data-act="sgDel" data-i="${i}" aria-label="Delete ${esc(p.name || 'pillar')}" ${d}>${ic('trash', 16)}</button></li>`;

  const sugCard = (s, i, full) => `<div class="st-sg"><div class="grow"><b>${esc(s.name)}</b>${s.desc ? `<p>${esc(s.desc)}</p>` : ''}</div>${s.share ? `<span class="chip">${s.share}%</span>` : ''}<button type="button" class="btn secondary sm" data-act="sgAdd" data-i="${i}" ${full ? 'disabled' : ''}>Add</button></div>`;

  BKP.strategy = () => {
    const b = brand(), st = cur(), d = ro() ? 'disabled' : '', admin = user.role === 'admin' && !persist.readOnly;
    const sug = suggestions(), full = st.pillars.length >= MAX_PILLARS, total = st.pillars.reduce((a, p) => a + p.share, 0);
    const pillars = `<div class="phead"><div><h2>Content pillars</h2><p>3 to ${MAX_PILLARS} themes ${esc(b.name)} posts about, with the share of posts each one should get. Shares are balanced to 100% when you save.</p></div>
        <div class="row" style="gap:8px"><button class="btn secondary sm" data-act="sgSuggest" ${d} ${G.busy ? 'aria-busy="true" disabled' : ''}>${G.busy ? '<i class="spin"></i>Thinking' : '✦ Suggest pillars'}</button>
        <button class="btn secondary sm" data-act="sgAddNew" ${d || full ? 'disabled' : ''}>${ic('plus', 16)}Add pillar</button></div></div>
      ${st.pillars.length ? `<ul class="st-pls">${st.pillars.map((p, i) => pillarRow(p, i, d)).join('')}</ul>` : `<div class="empty">${ic('layers', 28)}<p>No pillars yet. Add your own or let the AI suggest some.</p></div>`}
      ${st.pillars.length ? `<p class="hint st-hint ${total === 100 ? '' : 'warn'}" id="sgTotal">Total ${total}%${st.pillars.length < 3 ? ' · add at least 3 pillars for the planner to work from' : ''}</p>` : ''}
      ${sug.length ? `<div class="st-sgs" role="group" aria-label="Suggested pillars"><div class="row sp"><b>Suggested for ${esc(b.name)}</b><span class="row" style="gap:8px"><button class="btn primary sm" data-act="sgUseAll" ${d || full ? 'disabled' : ''}>Use all</button><button class="btn ghost sm" data-act="sgDismiss">Dismiss</button></span></div>${sug.map((s, i) => sugCard(s, i, full || d)).join('')}</div>` : ''}`;
    const r = st.rhythm, split = r.formats.single;
    const rhythm = `<div class="phead"><div><h2>Posting rhythm</h2><p>How often and on which days the planner proposes posts.</p></div></div>
      <div class="fgrid"><div class="fld"><label id="sgPwL">Posts per week</label><div class="st-step" role="group" aria-labelledby="sgPwL"><button type="button" class="btn secondary sm" data-act="sgPer" data-n="-1" aria-label="Fewer posts" ${d || r.perWeek <= 1 ? 'disabled' : ''}>−</button><b aria-live="polite">${r.perWeek}</b><button type="button" class="btn secondary sm" data-act="sgPer" data-n="1" aria-label="More posts" ${d || r.perWeek >= 14 ? 'disabled' : ''}>+</button></div></div>
        <div class="fld"><label id="sgDyL">Preferred days</label><div class="chips" role="group" aria-labelledby="sgDyL">${DAYS.map((n, k) => `<button type="button" class="chip ${r.days.includes(k + 1) ? 'on' : ''}" data-act="sgDay" data-d="${k + 1}" aria-pressed="${r.days.includes(k + 1)}" ${d}>${n}</button>`).join('')}</div></div>
        <div class="fld full"><label for="sgSplit">Formats</label><div class="st-split"><span>Single <b id="sgSingle">${split}%</b></span><input type="range" id="sgSplit" data-sg="split" min="0" max="100" step="5" value="${split}" ${d}><span>Carousel <b id="sgCarousel">${100 - split}%</b></span></div></div></div>`;
    const markets = `<div class="phead"><div><h2>Markets</h2><p>Economic-calendar events for these markets feed the planner.</p></div></div>
      <div class="chips" role="group" aria-label="Markets">${COUNTRY_CODES.map((c) => `<button type="button" class="chip ${st.countries.includes(c) ? 'on' : ''}" data-act="sgCountry" data-c="${c}" aria-pressed="${st.countries.includes(c)}" ${d}>${c}</button>`).join('')}</div>
      <p class="hint">Tunisian events come from occasions, not the economic calendar.</p>`;
    const t = 'Propose next week’s posts every Monday';
    const weekly = `<div class="swlist"><div class="swrow"><div class="grow"><b>${t}</b><p>Uses the workspace AI key. Each run is logged in AI usage.</p></div>
      <button class="sw ${st.auto ? 'on' : ''}" data-act="sgAuto" aria-label="${t}" aria-pressed="${st.auto}" ${admin ? '' : 'disabled title="Only Owners can change this"'}><span></span></button></div></div>`;
    return `${pillars}${rhythm}${markets}${weekly}`;
  };

  const edit = (fn) => (a) => { if (ro()) return toast('View only'); fn(a); };
  const withPillar = (i, fn) => { const st = cur(); if (!st.pillars[i]) return; fn(st, st.pillars[i]); commitQuiet(st); };

  ACT.sgAddNew = edit(() => { const st = cur(); if (st.pillars.length >= MAX_PILLARS) return; st.pillars = addPillars(st.pillars, [{ name: '' }]); commit(st);
    const x = document.querySelector(`[data-sg="name"][data-i="${st.pillars.length - 1}"]`); x && x.focus(); });
  ACT.sgDel = edit((a) => { const st = cur(), i = +a.dataset.i; if (!st.pillars[i]) return; st.pillars.splice(i, 1); commit(st); });
  ACT.sgPer = edit((a) => { const st = cur(); st.rhythm.perWeek += +a.dataset.n; commit(st); });
  ACT.sgDay = edit((a) => {
    const st = cur(), k = +a.dataset.d, on = st.rhythm.days.includes(k);
    if (on && st.rhythm.days.length === 1) return toast('Keep at least one posting day');
    st.rhythm.days = on ? st.rhythm.days.filter((x) => x !== k) : [...st.rhythm.days, k];
    commit(st);
  });
  ACT.sgCountry = edit((a) => { const st = cur(), c = a.dataset.c; st.countries = st.countries.includes(c) ? st.countries.filter((x) => x !== c) : [...st.countries, c]; commit(st); });
  ACT.sgAuto = () => {
    if (user.role !== 'admin' || persist.readOnly) return toast('Only Owners can change this');
    const st = cur(); st.auto = !st.auto; commit(st);
    toast(st.auto ? 'Next week’s posts will be proposed every Monday' : 'Weekly proposals are off');
  };

  const addFrom = (adds) => {
    const st = cur(), before = st.pillars.length;
    st.pillars = addPillars(st.pillars, adds);
    const n = st.pillars.length - before;
    if (n) commit(st);
    return n;
  };
  ACT.sgAdd = edit((a) => {
    const s = suggestions()[+a.dataset.i]; if (!s) return;
    if (!addFrom([s])) return toast(cur().pillars.length >= MAX_PILLARS ? `Up to ${MAX_PILLARS} pillars` : 'That pillar is already there');
    G.sug = G.sug.filter((x) => x !== s); rerender();
  });
  ACT.sgUseAll = edit(() => {
    const all = suggestions(), n = addFrom(all);
    if (!n) return toast(cur().pillars.length >= MAX_PILLARS ? `Up to ${MAX_PILLARS} pillars` : 'Those pillars are already there');
    G.sug = []; rerender(); toast(n === all.length ? `Added ${n} pillar${n > 1 ? 's' : ''}` : `Added ${n} of ${all.length} (the rest were duplicates or over the limit)`);
  });
  ACT.sgDismiss = () => { G.sug = []; rerender(); };
  ACT.sgSuggest = edit(async () => {
    if (G.busy) return;
    const b = brand(), id = b.id; G.busy = true; rerender();
    try {
      const r = await api('/ai/social-content', { method: 'POST', body: aiRequest('pillars', { brief: { idea: [b.industry, b.about].filter(Boolean).join('. ') } }, b) });
      const list = cleanPillarSuggestions(r);
      if (!list.length) toast('The AI had no pillars to suggest. Add more about the brand and try again.');
      G.sug = list; G.bid = id;
    } catch (e) { toast(aiError(e)); }
    G.busy = false; rerender();
  });

  /* Text, share and split edits save on change; the format slider also updates its labels while dragging */
  document.addEventListener('change', (e) => {
    const t = e.target, k = t && t.dataset && t.dataset.sg;
    if (!k || ro()) return;
    if (k === 'split') { const st = cur(), v = Math.min(100, Math.max(0, Math.round(+t.value))); st.rhythm.formats = { single: v, carousel: 100 - v }; return commitQuiet(st); }
    withPillar(+t.dataset.i, (st, p) => { if (k === 'share') p.share = Math.max(0, Number(t.value) || 0); else if (k === 'name' || k === 'desc') p[k] = t.value.trim(); });
  });
  document.addEventListener('input', (e) => {
    const t = e.target;
    if (!t || t.id !== 'sgSplit') return;
    const a = document.getElementById('sgSingle'), c = document.getElementById('sgCarousel');
    if (a) a.textContent = t.value + '%'; if (c) c.textContent = (100 - t.value) + '%';
  });

  /* Reorder: drag a row (native drag and drop) or focus its grip and press the arrow keys */
  const move = (from, to) => {
    const st = cur(); if (from === to || !st.pillars[from] || to < 0 || to >= st.pillars.length) return false;
    st.pillars.splice(to, 0, st.pillars.splice(from, 1)[0]); commit(st); return true;
  };
  let dragFrom = null;
  const rowOf = (e) => e.target.closest && e.target.closest('[data-sgrow]');
  document.addEventListener('dragstart', (e) => {
    const r = rowOf(e); if (!r || ro() || e.target.closest('input')) return;
    dragFrom = +r.dataset.sgrow; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/pillar', String(dragFrom)); r.classList.add('drag');
  });
  document.addEventListener('dragover', (e) => { if (dragFrom != null && rowOf(e)) e.preventDefault(); });
  document.addEventListener('drop', (e) => {
    const r = rowOf(e); if (dragFrom == null || !r) return;
    e.preventDefault(); const from = dragFrom; dragFrom = null; move(from, +r.dataset.sgrow);
  });
  document.addEventListener('dragend', () => { dragFrom = null; document.querySelectorAll('.st-pl.drag').forEach((x) => x.classList.remove('drag')); });
  document.addEventListener('keydown', (e) => {
    const g = e.target.closest && e.target.closest('[data-sggrip]'); if (!g || ro()) return;
    const dir = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0; if (!dir) return;
    e.preventDefault(); const i = +g.dataset.sggrip;
    if (move(i, i + dir)) { const n = document.querySelector(`[data-sggrip="${i + dir}"]`); n && n.focus(); }
  });
}

/* ============================================================
   The Strategy view (#/content/strategy), a mode of Content next to the calendar, in its look (.ptool, .pviews, .pdd).
   Header: this week's and next week's progress, the pillar most behind its target, Plan ▾ (next week, the rest of this
   month, next month), ⚙ (Brand kit → Strategy) and the last run. Main column: the proposals by week, each with Approve /
   Edit / Reject / ⋯ (Another angle, Move to another day) and Approve all per week; approved ones become a link to their
   content; expired ones fold into "Expired (n)". Right column (below on phones): Trending now. Data loads from the
   strategy API after the first paint (a skeleton until then) and is cached per brand; every action reloads it.
   Approve is server first: approve is sent with a nonce new per click (a network failure or 5xx is retried once with
   the same nonce), and only after the server's yes is the content (id p_<proposal id>) saved; a 409 means someone else
   decided and nothing is saved. Undo reopens first and deletes only the contents whose reopen worked.
   S.stPending (the active brand's waiting proposals, shown in the sidebar) is refreshed on routes to #/content* and
   after every action. Viewers (and read-only workspaces) see everything without the action buttons.
   ============================================================ */
const RANGES = [['next-week', 'Next week'], ['this-month', 'This month'], ['next-month', 'Next month']];
const KIND_ICON = { news: 'trend', event: 'cal', occasion: 'star', pillar: 'layers' };
const MAX_TRENDS = 8;

export function installStrategyView(ctx) {
  const { S, ACT, ic, esc, toast, user, brand, saveContent, save: saveAll, persist, api, STV, openSettings, paintPending } = ctx;
  const { document, window: win, addEventListener, setTimeout } = ctx.scope;
  const ro = () => !!persist.readOnly || user.role === 'viewer';
  const onView = () => /^#\/content\/strategy\/?$/.test(location.hash.split('?')[0]);
  const pad2 = (n) => String(n).padStart(2, '0');
  const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
  const shift = (k, n) => { const [y, m, d] = k.split('-').map(Number), x = new Date(Date.UTC(y, m - 1, d + n)); return `${x.getUTCFullYear()}-${pad2(x.getUTCMonth() + 1)}-${pad2(x.getUTCDate())}`; };
  const strategy = () => normalizeStrategy(brand().strategy, brand());
  const base = (bid) => '/social/strategy/' + encodeURIComponent(bid);
  const tz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { return undefined; } };
  const contentsOf = (bid) => ((S.data[bid] || {}).contents || []);
  const retryable = (e) => !e || !e.status || e.status >= 500;

  /* Per brand: proposals, the last run and the trends; loading flags; what is busy or open in the view */
  const cache = new Map();
  const entry = (bid) => { if (!cache.has(bid)) cache.set(bid, { props: null, run: null, err: '', trends: null, tErr: '', gen: 0 }); return cache.get(bid); };
  const V = { dr: new Set(), batch: null, loading: new Set(), again: new Set(), tLoading: new Set(), busy: new Set(), planning: null, edit: null, expOpen: false, trendBusy: null, flash: null };
  const pendingBy = {};
  Object.defineProperty(S, 'stPending', { get: () => pendingBy[S.active] || 0, configurable: true });
  const find = (id) => (entry(brand().id).props || []).find((p) => p.id === id);
  const view = (bid) => reconcile(entry(bid).props || [], contentsOf(bid));
  const pendingCount = (bid) => { const t = todayKey(); return view(bid).filter((p) => p.status === 'pending' && p.date >= t).length; };

  /* ---------- loading ---------- */
  /** Loads a brand's proposals and last run. A load asked for while one is running is queued (once), and an answer
   *  that started before an action changed the list (replace() bumps e.gen) is dropped for that queued reload */
  async function loadProposals(bid) {
    if (V.loading.has(bid)) { V.again.add(bid); return; }
    V.loading.add(bid);
    const e = entry(bid), gen = e.gen;
    try {
      const from = shift(weekStart(todayKey()), -7);
      const [props, runs] = await Promise.all([api(`${base(bid)}/proposals?from=${from}`), api(`${base(bid)}/runs?limit=1`).catch(() => null)]);
      if (e.gen !== gen) throw Object.assign(new Error('stale'), { stale: true });
      e.props = Array.isArray(props) ? props : [];
      if (Array.isArray(runs)) e.run = runs[0] || null;
      e.err = '';
      pendingBy[bid] = pendingCount(bid); paintPending(); notify(bid);
    } catch (err) { if (err && err.stale) V.again.add(bid); else e.err = (err && err.message) || 'Could not load the ideas'; }
    V.loading.delete(bid);
    if (V.again.delete(bid)) return loadProposals(bid);
    paint();
  }
  async function loadTrends(bid, refresh) {
    if (V.tLoading.has(bid)) return;
    V.tLoading.add(bid); paint();
    const e = entry(bid);
    try {
      const r = await api(`${base(bid)}/trends${refresh ? '?refresh=1' : ''}`);
      e.trends = { list: Array.isArray(r && r.trends) ? r.trends : [], at: r && r.at, ranked: !!(r && r.ranked) }; e.tErr = '';
    } catch (err) { e.tErr = (err && err.message) || 'Could not load the trends'; }
    V.tLoading.delete(bid); paint();
  }
  let pendingAt = 0, pendingHash = '';
  async function loadPending(force) {
    const h = location.hash.split('?')[0];
    if (!force && h === pendingHash && Date.now() - pendingAt < 60000) return; // the calendar re-routes on every filter change
    pendingAt = Date.now(); pendingHash = h;
    try {
      const rows = await api('/social/strategy/pending');
      (Array.isArray(rows) ? rows : []).forEach((r) => { if (r && r.brandId) pendingBy[r.brandId] = Math.max(0, r.pending | 0); });
      paintPending();
    } catch (e) { /* the count stays as it was */ }
  }
  /** After an action: reload the brand's proposals and the sidebar count */
  const afterAction = (bid) => { loadProposals(bid); loadPending(true); };

  /* ---------- painting ---------- */
  /** Repaints the view in place, keeping focus on the same control when it is still there */
  function paint() {
    if (!onView()) return;
    const root = document.querySelector('[data-stview]'); if (!root) return;
    const a = document.activeElement, d = a && root.contains(a) ? a.dataset || {} : null;
    const keep = !d ? '' : d.act ? `[data-act="${CSS.escape(d.act)}"]${['id', 'i', 'range', 'cid'].filter((k) => d[k] != null).map((k) => `[data-${k}="${CSS.escape(d[k])}"]`).join('')}` : a.name ? `[name="${CSS.escape(a.name)}"]` : '';
    root.innerHTML = page();
    const n = keep && root.querySelector(keep); if (n) n.focus({ preventScroll: true });
    if (V.flash) { const el = root.querySelector(`[data-stid="${CSS.escape(V.flash)}"]`); V.flash = null; if (el) { el.classList.add('flash'); el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } }
  }

  const chip = (c) => c.url
    ? `<a class="st-src ${c.kind}" href="${esc(c.url)}" target="_blank" rel="noopener noreferrer"${c.title ? ` title="${esc(c.title)}"` : ''}>${ic(KIND_ICON[c.kind], 12)}<span>${esc(c.label)}</span></a>`
    : `<span class="st-src ${c.kind}">${ic(KIND_ICON[c.kind], 12)}<span>${esc(c.label)}</span></span>`;
  const pillarOf = (p) => {
    const st = strategy(), i = pillarIndex(st, p.pillar);
    return { name: i >= 0 ? st.pillars[i].name : p.pillar || '', color: i >= 0 ? PILLAR_COLORS[i % PILLAR_COLORS.length] : 'var(--text-3)' };
  };
  /** Day badge, format icon and pillar: one quiet line, the words live in tooltips */
  const meta = (p, pl, extra = '') => {
    const fmt = p.format === 'carousel' ? 'Carousel' : 'Single post';
    return `<span class="st-meta"><span class="st-day">${esc(dayLabel(p.date))}</span><span class="st-fmt" title="${fmt}" aria-label="${fmt}">${ic(p.format === 'carousel' ? 'layers' : 'image', 14)}</span>${pl.name ? `<span class="st-pc" title="Pillar: ${esc(pl.name)}"><i aria-hidden="true"></i><span>${esc(pl.name)}</span></span>` : ''}${extra}</span>`;
  };
  /** Reason chips: short labels with icons; the full text in the tooltip */
  const SHORT = { pillar: 'Pillar gap' };
  const reasonChips = (p) => whyChips(p).map((c) => ({ ...c, title: c.title || c.label, label: SHORT[c.kind] || c.label }));
  const iconBtn = (act, id, icon, label, cls = 'ghost', d = '', extra = '') => `<button type="button" class="btn ${cls} icon sm st-ib" data-act="${act}" data-id="${esc(id)}" title="${label}" aria-label="${label}" ${d} ${extra}>${ic(icon, 16)}</button>`;

  /** The approved ideas of a week whose content is still an empty Idea (what Draft all approved takes) */
  const draftables = (items) => items.filter((p) => p.status === 'approved').map((p) => contentsOf(brand().id).find((c) => c.id === p.contentId))
    .filter((c) => c && c.status === 'Idea' && !String((c.copy || {}).hook || '').trim());
  const draftBusy = () => !!V.batch || V.dr.size > 0;
  function approvedCard(p) {
    const pl = pillarOf(p), c = contentsOf(brand().id).find((x) => x.id === p.contentId);
    const by = p.decidedBy ? ` by ${esc(p.decidedBy)}` : '';
    const inner = `<span class="st-ok" aria-hidden="true">${ic('check', 14)}</span><span class="grow">${meta(p, pl)}<b class="st-t">${esc((c && c.title) || p.title)}</b></span>`;
    const link = `<a class="st-card done" data-stid="${esc(p.id)}" href="#/content/${encodeURIComponent(c && c.id)}" style="--pc:${pl.color}">${inner}<span class="st-done xs-t">Approved${by} · ${esc(c && c.status)}${ic('chevR', 14)}</span></a>`;
    if (c && c.status === 'Idea' && !ro()) {
      const on = V.dr.has(c.id);
      return `<div class="st-dwrap">${link}<button type="button" class="btn secondary sm" data-act="stDraft" data-cid="${esc(c.id)}" ${on || draftBusy() ? 'disabled' : ''} ${on ? 'aria-busy="true"' : ''}>${on ? '<i class="spin" aria-hidden="true"></i>Drafting…' : `${ic('wand', 14)}Draft`}</button></div>`;
    }
    return c
      ? link
      : `<div class="st-card done" data-stid="${esc(p.id)}" style="--pc:${pl.color}">${inner}<span class="st-done xs-t">Approved${by} · its content was deleted</span></div>`;
  }
  function editCard(p) {
    const st = strategy(), pl = pillarOf(p), today = todayKey(), f = `stE-${esc(p.id)}`;
    const names = st.pillars.map((x) => x.name).filter(Boolean);
    if (pl.name && !names.includes(pl.name)) names.unshift(pl.name);
    return `<article class="st-card editing" data-stid="${esc(p.id)}" style="--pc:${pl.color}" aria-label="Edit idea: ${esc(p.title)}">
      <div class="st-form" data-stform="${esc(p.id)}"><div class="fgrid">
        <div class="fld"><label for="${f}-d">Day</label><input type="date" class="inp" id="${f}-d" name="date" min="${today}" value="${esc(p.date)}"></div>
        <div class="fld"><label for="${f}-f">Format</label><select class="field" id="${f}-f" name="format">${[['single', 'Single'], ['carousel', 'Carousel']].map(([v, l]) => `<option value="${v}" ${p.format === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <div class="fld full"><label for="${f}-p">Pillar</label><select class="field" id="${f}-p" name="pillar">${names.map((n) => `<option value="${esc(n)}" ${n === pl.name ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></div>
        <div class="fld full"><label for="${f}-t">Title</label><input class="inp" id="${f}-t" name="title" maxlength="100" value="${esc(p.title)}"></div>
        <div class="fld full"><label for="${f}-a">Angle</label><textarea class="inp" id="${f}-a" name="angle" maxlength="300" rows="3">${esc(p.angle || '')}</textarea></div>
      </div>
      <div class="st-acts"><span class="xs-t muted grow">Your changes are kept when you approve.</span><button type="button" class="btn ghost sm" data-act="stEdit" data-id="${esc(p.id)}">Cancel</button><button type="button" class="btn primary sm" data-act="stSaveEdit" data-id="${esc(p.id)}" ${V.busy.has(p.id) ? 'disabled aria-busy="true"' : ''}>${ic('check', 16)}Approve</button></div></div></article>`;
  }
  function card(p) {
    if (p.status === 'approved') return approvedCard(p);
    if (V.edit === p.id && !ro()) return editCard(p);
    const pl = pillarOf(p), chips = reasonChips(p), busy = V.busy.has(p.id), d = busy ? 'disabled' : '';
    const acts = ro() ? '' : `<div class="st-acts">
      ${iconBtn('stApprove', p.id, 'check', 'Approve', 'primary st-ok-btn', d)}
      ${iconBtn('stEdit', p.id, 'pencil', 'Edit', 'ghost', d)}
      ${iconBtn('stReject', p.id, 'x', 'Reject', 'ghost', d, 'aria-haspopup="dialog"')}
      ${iconBtn('stMore', p.id, 'more', 'More', 'ghost', d, 'aria-haspopup="menu"')}</div>`;
    const more = p.angle || p.why ? `<details class="st-more"><summary>${ic('chevD', 14)}<span>Details</span></summary>${p.angle ? `<p>${esc(p.angle)}</p>` : ''}${p.why ? `<p class="st-whyt">${ic('alert', 13)}<span>${esc(p.why)}</span></p>` : ''}</details>` : '';
    return `<article class="st-card ${busy ? 'busy' : ''}" data-stid="${esc(p.id)}" style="--pc:${pl.color}" aria-busy="${busy}">
      <div class="st-top">${meta(p, pl, busy ? '<i class="spin" aria-hidden="true"></i>' : '')}${acts}</div>
      <h3 class="st-t">${esc(p.title)}</h3>
      ${chips.length || more ? `<div class="st-foot">${chips.length ? `<span class="st-srcs">${chips.map(chip).join('')}</span>` : ''}${more}</div>` : ''}</article>`;
  }
  /** "Proposed Mon 7 Dec by the weekly run" when the week's ideas come from one run */
  const proposedBy = (items) => {
    const ids = new Set(items.map((p) => p.run && p.run.id)); if (ids.size !== 1) return '';
    const r = items[0].run; if (!r || typeof r.at !== 'string') return '';
    return `${r.kind === 'weekly' ? 'Proposed' : 'Planned'} ${dayLabel(r.at.slice(0, 10), true)}${r.kind === 'weekly' ? ' by the weekly run' : ''}`;
  };
  function week(g, today) {
    const pend = g.items.filter((p) => p.status === 'pending'), by = proposedBy(g.items);
    const all = !ro() && pend.length > 1 ? `<button type="button" class="btn secondary sm" data-act="stApproveAll" data-id="${g.week}" ${pend.some((p) => V.busy.has(p.id)) ? 'disabled' : ''}>${ic('check', 16)}Approve all</button>` : '';
    const nd = ro() ? 0 : draftables(g.items).length, bt = V.batch && V.batch.week === g.week ? V.batch : null;
    const draft = bt ? `<button type="button" class="btn secondary sm" disabled aria-busy="true"><i class="spin" aria-hidden="true"></i>Drafting ${bt.i}/${bt.n}…</button>`
      : nd ? `<button type="button" class="btn secondary sm" data-act="stDraftAll" data-id="${g.week}" ${draftBusy() ? 'disabled' : ''}>${ic('wand', 14)}Draft all</button>` : '';
    return `<section class="st-week" aria-labelledby="stW-${g.week}"><div class="st-wh"><h2 id="stW-${g.week}">${weekTitle(g.week, today)}</h2><span class="st-count" title="${esc([by, `${g.items.length} idea${g.items.length === 1 ? '' : 's'}`].filter(Boolean).join(' · '))}">${g.items.length}</span><span class="grow"></span>${draft}${all}</div>
      <div class="st-cards">${g.items.map(card).join('')}</div></section>`;
  }
  function inbox(bid, setUp, today) {
    const b = brand(), e = entry(bid);
    if (!setUp) return `<div class="widget st-setup">${ic('trend', 28)}<b>Tell the strategist about ${esc(b.name)}: 3+ pillars and a posting rhythm</b>
      <p class="sm-t muted">It plans posts from your pillars, the news and the economic calendar. You approve every idea before it reaches the calendar.</p>
      ${ro() ? '<p class="xs-t muted">Ask an Owner or Editor to set it up.</p>' : `<div class="row" style="gap:8px;justify-content:center"><button type="button" class="btn primary sm" data-act="stSettings">Set up</button><button type="button" class="btn secondary sm" data-act="stSuggestPillars">✦ Suggest pillars</button></div>`}</div>`;
    if (!e.props && (V.loading.has(bid) || !e.err)) return `<div class="st-cards" aria-busy="true" aria-label="Loading ideas">${[0, 1, 2].map(() => '<div class="st-card st-sk"><span class="skel sk-line"></span><span class="skel" style="height:18px;width:70%"></span><span class="skel sk-line" style="width:90%"></span></div>').join('')}</div>`;
    if (!e.props) return `<div class="empty7">${ic('alert', 28)}<b>Couldn’t load the ideas</b><p class="sm-t">${esc(e.err)}</p><button type="button" class="btn secondary sm" data-act="stReload">${ic('refresh', 15)}Try again</button></div>`;
    const groups = groupByWeek(view(bid), { today });
    const planning = V.planning && V.planning.bid === bid ? `<div class="st-busy" role="status"><i class="spin" aria-hidden="true"></i>Planning ${esc(RANGES.find(([k]) => k === V.planning.range)[1].toLowerCase())}… this can take a minute.</div>` : '';
    const expired = view(bid).filter((p) => p.status === 'expired' || (p.status === 'pending' && p.date < today)); // the same list groupByWeek counts
    const exp = groups.expired ? `<div class="st-exp"><button type="button" class="st-exph" data-act="stExp" aria-expanded="${V.expOpen}">${ic(V.expOpen ? 'chevD' : 'chevR', 14)}Expired (${groups.expired})</button>
      ${V.expOpen ? `<ul>${expired.map((p) => `<li><span class="xs-t muted">${dayLabel(p.date, true)}</span> ${esc(p.title)}</li>`).join('')}</ul>` : ''}</div>` : '';
    if (!groups.length) return `${planning}<div class="empty7">${ic('trend', 28)}<b>No ideas waiting</b><p class="sm-t">${ro() ? 'Proposed posts show here once someone plans them.' : 'Plan next week and the strategist proposes posts for its open days.'}</p>${ro() || planning ? '' : `<button type="button" class="btn primary sm" data-act="stPlan" data-range="next-week">Plan next week</button>`}</div>${exp}`;
    return `${planning}${groups.map((g) => week(g, today)).join('')}${exp}`;
  }
  function trends(bid) {
    const e = entry(bid), t = e.trends, loading = V.tLoading.has(bid);
    const head = `<div class="st-th"><h2 id="stTrH">Trending now</h2>${ro() ? '' : `<button type="button" class="btn ghost sm" data-act="stRefreshTrends" ${loading ? 'disabled aria-busy="true"' : ''}>${loading ? '<i class="spin" aria-hidden="true"></i>' : ic('refresh', 15)}Refresh</button>`}</div>`;
    let body;
    if (!t && loading) body = `<div aria-busy="true" aria-label="Loading trends">${[0, 1, 2, 3].map(() => '<div class="st-tr"><span class="skel" style="height:14px;width:60%"></span><span class="skel sk-line" style="width:90%"></span></div>').join('')}</div>`;
    else if (!t) body = `<p class="sm-t muted">${esc(e.tErr || 'No trends yet.')}</p><button type="button" class="btn secondary sm" data-act="stRefreshTrends">${ic('refresh', 15)}Try again</button>`;
    else {
      const when = t.at ? new Date(t.at).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' }) : '';
      body = `<p class="xs-t muted st-trsub" title="${t.ranked ? 'Ranked for this brand by AI' : 'Latest headlines on the brand topics (add an AI key to rank them)'}${when ? ` · ${when}` : ''}">${t.ranked ? '✦ Ranked by AI' : 'Latest headlines'}</p>${t.list.length ? t.list.slice(0, MAX_TRENDS).map((x, i) => {
        const chips = whyChips(x).slice(0, 2), busy = V.trendBusy === bid + ':' + i, heat = String(x.heat || '').toLowerCase();
        return `<div class="st-tr"><div class="st-trb"><b title="${esc(x.why || x.topic)}">${esc(x.topic)}</b>
          <div class="st-trm">${heat ? `<span class="st-heat ${esc(heat)}" title="${esc(x.heat)}" aria-label="${esc(x.heat)}">${ic(heat === 'upcoming' ? 'cal' : 'trend', 12)}</span>` : ''}${chips.map(chip).join('')}</div></div>
          ${ro() ? '' : `<button type="button" class="btn secondary icon sm st-ib" data-act="stTrendPlan" data-i="${i}" title="Plan a post on this" aria-label="Plan a post on ${esc(x.topic)}" ${busy || V.trendBusy ? 'disabled' : ''}>${busy ? '<i class="spin" aria-hidden="true"></i>' : ic('plus', 16)}</button>`}</div>`;
      }).join('') : `<p class="sm-t muted">Nothing trending for ${esc(brand().name)}’s topics right now.</p>`}`;
    }
    return `<aside class="widget st-trends" aria-labelledby="stTrH">${head}${body}</aside>`;
  }
  function page() {
    const b = brand(), bid = b.id, st = strategy(), setUp = isSetUp(st), e = entry(bid), today = todayKey(), cs = contentsOf(bid);
    const tw = weekStart(today), nw = shift(tw, 7);
    const a = weekProgress({ from: tw, to: shift(tw, 6), strategy: st, contents: cs }), n = weekProgress({ from: nw, to: shift(nw, 6), strategy: st, contents: cs });
    const def = setUp ? pillarDeficits(st, withPillarIds(cs, st), today)[0] : null;
    const pc = def ? PILLAR_COLORS[st.pillars.findIndex((p) => p.id === def.id) % PILLAR_COLORS.length] : '';
    const planning = !!V.planning;
    const plan = ro() ? '' : `<div class="dd pdd st-plan"><button type="button" class="btn primary" data-act="ddt" aria-haspopup="menu" ${setUp && !planning ? '' : 'disabled'} ${planning ? 'aria-busy="true"' : ''}>${planning ? '<i class="spin" aria-hidden="true"></i>Planning…' : `Plan${ic('chevD', 15)}`}</button>
      <div class="ddm" role="menu" hidden>${RANGES.map(([k, l]) => { const w = planRange(k, today); return `<button type="button" role="menuitem" data-act="stPlan" data-range="${k}"><span class="grow">${l}</span><small class="xs-t muted">${dayLabel(w.from, true)} – ${dayLabel(w.to, true)}</small></button>`; }).join('')}</div></div>`;
    const tool = `<div class="ptool ct-tool st-tool"><div class="ptool-l">${STV.modeSwitch ? STV.modeSwitch('strategy') : ''}</div>
      <div class="ptool-r">${plan}<button type="button" class="picon" data-act="stSettings" title="Strategy settings" aria-label="Strategy settings">${ic('settings', 18)}</button></div></div>`;
    const bar = (label, w) => { const pct = w.target ? Math.min(100, Math.round((w.planned / w.target) * 100)) : 0;
      return `<span class="st-prog ${w.target && w.planned >= w.target ? 'full' : ''}" title="${label}: ${w.planned} of ${w.target} posts planned"><span>${label}</span><i style="--v:${pct}%" aria-hidden="true"></i><b>${w.planned}/${w.target}</b></span>`; };
    const rl = runLine(e.run, st.auto), err = !!(e.run && e.run.error);
    const sum = `<div class="st-sum">${bar('This week', a)}${bar('Next week', n)}
      ${def && def.gap > 0 ? `<span class="st-stat" style="--pc:${pc}" title="Most behind: ${esc(def.name)} at ${def.actual}% of posts, target ${def.target}%"><i class="st-dot" aria-hidden="true"></i><span class="st-sn">${esc(def.name)}</span><b>${def.actual}/${def.target}%</b></span>` : ''}
      <button type="button" class="st-stat st-run ${err ? 'err' : st.auto ? 'on' : ''}" data-act="stSettings" title="${esc(rl)}">${ic(err ? 'alert' : st.auto ? 'clock' : 'clock', 14)}<span>${err ? 'Run failed' : st.auto ? 'Weekly on' : 'Weekly off'}</span></button></div>`;
    return `${tool}${sum}<div class="st-lay"><div class="st-main">${inbox(bid, setUp, today)}</div>${trends(bid)}</div>`;
  }

  /* ---------- hooks for content-ui (the route and the sidebar count) ---------- */
  STV.view = () => {
    const bid = brand().id, e = entry(bid);
    setTimeout(() => { loadProposals(bid); if (!e.trends && !V.tLoading.has(bid)) loadTrends(bid, false); });
    return `<div class="st-page" data-stview>${page()}</div>`;
  };
  STV.onRoute = () => loadPending(false);

  /* ---------- hooks for the calendar's ghost tiles and open slots (content-ui.js) ---------- */
  /** Tells the calendar the brand's proposals changed (p: the one the server just sent back, when there is one) */
  function notify(bid, p) { if (STV.changed) STV.changed(bid, p); }
  /** The brand's loaded proposals (reconciled with its contents) and the first day they cover, or null before the first load */
  STV.cachedProposals = (bid) => { const e = entry(bid); return e.props ? { from: shift(weekStart(todayKey()), -7), list: view(bid) } : null; };
  STV.isBusy = (id) => V.busy.has(id);
  STV.approve = (p, edits) => { if (guard() && p && !V.busy.has(p.id)) approveWith(p, edits || null); };
  STV.reject = (anchor, p) => { if (p && !V.busy.has(p.id)) rejectPrompt(anchor, p); };
  /** One proposal for a day (POST suggest); resolves with it, rejects with the API error (the caller words it with aiError) */
  STV.suggest = async (date) => {
    if (ro()) throw Object.assign(new Error('View only: ask an Owner or Editor'), { status: 403 });
    const bid = brand().id;
    try { const p = await api(`${base(bid)}/suggest`, { method: 'POST', body: { date } }); replace(bid, p); return p; }
    finally { afterAction(bid); }
  };
  /** Opens the Strategy view with that idea's card highlighted */
  STV.focus = (id) => { V.flash = id || null; location.hash = '#/content/strategy'; };

  /* ---------- popovers (Reject, ⋯): one at a time, Esc or a click outside closes it ---------- */
  let pop = null;
  function closePop(focusBack) { if (!pop) return; const { el, from } = pop; pop = null; el.remove(); if (focusBack && from && from.isConnected) from.focus(); }
  function openPop(anchor, cls, html, label) {
    closePop(false);
    const el = document.createElement('div'); el.className = cls; el.setAttribute('role', cls === 'ct-menu' ? 'menu' : 'dialog'); el.setAttribute('aria-label', label); el.innerHTML = html;
    document.body.append(el);
    const r = anchor.getBoundingClientRect(), w = el.getBoundingClientRect();
    el.style.left = Math.max(8, Math.min(r.right - w.width, win.innerWidth - w.width - 8)) + 'px';
    el.style.top = (r.bottom + 6 + w.height > win.innerHeight - 8 ? Math.max(8, r.top - w.height - 6) : r.bottom + 6) + 'px';
    pop = { el, from: anchor };
    el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePop(true); } });
    return el;
  }
  document.addEventListener('pointerdown', (e) => { if (pop && !pop.el.contains(e.target) && !(pop.from && pop.from.contains(e.target))) closePop(false); }, true);
  addEventListener('hashchange', () => closePop(false));
  addEventListener('scroll', (e) => { if (pop && !pop.el.contains(e.target)) closePop(false); }, true);

  /* ---------- approve, reject, reopen ---------- */
  const guard = () => { if (ro()) { toast('View only: ask an Owner or Editor'); return false; } return true; };
  const setBusy = (ids, on) => { ids.forEach((id) => (on ? V.busy.add(id) : V.busy.delete(id))); paint(); notify(brand().id); };
  /** Puts a proposal the server sent back into the cache; the calendar hears of it even before the cache has loaded */
  const replace = (bid, p) => {
    const e = entry(bid); if (!p || !p.id) return;
    if (e.props) { e.gen++; const i = e.props.findIndex((x) => x.id === p.id); if (i >= 0) e.props[i] = p; else e.props.push(p); }
    notify(bid, p);
  };
  /** Removes contents of a brand by id (the normal content delete: splice + save) */
  const removeContents = (bid, ids) => {
    const arr = contentsOf(bid); let n = 0;
    ids.filter(Boolean).forEach((id) => { const i = arr.findIndex((c) => c.id === id); if (i >= 0) { arr.splice(i, 1); n++; } });
    if (n) { saveAll(); if (location.hash.startsWith('#/content') && !onView()) ctx.route(); }
  };
  /**
   * One approval, server first (decideApproval): approve with a nonce new to this click, then, only after the server's
   * yes, the content (id p_<proposal id>, built from the proposal the server sent back) through the normal save. A
   * failed save reopens the idea. Returns decideApproval's { state: ok | conflict | fail, msg } plus `created`, the
   * content id saved (only when ok).
   */
  async function approveOne(bid, p, edits) {
    if (bid !== S.active) return { state: 'fail', created: null, msg: 'You switched brands, so it stopped' }; // saveContent writes to the active brand
    const url = `${base(bid)}/proposals/${encodeURIComponent(p.id)}`;
    const body = { contentId: 'p_' + p.id, nonce: approveNonce(), ...(edits && Object.keys(edits).length ? { edits } : {}) };
    const r = await decideApproval({
      send: () => api(`${url}/approve`, { method: 'POST', body }),
      save: (sent) => {
        if (bid !== S.active) throw new Error('brand switched');
        const src = sent && sent.id === p.id ? sent : { ...p, ...(edits || {}) }, st = strategy();
        const c = proposalToContent(src, { by: user.name, brand: brand() });
        const i = pillarIndex(st, src.pillar); if (i >= 0) c.pillar = st.pillars[i].id; // the calendar's pillar filter and deficits use ids
        saveContent(c);
      },
      reopen: () => api(`${url}/reopen`, { method: 'POST' }),
      retryable,
    });
    if (r.proposal) replace(bid, r.proposal);
    return { ...r, created: r.state === 'ok' ? 'p_' + p.id : null };
  }
  /** Someone else decided: reload the brand's proposals and say who */
  async function conflict(bid, ids) {
    const e = entry(bid);
    try { const props = await api(`${base(bid)}/proposals?from=${shift(weekStart(todayKey()), -7)}`); if (Array.isArray(props)) { e.props = props; e.gen++; notify(bid); } } catch (err) { /* keep what we have */ }
    const names = new Set();
    ids.forEach((id) => { const now = (e.props || []).find((x) => x.id === id); if (now && now.decidedBy) names.add(now.decidedBy); });
    toast(`Already decided by ${names.size ? [...names].join(', ') : 'someone else'}`);
  }
  /** Reopens one proposal; resolves it, rejects when the server refused or didn't answer */
  const reopenOne = async (bid, id) => { const p = await api(`${base(bid)}/proposals/${encodeURIComponent(id)}/reopen`, { method: 'POST' }); replace(bid, p); return p; };
  /** Undo of approvals: reopen each first, then delete only the contents whose reopen worked */
  async function undoApprove(bid, done) {
    const { undone, failed } = await undoApprovals(done.map((d) => ({ id: d.id, contentId: d.created })), { reopen: (id) => reopenOne(bid, id), remove: (ids) => removeContents(bid, ids) });
    if (failed.length) toast(undone.length ? `${undone.length} back in the inbox, ${failed.length} couldn’t be undone` : (failed.length > 1 ? 'Couldn’t undo these approvals' : 'Couldn’t undo the approval'));
    else toast(undone.length > 1 ? 'Ideas back in the inbox' : 'Idea back in the inbox');
    afterAction(bid);
  }
  async function approveWith(p, edits) {
    const bid = brand().id;
    setBusy([p.id], true);
    const r = await approveOne(bid, p, edits);
    V.busy.delete(p.id);
    if (r.state === 'ok') {
      if (V.edit === p.id) V.edit = null;
      const t = (edits && edits.title) || p.title;
      STV.undoToast(`“${t}” added to the calendar`, () => undoApprove(bid, [{ id: p.id, created: r.created }]));
    } else if (r.state === 'conflict') await conflict(bid, [p.id]);
    else toast(r.msg);
    paint(); afterAction(bid);
  }

  ACT.stApprove = (a) => { if (!guard()) return; const p = find(a.dataset.id); if (p && !V.busy.has(p.id)) approveWith(p, null); };
  ACT.stApproveAll = async (a) => {
    if (!guard()) return;
    const bid = brand().id, today = todayKey();
    const g = groupByWeek(view(bid), { today }).find((w) => w.week === a.dataset.id); if (!g) return;
    const todo = g.items.filter((p) => p.status === 'pending' && !V.busy.has(p.id)); if (!todo.length) return;
    setBusy(todo.map((p) => p.id), true);
    const done = [], clash = [], failed = [];
    for (const p of todo) { // one after another, each the same server-first approval as a single Approve
      const r = await approveOne(bid, p, null);
      V.busy.delete(p.id); paint();
      if (r.state === 'ok') done.push({ id: p.id, created: r.created });
      else if (r.state === 'conflict') clash.push(p.id);
      else failed.push(r.msg);
    }
    if (clash.length) await conflict(bid, clash);
    if (failed.length) toast(`${failed.length} couldn’t be approved: ${failed[0]}`);
    if (done.length) STV.undoToast(`${done.length} idea${done.length === 1 ? '' : 's'} added to the calendar`, () => undoApprove(bid, done));
    paint(); afterAction(bid);
  };
  /* ---------- Draft it / Draft all approved (the drafting itself is Content's: STV.draft) ---------- */
  ACT.stDraft = async (a) => {
    if (!guard() || !STV.draft || draftBusy()) return;
    const id = a.dataset.cid; V.dr.add(id); paint();
    const r = await STV.draft(id); V.dr.delete(id); paint();
    toast(r.ok ? 'Drafted. Check it and make it yours.' : r.error);
  };
  const group = (week) => { const g = groupByWeek(view(brand().id), { today: todayKey() }).find((w) => w.week === week); return g ? g.items : []; };
  /** One after another; progress shows in the week's button; failures are collected and Retry runs only those */
  async function draftRun(bid, week, ids) {
    const open = () => new Set(draftables(group(week)).map((c) => c.id));
    const { done, failed } = await runDraftBatch(ids, {
      draft: STV.draft, isDraftable: (id) => open().has(id), stillActive: () => brand().id === bid, // content saves go to the active brand
      onProgress: (i, n) => { V.batch = { week, i, n }; paint(); },
    });
    V.batch = null; paint();
    const msg = `${done.length} drafted${failed.length ? `, ${failed.length} failed` : ''}`;
    if (failed.length && STV.undoToast) STV.undoToast(msg, () => { if (!draftBusy() && brand().id === bid) draftRun(bid, week, failed); }, 'Retry');
    else toast(msg);
  }
  ACT.stDraftAll = (a) => {
    if (!guard() || !STV.draft || draftBusy()) return;
    const ids = draftables(group(a.dataset.id)).map((c) => c.id); if (!ids.length) return;
    return draftRun(brand().id, a.dataset.id, ids);
  };
  ACT.stEdit = (a) => {
    if (!guard()) return;
    const id = a.dataset.id; V.edit = V.edit === id ? null : id; closePop(false); paint();
    const el = document.querySelector(V.edit ? `[data-stform="${CSS.escape(id)}"] [name="${a.dataset.focus || 'title'}"]` : `[data-act="stEdit"][data-id="${CSS.escape(id)}"]`);
    if (el) el.focus();
  };
  ACT.stSaveEdit = (a) => {
    if (!guard()) return;
    const p = find(a.dataset.id), form = document.querySelector(`[data-stform="${CSS.escape(a.dataset.id)}"]`); if (!p || !form || V.busy.has(p.id)) return;
    const val = (n) => { const x = form.querySelector(`[name="${n}"]`); return x ? x.value.trim() : ''; };
    const edits = {};
    for (const k of ['date', 'format', 'pillar', 'title', 'angle']) { const v = val(k); if (v !== String(p[k] || '')) edits[k] = v; }
    if (edits.title === '') { toast('Give it a title'); return form.querySelector('[name="title"]').focus(); }
    if (edits.date !== undefined && (!/^\d{4}-\d{2}-\d{2}$/.test(edits.date) || edits.date < todayKey())) { toast('Pick today or a later day'); return form.querySelector('[name="date"]').focus(); }
    approveWith(p, edits);
  };
  async function rejectOne(p, reason) {
    closePop(false);
    const bid = brand().id;
    setBusy([p.id], true);
    try {
      replace(bid, await api(`${base(bid)}/proposals/${encodeURIComponent(p.id)}/reject`, { method: 'POST', body: reason ? { reason } : {} }));
      V.busy.delete(p.id);
      STV.undoToast(`“${p.title}” rejected`, async () => {
        try { await reopenOne(bid, p.id); toast('Idea back in the inbox'); } catch (err) { toast((err && err.status === 409 && 'Couldn’t undo: the idea has expired') || 'Couldn’t undo the rejection'); }
        afterAction(bid);
      });
    } catch (e) {
      V.busy.delete(p.id);
      if (e && e.status === 409) await conflict(bid, [p.id]); else toast((e && e.message) || 'Couldn’t reject it');
    }
    paint(); afterAction(bid);
  }
  ACT.stReject = (a) => { const p = find(a.dataset.id); if (p) rejectPrompt(a, p); };
  /** The Reject popover under `a`: a reason chip rejects at once, or a typed reason with Enter or Reject */
  function rejectPrompt(a, p) {
    if (!guard()) return;
    if (pop && pop.from === a) return closePop(true);
    const el = openPop(a, 'st-pop', `<b class="sm-t">Why not? <span class="muted">(optional)</span></b>
      <div class="chips">${REJECT_REASONS.map((r) => `<button type="button" class="chip" data-rr="${esc(r)}">${esc(r)}</button>`).join('')}</div>
      <input class="inp" data-rtext maxlength="200" placeholder="Or say why…" aria-label="Reason">
      <div class="st-acts"><button type="button" class="btn ghost sm" data-rno>Cancel</button><button type="button" class="btn primary sm" data-rgo>Reject</button></div>`, `Reject “${p.title}”`);
    el.addEventListener('click', (e) => {
      const r = e.target.closest('[data-rr]');
      if (r) return rejectOne(p, r.dataset.rr);
      if (e.target.closest('[data-rgo]')) return rejectOne(p, el.querySelector('[data-rtext]').value.trim());
      if (e.target.closest('[data-rno]')) closePop(true);
    });
    el.querySelector('[data-rtext]').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); rejectOne(p, e.target.value.trim()); } });
    el.querySelector('[data-rr]').focus();
  }
  ACT.stMore = (a) => {
    if (!guard()) return;
    const p = find(a.dataset.id); if (!p) return;
    if (pop && pop.from === a) return closePop(true);
    const el = openPop(a, 'ct-menu', `<button type="button" role="menuitem" data-m="another">${ic('refresh', 15)}<span>Another angle</span></button><button type="button" role="menuitem" data-m="move">${ic('cal', 15)}<span>Move to another day</span></button>`, p.title);
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-m]'); if (!b) return;
      closePop(false);
      if (b.dataset.m === 'another') ACT.stAnother(a); else ACT.stMove(a);
    });
    el.addEventListener('keydown', (e) => {
      const bs = [...el.querySelectorAll('[data-m]')], j = bs.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); bs[(j + (e.key === 'ArrowDown' ? 1 : bs.length - 1)) % bs.length].focus(); }
      else if (e.key === 'Tab') closePop(false);
    });
    el.querySelector('[data-m]').focus();
  };
  ACT.stAnother = async (a) => {
    if (!guard()) return;
    const p = find(a.dataset.id); if (!p || V.busy.has(p.id)) return;
    const bid = brand().id;
    setBusy([p.id], true);
    try { replace(bid, await api(`${base(bid)}/proposals/${encodeURIComponent(p.id)}/regenerate`, { method: 'POST' })); V.flash = p.id; toast('Here is another angle'); }
    catch (e) { if (e && e.status === 409) await conflict(bid, [p.id]); else toast(aiError(e)); }
    V.busy.delete(p.id); paint(); afterAction(bid);
  };
  /* A pending idea can only change at approval, so moving it opens the edit form on its day */
  ACT.stMove = (a) => { if (!guard()) return; V.edit = null; ACT.stEdit({ dataset: { id: a.dataset.id, focus: 'date' } }); };

  /* ---------- planning and trends ---------- */
  ACT.stPlan = async (a) => {
    if (!guard()) return;
    if (!isSetUp(strategy())) return toast('Set up the strategy first: 3 pillars and a posting rhythm');
    if (V.planning) return;
    const range = a.dataset.range, w = planRange(range, todayKey()), label = (RANGES.find(([k]) => k === range) || [])[1]; if (!w || !label) return;
    const bid = brand().id;
    V.planning = { bid, range }; paint();
    try {
      const r = await api(`${base(bid)}/plan`, { method: 'POST', body: { ...w, tz: tz() } });
      const e = entry(bid);
      if (r && r.alreadyRan) toast('This week’s plan is already running. Try again in a minute.');
      else {
        const list = (r && Array.isArray(r.proposals)) ? r.proposals : [];
        list.forEach((p) => replace(bid, p)); if (r && r.run) e.run = r.run;
        const skipped = (r && r.run && r.run.skipped) || [];
        toast(list.length ? `${list.length} idea${list.length === 1 ? '' : 's'} proposed for ${label.toLowerCase()}` : skipped.includes('no open slots') ? `${label} is already planned: no open days left` : (r && r.run && r.run.error) || 'No ideas this time. Try again.');
        if (list[0]) V.flash = list[0].id;
      }
    } catch (e) { toast(aiError(e)); }
    V.planning = null; paint(); afterAction(bid);
  };
  ACT.stTrendPlan = async (a) => {
    if (!guard()) return;
    if (!isSetUp(strategy())) return toast('Set up the strategy first: 3 pillars and a posting rhythm');
    const bid = brand().id, e = entry(bid), t = e.trends && e.trends.list[+a.dataset.i]; if (!t || V.trendBusy) return;
    const tomorrow = shift(todayKey(), 1);
    const pend = view(bid).filter((p) => p.status === 'pending');
    const date = openSlots({ from: tomorrow, to: shift(tomorrow, 27), today: tomorrow, strategy: brand().strategy, contents: contentsOf(bid), proposals: pend })[0] || tomorrow;
    V.trendBusy = bid + ':' + a.dataset.i; paint();
    try {
      const p = await api(`${base(bid)}/suggest`, { method: 'POST', body: { date, topic: t.topic } });
      replace(bid, p); V.flash = p && p.id;
      toast(`Planned for ${dayLabel(date, true)}: “${(p && p.title) || t.topic}”`);
    } catch (err) { toast(aiError(err)); }
    V.trendBusy = null; paint(); afterAction(bid);
  };
  ACT.stRefreshTrends = () => { if (!guard()) return; loadTrends(brand().id, true); };
  ACT.stReload = () => loadProposals(brand().id);
  ACT.stExp = (a, e) => { e && e.preventDefault && e.preventDefault(); V.expOpen = !V.expOpen; paint(); };
  ACT.stSettings = () => openSettings();
  ACT.stSuggestPillars = () => { if (!guard()) return; openSettings(); setTimeout(() => ACT.sgSuggest && ACT.sgSuggest(), 0); };
}
