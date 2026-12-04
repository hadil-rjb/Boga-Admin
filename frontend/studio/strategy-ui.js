/* ============================================================
   Studio Strategy UI: the Strategy tab of the Brand kit (brand.strategy): content pillars (name, one line, target share,
   drag or arrow keys to reorder), posting rhythm, economic-calendar markets and the weekly-run switch. installStrategy(ctx)
   registers BKP.strategy and the ACT.sg* actions. Everything saved goes through normalizeStrategy() (shares add up to 100).
   ✦ Suggest pillars shows cards from POST /ai/social-content; nothing is written until the person adds them.
   Viewers (and read-only workspaces) only look; only Owners (admin) change the weekly switch.
   installStrategyView(ctx) puts the post ideas on the Content calendar (see its own header below): the proposal cache,
   ✦ Plan ▾, the Ideas tab of the side panel and the idea popover, lent to content-ui.js through ctx.STV.
   ============================================================ */
import { PILLAR_COLORS, COUNTRY_CODES, MAX_PILLARS, REJECT_REASONS, normalizeStrategy, cleanPillarSuggestions, addPillars, isSetUp, weekStart, openSlots, proposalToContent } from './strategy-model.js';
import { whyChips, reconcile, planRange, pillarIndex, dayLabel, runDraftBatch, approveNonce, decideApproval, undoApprovals } from './strategy-view.js';
import { aiRequest, aiError } from './content-ai.js';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** The risk warning wording a brand starts from when it turns the rule on */
const RISK_DEFAULT = 'Risk warning: trading carries a high risk of losing money.';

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
    const rw = st.riskWarning, rules = `<div class="phead"><div><h2>Post rules</h2><p>Checked by the Content Formula check on every post. Off unless your brand needs them (brokers usually do).</p></div></div>
      <div class="swlist"><div class="swrow"><div class="grow"><b>Risk warning on every slide</b><p>The wording each slide must carry.</p>
        ${rw ? `<input class="inp st-rw" data-sg="risk" maxlength="200" value="${esc(rw)}" placeholder="${esc(RISK_DEFAULT)}" aria-label="Risk warning wording" ${d}>` : ''}</div>
        <button class="sw ${rw ? 'on' : ''}" data-act="sgRisk" aria-label="Risk warning on every slide" aria-pressed="${!!rw}" ${d}><span></span></button></div>
      <div class="swrow"><div class="grow"><b>Swipe cue on every slide but the last</b><p>"Swipe →" or similar, so a shared slide still invites the swipe.</p></div>
        <button class="sw ${st.swipeCue ? 'on' : ''}" data-act="sgSwipe" aria-label="Swipe cue on every slide but the last" aria-pressed="${st.swipeCue}" ${d}><span></span></button></div></div>`;
    return `${pillars}${rhythm}${markets}${rules}${weekly}`;
  };

  const edit = (fn) => (a) => { if (ro()) return toast('View only'); fn(a); };
  let lastRisk = ''; // the wording last turned off, offered again when the toggle comes back on
  ACT.sgRisk = edit(() => {
    const st = cur();
    if (st.riskWarning) { lastRisk = st.riskWarning; st.riskWarning = ''; } else st.riskWarning = lastRisk || RISK_DEFAULT;
    commit(st);
    if (st.riskWarning) { const x = document.querySelector('[data-sg="risk"]'); x && x.focus(); }
  });
  ACT.sgSwipe = edit(() => { const st = cur(); st.swipeCue = !st.swipeCue; commit(st); });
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
    if (k === 'risk') { const st = cur(); st.riskWarning = t.value.trim(); return st.riskWarning ? commitQuiet(st) : commit(st); } // emptied: the rule turns off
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
   Post ideas on the Content calendar (#/content). The Content section is calendar only; this installs what the calendar
   borrows through ctx.STV: the proposal cache per brand (STV.cachedProposals), the toolbar's ✦ Plan ▾ (STV.planMenu:
   next week, this month, next month, then Strategy settings), the side panel's Ideas tab (STV.ideasPanel /
   STV.ideaCount: pending ideas, approved ideas still to draft, the events radar's Up next and Running stories
   (STV.radar.ideasSections, radar-ui.js), Trending) and the idea popover a dashed tile or an Ideas
   row opens (STV.openIdea: Approve, Edit in a modal, Reject with reasons). The calendar hears of every change through
   STV.changed and repaints. Data loads from the strategy API (proposals at most once a minute on routes to the calendar,
   trends once the Ideas tab shows).
   Approve is server first: approve is sent with a nonce new per click (a network failure or 5xx is retried once with
   the same nonce), and only after the server's yes is the content (id p_<proposal id>) saved; a 409 means someone else
   decided and nothing is saved. Undo reopens first and deletes only the contents whose reopen worked.
   S.stPending (the active brand's waiting proposals, shown in the sidebar) is refreshed on routes to #/content* and
   after every action. Viewers (and read-only workspaces) see the ideas without the action buttons.
   ============================================================ */
const RANGES = [['next-week', 'Next week'], ['this-month', 'This month'], ['next-month', 'Next month']];
const KIND_ICON = { news: 'trend', event: 'cal', occasion: 'star', pillar: 'layers' };
const MAX_TRENDS = 8;

export function installStrategyView(ctx) {
  const { S, ACT, ic, esc, toast, user, brand, saveContent, save: saveAll, persist, api, modal, STV, openSettings, paintPending } = ctx;
  const { document, window: win, addEventListener, setTimeout } = ctx.scope;
  const ro = () => !!persist.readOnly || user.role === 'viewer';
  const pad2 = (n) => String(n).padStart(2, '0');
  const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
  const shift = (k, n) => { const [y, m, d] = k.split('-').map(Number), x = new Date(Date.UTC(y, m - 1, d + n)); return `${x.getUTCFullYear()}-${pad2(x.getUTCMonth() + 1)}-${pad2(x.getUTCDate())}`; };
  const strategy = () => normalizeStrategy(brand().strategy, brand());
  const base = (bid) => '/social/strategy/' + encodeURIComponent(bid);
  const from0 = () => shift(weekStart(todayKey()), -7);
  const tz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { return undefined; } };
  const contentsOf = (bid) => ((S.data[bid] || {}).contents || []);
  const retryable = (e) => !e || !e.status || e.status >= 500;

  /* Per brand: proposals and trends; loading flags; what is busy */
  const cache = new Map();
  const entry = (bid) => { if (!cache.has(bid)) cache.set(bid, { props: null, err: '', at: 0, trends: null, tErr: '', gen: 0 }); return cache.get(bid); };
  const V = { dr: new Set(), batch: null, loading: new Set(), again: new Set(), tLoading: new Set(), busy: new Set(), planning: null, trendBusy: null };
  const pendingBy = {};
  Object.defineProperty(S, 'stPending', { get: () => pendingBy[S.active] || 0, configurable: true });
  const find = (id) => (entry(brand().id).props || []).find((p) => p.id === id);
  const view = (bid) => reconcile(entry(bid).props || [], contentsOf(bid));
  const pendingList = (bid) => { const t = todayKey(); return view(bid).filter((p) => p.status === 'pending' && p.date >= t).sort((a, b) => a.date.localeCompare(b.date) || String(a.title || '').localeCompare(String(b.title || ''))); };

  /* ---------- loading ---------- */
  /** Loads a brand's proposals. A load asked for while one is running is queued (once), and an answer that started
   *  before an action changed the list (replace() bumps e.gen) is dropped for that queued reload */
  async function loadProposals(bid) {
    if (V.loading.has(bid)) { V.again.add(bid); return; }
    V.loading.add(bid);
    const e = entry(bid), gen = e.gen;
    try {
      const props = await api(`${base(bid)}/proposals?from=${from0()}`);
      if (e.gen !== gen) throw Object.assign(new Error('stale'), { stale: true });
      e.props = Array.isArray(props) ? props : []; e.err = '';
      pendingBy[bid] = pendingList(bid).length; paintPending();
    } catch (err) { if (err && err.stale) V.again.add(bid); else e.err = (err && err.message) || 'Could not load the ideas'; }
    e.at = Date.now();
    V.loading.delete(bid);
    if (V.again.delete(bid)) return loadProposals(bid);
    notify(bid);
  }
  /** The last trends list per brand, kept in this browser so the panel shows it at once on the next visit */
  const TKEY = (bid) => 'uxb.trends.' + bid;
  const savedTrends = (bid) => { try { const x = JSON.parse(localStorage.getItem(TKEY(bid)) || 'null'); return x && Array.isArray(x.list) ? x : null; } catch (e) { return null; } };
  async function loadTrends(bid, refresh) {
    if (V.tLoading.has(bid)) return;
    const e = entry(bid);
    if (!e.trends && !refresh) e.trends = savedTrends(bid); // last list first, the fresh one replaces it when it lands
    V.tLoading.add(bid); notify(bid);
    try {
      const r = await api(`${base(bid)}/trends${refresh ? '?refresh=1' : ''}`);
      e.trends = { list: Array.isArray(r && r.trends) ? r.trends : [], at: r && r.at, ranked: !!(r && r.ranked) }; e.tErr = '';
      try { localStorage.setItem(TKEY(bid), JSON.stringify(e.trends)); } catch (err) { /* private mode: just no instant list next time */ }
    } catch (err) { e.tErr = (err && err.message) || 'Could not load the trends'; }
    V.tLoading.delete(bid); notify(bid);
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
  /** Tells the calendar the brand's proposals changed (p: the one the server just sent back, when there is one); it repaints */
  function notify(bid, p) { if (STV.changed) STV.changed(bid, p); }
  const paint = () => notify(brand().id);

  /* ---------- pieces ---------- */
  const chip = (c) => c.url
    ? `<a class="st-src ${c.kind}" href="${esc(c.url)}" target="_blank" rel="noopener noreferrer"${c.title ? ` title="${esc(c.title)}"` : ''}>${ic(KIND_ICON[c.kind], 12)}<span>${esc(c.label)}</span></a>`
    : `<span class="st-src ${c.kind}"${c.title ? ` title="${esc(c.title)}"` : ''}>${ic(KIND_ICON[c.kind], 12)}<span>${esc(c.label)}</span></span>`;
  const pillarOf = (p) => {
    const st = strategy(), i = pillarIndex(st, p.pillar);
    return { name: i >= 0 ? st.pillars[i].name : p.pillar || '', color: i >= 0 ? PILLAR_COLORS[i % PILLAR_COLORS.length] : 'var(--text-3)' };
  };
  /** Day badge, format icon and pillar: one quiet line, the words live in tooltips */
  const meta = (p, pl) => {
    const fmt = p.format === 'carousel' ? 'Carousel' : 'Single post';
    return `<span class="st-meta"><span class="st-day">${esc(dayLabel(p.date))}</span><span class="st-fmt" title="${fmt}" aria-label="${fmt}">${ic(p.format === 'carousel' ? 'layers' : 'image', 14)}</span>${pl.name ? `<span class="st-pc" title="Pillar: ${esc(pl.name)}"><i aria-hidden="true"></i><span>${esc(pl.name)}</span></span>` : ''}</span>`;
  };
  /** Reason chips: short labels with icons; the full text in the tooltip */
  const SHORT = { pillar: 'Pillar gap' };
  const reasonChips = (p) => whyChips(p).map((c) => ({ ...c, title: c.title || c.label, label: SHORT[c.kind] || c.label }));
  const spin = '<i class="spin" aria-hidden="true"></i>';
  const iconBtn = (act, attr, icon, label, cls = 'ghost', d = '', extra = '') => `<button type="button" class="btn ${cls} icon sm st-ib" data-act="${act}" ${attr} title="${label}" aria-label="${label}" ${d} ${extra}>${ic(icon, 16)}</button>`;

  /** Approved ideas (today or later) whose content is still an empty Idea: what Draft and Draft all take */
  const draftables = () => { const bid = brand().id, t = todayKey(), cs = contentsOf(bid);
    return view(bid).filter((p) => p.status === 'approved' && p.date >= t).map((p) => ({ p, c: cs.find((c) => c.id === p.contentId) }))
      .filter(({ c }) => c && c.status === 'Idea' && !String((c.copy || {}).hook || '').trim()).sort((a, b) => a.p.date.localeCompare(b.p.date)); };
  const draftBusy = () => !!V.batch || V.dr.size > 0;

  /** A pending idea in the Ideas tab: day, title, pillar dot, ✓ and ✕; a click opens the idea popover */
  function ideaRow(p) {
    const pl = pillarOf(p), busy = V.busy.has(p.id), d = busy ? 'disabled' : '', id = `data-id="${esc(p.id)}"`;
    const acts = busy ? spin : ro() ? '' : `<span class="st-iacts">${iconBtn('stApprove', id, 'check', 'Approve', 'ghost st-ok-btn', d)}${iconBtn('stReject', id, 'x', 'Reject', 'ghost', d, 'aria-haspopup="dialog"')}</span>`;
    return `<div class="dcard st-irow ${busy ? 'busy' : ''}" role="button" tabindex="0" data-act="stIdea" ${id} style="--pc:${pl.color}" aria-haspopup="dialog" aria-busy="${busy}" aria-label="${esc(p.title || 'Untitled idea')}, ${esc(dayLabel(p.date, true))}${pl.name ? `, ${esc(pl.name)}` : ''}">
      ${rowBody(p, p.title)}${acts}</div>`;
  }
  /** The Unplanned card's look: format icon box, title, then a quiet "Wed 9 · ● Pillar" line */
  function rowBody(p, title) {
    const pl = pillarOf(p), fmt = p.format === 'carousel' ? 'layers' : 'doc';
    return `<div class="thumbbox ct-ib">${ic(fmt, 18)}</div><div class="grow"><p class="sm-t st-it">${esc(title || 'Untitled idea')}</p><small class="xs-t muted"><span>${esc(dayLabel(p.date))}</span>${pl.name ? `<span aria-hidden="true">·</span><i class="pdot" style="--c:${pl.color}"></i><span class="st-ipl">${esc(pl.name)}</span>` : ''}</small></div>`;
  }
  /** An approved idea still empty: opens its content; the wand drafts it */
  function draftRow({ p, c }) {
    const pl = pillarOf(p), on = V.dr.has(c.id);
    return `<div class="dcard st-irow" role="button" tabindex="0" data-act="ctOpen" data-cid="${esc(c.id)}" style="--pc:${pl.color}" aria-label="${esc(c.title || p.title)}, ${esc(dayLabel(p.date, true))}, approved idea">
      ${rowBody(p, c.title || p.title)}
      ${on ? spin : `<span class="st-iacts">${iconBtn('stDraft', `data-cid="${esc(c.id)}"`, 'wand', 'Draft with AI', 'ghost', draftBusy() ? 'disabled' : '')}</span>`}</div>`;
  }
  function trends(bid) {
    const e = entry(bid), t = e.trends, loading = V.tLoading.has(bid);
    const when = t && t.at ? new Date(t.at).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' }) : '';
    const sub = t ? `<small class="xs-t muted" title="${t.ranked ? 'Ranked for this brand by AI' : 'Latest headlines on the brand topics (add an AI key to rank them)'}${when ? ` · ${when}` : ''}">${t.ranked ? '✦ Ranked by AI' : 'Latest headlines'}</small>` : '';
    const head = `<div class="st-ish"><b>Trending</b>${sub}<span class="grow"></span>${ro() ? '' : `<button type="button" class="btn ghost icon sm st-ib" data-act="stRefreshTrends" title="Refresh" aria-label="Refresh trends" ${loading ? 'disabled aria-busy="true"' : ''}>${loading ? spin : ic('refresh', 15)}</button>`}</div>`;
    let body;
    if (!t && loading) body = `<div aria-busy="true" aria-label="Loading trends">${[0, 1, 2].map(() => '<div class="st-tr"><span class="skel sk-line" style="width:85%"></span></div>').join('')}</div>`;
    else if (!t) body = `<p class="xs-t muted">${esc(e.tErr || 'No trends yet.')}</p>`;
    else if (!t.list.length) body = `<p class="xs-t muted">Nothing trending for ${esc(brand().name)}’s topics right now.</p>`;
    else body = t.list.slice(0, MAX_TRENDS).map((x, i) => {
      const src = whyChips(x).slice(0, 1), busy = V.trendBusy === bid + ':' + i, heat = String(x.heat || '').toLowerCase();
      return `<div class="st-tr"><div class="st-trb"><b title="${esc(x.why || x.topic)}">${esc(x.topic)}</b>
        <div class="st-trm">${heat ? `<span class="st-heat ${esc(heat)}" title="${esc(x.heat)}" aria-label="${esc(x.heat)}">${ic(heat === 'upcoming' ? 'cal' : 'trend', 12)}</span>` : ''}${src.map(chip).join('')}</div></div>
        ${ro() ? '' : `<button type="button" class="btn secondary icon sm st-ib" data-act="stTrendPlan" data-i="${i}" title="Plan a post on this" aria-label="Plan a post on ${esc(x.topic)}" ${busy || V.trendBusy ? 'disabled' : ''}>${busy ? spin : ic('plus', 16)}</button>`}</div>`;
    }).join('');
    return `<section class="st-isec" aria-label="Trending">${head}${body}</section>`;
  }

  /* ---------- hooks for the calendar (content-ui.js) ---------- */
  /** ✦ Plan ▾ for the toolbar (nothing for viewers); disabled until the brand has its pillars */
  STV.planMenu = () => {
    if (ro()) return '';
    const setUp = isSetUp(strategy()), today = todayKey(), planning = !!V.planning;
    const tip = planning ? 'Planning… this can take a minute' : setUp ? '' : 'Set up pillars in Brand kit → Strategy';
    return `<div class="dd pdd st-plan"${tip ? ` title="${tip}"` : ''}><button type="button" class="btn secondary st-planb" data-act="ddt" aria-haspopup="menu" aria-label="Plan posts with AI" ${setUp && !planning ? '' : 'disabled'} ${planning ? 'aria-busy="true"' : ''}>${planning ? spin : '<span aria-hidden="true">✦</span>'}<span class="st-planl">${planning ? 'Planning…' : 'Plan'}</span>${planning ? '' : ic('chevD', 14)}</button>
      <div class="ddm" role="menu" hidden>${RANGES.map(([k, l]) => { const w = planRange(k, today); return `<button type="button" role="menuitem" data-act="stPlan" data-range="${k}"><span class="grow">${l}</span><small class="xs-t muted">${dayLabel(w.from, true)} – ${dayLabel(w.to, true)}</small></button>`; }).join('')}
        <div class="pdd-sep"></div><button type="button" role="menuitem" data-act="stSettings">${ic('settings', 15)}<span class="grow">Strategy settings</span></button></div></div>`;
  };
  /** The number on the Ideas tab: the loaded pending ideas, else the server's count */
  STV.ideaCount = () => { const bid = brand().id; return entry(bid).props ? pendingList(bid).length : S.stPending | 0; };
  /** The Ideas tab: pending ideas, approved ones to draft, Up next and Running stories, then Trending */
  STV.ideasPanel = () => {
    const b = brand(), bid = b.id, e = entry(bid), radar = STV.radar ? STV.radar.ideasSections() : ''; // Up next and Running stories (radar-ui.js)
    if (!isSetUp(strategy())) return `<div class="st-ideas"><div class="st-iempty">${ic('trend', 24)}<b>Get post ideas</b><p class="xs-t muted">Add 3+ pillars and a posting rhythm. The strategist proposes posts; you approve each one.</p>${ro() ? '<p class="xs-t muted">Ask an Owner or Editor to set it up.</p>' : '<button type="button" class="btn primary sm" data-act="stSettings">Set up</button>'}</div>${radar}</div>`;
    if (!e.props && !e.err && !V.loading.has(bid)) setTimeout(() => loadProposals(bid));
    if (!e.trends && !e.tErr && !V.tLoading.has(bid)) setTimeout(() => loadTrends(bid, false));
    const planning = V.planning && V.planning.bid === bid ? `<div class="st-busy" role="status">${spin}Planning ${esc(RANGES.find(([k]) => k === V.planning.range)[1].toLowerCase())}…</div>` : '';
    let ideas;
    if (!e.props && !e.err) ideas = `<div aria-busy="true" aria-label="Loading ideas">${[0, 1, 2].map(() => '<div class="st-irow st-sk"><span class="skel sk-line"></span></div>').join('')}</div>`;
    else if (!e.props) ideas = `<div class="st-iempty">${ic('alert', 22)}<p class="xs-t muted">${esc(e.err)}</p><button type="button" class="btn secondary sm" data-act="stReload">${ic('refresh', 15)}Try again</button></div>`;
    else {
      const L = pendingList(bid);
      ideas = L.length ? `<div class="st-ilist">${L.map(ideaRow).join('')}</div>` : `<div class="st-iempty">${ic('trend', 22)}<b>No ideas waiting</b><p class="xs-t muted">${ro() ? 'Proposed posts show here once someone plans them.' : 'Use ✦ Plan in the toolbar and the strategist proposes posts for the open days.'}</p></div>`;
    }
    const dr = ro() || !e.props ? [] : draftables(), bt = V.batch;
    const all = bt ? `<button type="button" class="btn secondary sm" disabled aria-busy="true">${spin}${bt.i}/${bt.n}</button>`
      : dr.length > 1 ? `<button type="button" class="btn secondary sm" data-act="stDraftAll" ${draftBusy() ? 'disabled' : ''}>${ic('wand', 14)}Draft all</button>` : '';
    const drafts = dr.length ? `<section class="st-isec" aria-label="Approved, to draft"><div class="st-ish"><b>To draft</b><small class="xs-t muted">${dr.length}</small><span class="grow"></span>${all}</div><div class="st-ilist">${dr.map(draftRow).join('')}</div></section>` : '';
    return `<div class="st-ideas">${planning}${ideas}${drafts}${radar}${trends(bid)}</div>`;
  };
  STV.onRoute = () => {
    loadPending(false);
    const bid = brand().id, e = entry(bid);
    if (isSetUp(strategy()) && !V.loading.has(bid) && ((!e.props && !e.err) || Date.now() - e.at > 60000)) setTimeout(() => loadProposals(bid));
  };
  /** The brand's loaded proposals (reconciled with its contents) and the first day they cover, or null before the first load */
  STV.cachedProposals = (bid) => { const e = entry(bid); return e.props ? { from: from0(), list: view(bid) } : null; };
  STV.isBusy = (id) => V.busy.has(id);
  STV.approve = (p, edits) => { if (guard() && p && !V.busy.has(p.id)) approveWith(p, edits || null); };
  STV.openIdea = (anchor, p) => { if (p) ideaPop(anchor, p); };
  /** One proposal for a day (POST suggest); resolves with it, rejects with the API error (the caller words it with aiError) */
  STV.suggest = async (date) => {
    if (ro()) throw Object.assign(new Error('View only: ask an Owner or Editor'), { status: 403 });
    const bid = brand().id;
    try { const p = await api(`${base(bid)}/suggest`, { method: 'POST', body: { date } }); replace(bid, p); return p; }
    finally { afterAction(bid); }
  };

  /* ---------- popovers (the idea card, Reject): one at a time, Esc or a click outside closes it ---------- */
  let pop = null;
  function closePop(focusBack) { if (!pop) return; const { el, from } = pop; pop = null; el.remove(); if (focusBack && from && from.isConnected) from.focus(); }
  function openPop(anchor, cls, html, label) {
    closePop(false);
    const el = document.createElement('div'); el.className = cls; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', label); el.tabIndex = -1; el.innerHTML = html;
    document.body.append(el);
    const r = anchor.getBoundingClientRect(), w = el.getBoundingClientRect();
    el.style.left = Math.max(8, Math.min(r.left, win.innerWidth - w.width - 8)) + 'px';
    el.style.top = (r.bottom + 6 + w.height > win.innerHeight - 8 ? Math.max(8, r.top - w.height - 6) : r.bottom + 6) + 'px';
    pop = { el, from: anchor };
    el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePop(true); } });
    return el;
  }
  document.addEventListener('pointerdown', (e) => { if (pop && !pop.el.contains(e.target) && !(pop.from && pop.from.contains(e.target))) closePop(false); }, true);
  addEventListener('hashchange', () => closePop(false));
  addEventListener('scroll', (e) => { if (pop && !pop.el.contains(e.target)) closePop(false); }, true);
  /** Where an idea shows now (its tile or its Ideas row), for a popover whose first anchor was repainted away */
  const anchorOf = (from, id) => (from && from.isConnected ? from : document.querySelector(`.st-ghost[data-pid="${CSS.escape(id)}"], [data-act="stIdea"][data-id="${CSS.escape(id)}"]`)) || from;

  /** An idea in a modal, in the project's modal style: read it, then Approve, Edit (same modal) or Reject (reason in the footer) */
  function ideaPop(from, p) { ideaModal(p, from); }
  function ideaModal(p, from, startEdit = false) {
    const pl = pillarOf(p), chips = reasonChips(p), st = strategy(), today = todayKey(), f = 'stE';
    const names = st.pillars.map((x) => x.name).filter(Boolean); if (pl.name && !names.includes(pl.name)) names.unshift(pl.name);
    const fmt = p.format === 'carousel' ? 'Carousel' : 'Single post';
    const head = `<div class="mh st-mh"><span class="st-day">${esc(dayLabel(p.date))}</span><span class="st-mtag">${ic(p.format === 'carousel' ? 'layers' : 'doc', 14)}${fmt}</span>${pl.name ? `<span class="st-mtag"><i class="pdot" style="--c:${pl.color}"></i>${esc(pl.name)}</span>` : ''}<span class="grow"></span><button class="btn ghost icon sm" data-close aria-label="Close">${ic('x')}</button></div>`;
    const view = `<div class="mb st-mbody"><h2 class="st-mt">${esc(p.title || 'Untitled idea')}</h2>
      ${chips.length ? `<div class="st-srcs">${chips.map(chip).join('')}</div>` : ''}
      ${p.angle ? `<div class="st-msec"><small>Angle</small><p>${esc(p.angle)}</p></div>` : ''}
      ${p.why ? `<div class="st-msec"><small>Why now</small><p>${esc(p.why)}</p></div>` : ''}</div>`;
    const form = `<div class="mb"><div class="st-form" data-stform><div class="fgrid">
        <div class="fld"><label for="${f}-d">Day</label><input type="date" class="inp" id="${f}-d" name="date" min="${today}" value="${esc(p.date)}"></div>
        <div class="fld"><label for="${f}-f">Format</label><select class="field" id="${f}-f" name="format">${[['single', 'Single'], ['carousel', 'Carousel']].map(([v, l]) => `<option value="${v}" ${p.format === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <div class="fld full"><label for="${f}-p">Pillar</label><select class="field" id="${f}-p" name="pillar">${names.map((n) => `<option value="${esc(n)}" ${n === pl.name ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></div>
        <div class="fld full"><label for="${f}-t">Title</label><input class="inp" id="${f}-t" name="title" maxlength="100" value="${esc(p.title)}"></div>
        <div class="fld full"><label for="${f}-a">Angle</label><textarea class="inp" id="${f}-a" name="angle" maxlength="300" rows="3">${esc(p.angle || '')}</textarea></div>
      </div></div></div>`;
    const d = V.busy.has(p.id) ? 'disabled' : '';
    const footView = ro() ? '' : `<div class="mf"><button class="btn ghost st-rej" data-im="reject" ${d}>${ic('x', 16)}Reject</button><span class="grow"></span><button class="btn secondary" data-im="edit" ${d}>${ic('pencil', 15)}Edit</button><button class="btn primary" data-im="approve" ${d}>${ic('check', 16)}Approve</button></div>`;
    const footEdit = `<div class="mf"><button class="btn ghost" data-im="back">Cancel</button><span class="grow"></span><button class="btn primary" data-im="save">${ic('check', 16)}Approve with changes</button></div>`;
    const footRej = `<div class="mf st-rf"><div class="chips" role="group" aria-label="Why not?">${REJECT_REASONS.map((r) => `<button type="button" class="chip" data-rr="${esc(r)}">${esc(r)}</button>`).join('')}</div>
      <div class="row st-rrow"><input class="inp grow" data-rtext maxlength="200" placeholder="Or say why… (optional)" aria-label="Reason"><button class="btn ghost" data-im="back">Cancel</button><button class="btn primary" data-im="rejgo">Reject</button></div></div>`;
    modal(`<div data-stm>${head}<div data-stmb>${startEdit ? form : view}</div><div data-stmf>${startEdit ? footEdit : footView}</div></div>`, {
      onMount: (bg, close) => {
        const body = bg.querySelector('[data-stmb]'), foot = bg.querySelector('[data-stmf]');
        const show = (b, ft, focus) => { body.innerHTML = b; foot.innerHTML = ft; const el = bg.querySelector(focus); if (el) el.focus(); };
        bg.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } if (e.key === 'Enter' && e.target.matches('[data-rtext]')) { e.preventDefault(); close(); rejectOne(p, e.target.value.trim()); } });
        bg.addEventListener('click', (e) => {
          const r = e.target.closest('[data-rr]'); if (r) { close(); return rejectOne(p, r.dataset.rr); }
          const b = e.target.closest('[data-im]'); if (!b || b.disabled) return;
          const k = b.dataset.im;
          if (k === 'approve') { if (!guard()) return; close(); approveWith(p, null); }
          else if (k === 'edit') show(form, footEdit, '[name="title"]');
          else if (k === 'reject') show(view, footRej, '[data-rr]');
          else if (k === 'back') show(view, footView, '[data-im="approve"]');
          else if (k === 'rejgo') { close(); rejectOne(p, bg.querySelector('[data-rtext]').value.trim()); }
          else if (k === 'save') {
            if (!guard() || V.busy.has(p.id)) return;
            const fm = bg.querySelector('[data-stform]'), val = (n) => { const x = fm.querySelector(`[name="${n}"]`); return x ? x.value.trim() : ''; };
            const edits = {};
            for (const n of ['date', 'format', 'pillar', 'title', 'angle']) { const v = val(n); if (v !== String(p[n] || '')) edits[n] = v; }
            if (edits.title === '') { toast('Give it a title'); return fm.querySelector('[name="title"]').focus(); }
            if (edits.date !== undefined && (!/^\d{4}-\d{2}-\d{2}$/.test(edits.date) || edits.date < todayKey())) { toast('Pick today or a later day'); return fm.querySelector('[name="date"]').focus(); }
            close(); approveWith(p, Object.keys(edits).length ? edits : null);
          }
        });
        const first = bg.querySelector(startEdit ? '[name="title"]' : '[data-im="approve"]') || bg.querySelector('[data-close]'); if (first) first.focus();
      },
      onClose: () => { const a = anchorOf(from, p.id); if (a && a.isConnected) a.focus({ preventScroll: true }); },
    });
  }
  function editModal(p, from) { if (guard()) ideaModal(p, from, true); }

  /* ---------- approve, reject, reopen ---------- */
  const guard = () => { if (ro()) { toast('View only: ask an Owner or Editor'); return false; } return true; };
  const setBusy = (ids, on) => { ids.forEach((id) => (on ? V.busy.add(id) : V.busy.delete(id))); paint(); };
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
    if (n) { saveAll(); if (location.hash.startsWith('#/content')) ctx.route(); }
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
    try { const props = await api(`${base(bid)}/proposals?from=${from0()}`); if (Array.isArray(props)) { e.props = props; e.gen++; notify(bid); } } catch (err) { /* keep what we have */ }
    const names = new Set();
    ids.forEach((id) => { const now = (e.props || []).find((x) => x.id === id); if (now && now.decidedBy) names.add(now.decidedBy); });
    toast(`Already decided by ${names.size ? [...names].join(', ') : 'someone else'}`);
  }
  /** Reopens one proposal; resolves it, rejects when the server refused or didn't answer */
  const reopenOne = async (bid, id) => { const p = await api(`${base(bid)}/proposals/${encodeURIComponent(id)}/reopen`, { method: 'POST' }); replace(bid, p); return p; };
  /** Undo of approvals: reopen each first, then delete only the contents whose reopen worked */
  async function undoApprove(bid, done) {
    const { undone, failed } = await undoApprovals(done.map((d) => ({ id: d.id, contentId: d.created })), { reopen: (id) => reopenOne(bid, id), remove: (ids) => removeContents(bid, ids) });
    if (failed.length) toast(undone.length ? `${undone.length} back in Ideas, ${failed.length} couldn’t be undone` : (failed.length > 1 ? 'Couldn’t undo these approvals' : 'Couldn’t undo the approval'));
    else toast('Back in Ideas');
    afterAction(bid);
  }
  async function approveWith(p, edits) {
    const bid = brand().id;
    setBusy([p.id], true);
    const r = await approveOne(bid, p, edits);
    V.busy.delete(p.id);
    if (r.state === 'ok') {
      const t = (edits && edits.title) || p.title;
      STV.undoToast(`“${t}” added to the calendar`, () => undoApprove(bid, [{ id: p.id, created: r.created }]));
    } else if (r.state === 'conflict') await conflict(bid, [p.id]);
    else toast(r.msg);
    paint(); afterAction(bid);
  }

  ACT.stApprove = (a) => { if (!guard()) return; const p = find(a.dataset.id); if (p && !V.busy.has(p.id)) approveWith(p, null); };
  ACT.stIdea = (a) => { const p = find(a.dataset.id); if (p) ideaPop(a, p); };
  /* ---------- Draft it / Draft all approved (the drafting itself is Content's: STV.draft) ---------- */
  ACT.stDraft = async (a) => {
    if (!guard() || !STV.draft || draftBusy()) return;
    const id = a.dataset.cid; V.dr.add(id); paint();
    const r = await STV.draft(id); V.dr.delete(id); paint();
    toast(r.ok ? 'Drafted. Check it and make it yours.' : r.error);
  };
  /** One after another; progress shows in the Draft all button; failures are collected and Retry runs only those */
  async function draftRun(bid, ids) {
    const { done, failed } = await runDraftBatch(ids, {
      draft: STV.draft, isDraftable: (id) => draftables().some((x) => x.c.id === id), stillActive: () => brand().id === bid, // content saves go to the active brand
      onProgress: (i, n) => { V.batch = { i, n }; paint(); },
    });
    V.batch = null; paint();
    const msg = `${done.length} drafted${failed.length ? `, ${failed.length} failed` : ''}`;
    if (failed.length && STV.undoToast) STV.undoToast(msg, () => { if (!draftBusy() && brand().id === bid) draftRun(bid, failed); }, 'Retry');
    else toast(msg);
  }
  ACT.stDraftAll = () => {
    if (!guard() || !STV.draft || draftBusy()) return;
    const ids = draftables().map((x) => x.c.id); if (!ids.length) return;
    return draftRun(brand().id, ids);
  };
  async function rejectOne(p, reason) {
    closePop(false);
    const bid = brand().id;
    setBusy([p.id], true);
    try {
      replace(bid, await api(`${base(bid)}/proposals/${encodeURIComponent(p.id)}/reject`, { method: 'POST', body: reason ? { reason } : {} }));
      V.busy.delete(p.id);
      STV.undoToast(`“${p.title}” rejected`, async () => {
        try { await reopenOne(bid, p.id); toast('Back in Ideas'); } catch (err) { toast((err && err.status === 409 && 'Couldn’t undo: the idea has expired') || 'Couldn’t undo the rejection'); }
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
    if (!guard() || V.busy.has(p.id)) return;
    if (pop && pop.from === a && !pop.idea) return closePop(true);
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

  /* ---------- planning and trends ---------- */
  ACT.stPlan = async (a) => {
    document.querySelectorAll('.ddm').forEach((m) => { m.hidden = true; });
    if (!guard()) return;
    if (!isSetUp(strategy())) return toast('Set up the strategy first: 3 pillars and a posting rhythm');
    if (V.planning) return;
    const range = a.dataset.range, w = planRange(range, todayKey()), label = (RANGES.find(([k]) => k === range) || [])[1]; if (!w || !label) return;
    const bid = brand().id;
    V.planning = { bid, range }; paint();
    try {
      const r = await api(`${base(bid)}/plan`, { method: 'POST', body: { ...w, tz: tz() } });
      if (r && r.alreadyRan) toast('This week’s plan is already running. Try again in a minute.');
      else {
        const list = (r && Array.isArray(r.proposals)) ? r.proposals : [];
        list.forEach((p) => replace(bid, p));
        const skipped = (r && r.run && r.run.skipped) || [];
        toast(list.length ? `${list.length} idea${list.length === 1 ? '' : 's'} proposed for ${label.toLowerCase()}` : skipped.includes('no open slots') ? `${label} is already planned: no open days left` : (r && r.run && r.run.error) || 'No ideas this time. Try again.');
        if (list.length && STV.showIdeas) STV.showIdeas();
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
      replace(bid, p);
      toast(`Planned for ${dayLabel(date, true)}: “${(p && p.title) || t.topic}”`);
    } catch (err) { toast(aiError(err)); }
    V.trendBusy = null; paint(); afterAction(bid);
  };
  ACT.stRefreshTrends = () => { if (!guard()) return; loadTrends(brand().id, true); };
  ACT.stReload = () => loadProposals(brand().id);
  ACT.stSettings = () => { document.querySelectorAll('.ddm').forEach((m) => { m.hidden = true; }); openSettings(); };
}
