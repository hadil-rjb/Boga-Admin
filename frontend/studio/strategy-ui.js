/* ============================================================
   Studio Strategy UI: the Strategy tab of the Brand kit (brand.strategy): content pillars (name, one line, target share,
   drag or arrow keys to reorder), posting rhythm, economic-calendar markets and the weekly-run switch. installStrategy(ctx)
   registers BKP.strategy and the ACT.sg* actions. Everything saved goes through normalizeStrategy() (shares add up to 100).
   ✦ Suggest pillars shows cards from POST /ai/social-content; nothing is written until the person adds them.
   Viewers (and read-only workspaces) only look; only Owners (admin) change the weekly switch.
   ============================================================ */
import { PILLAR_COLORS, COUNTRY_CODES, MAX_PILLARS, normalizeStrategy, cleanPillarSuggestions, addPillars } from './strategy-model.js';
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
