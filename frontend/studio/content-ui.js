/* ============================================================
   Studio Content UI: the Content calendar (#/content), the content page (#/content/:id), its AI (Generate / Regenerate, Fix) and Send to Studio.
   installContent(ctx) registers PAGES.content and the ACT.ct* actions. The calendar looks and works like the Planner
   (Month / Week / List, search, status filter, a side panel with Unplanned | Ideas); dragging a card only changes its
   planned date. The Content section is calendar only: post ideas live on it (dashed tiles, ✦ Plan ▾ in the toolbar,
   the Ideas tab), drawn and run by strategy-ui.js through ctx.STV (this file adds undoToast, changed, draft and
   showIdeas to it). The events radar (radar-ui.js, STV.radar) adds event chips, day dots, a heat tint, List rows, the
   Events filter group and Radar ▾; STV.openContent opens the post it makes. The old #/content/strategy lands on the calendar.
   ============================================================ */
import { AI_FIELDS, AI_FIELD_LABEL, cleanSuggestions, aiError, draftRequest, applyDraft, agentDesignPrompt, questionsRequest, Q_FIELDS, fixRequest, copyEmpty, applyGenerated, copySnapshot, restoreCopy, autoFormula, applyFix, nextFix, formulaToast } from './content-ai.js';
import { checkContent, scoreLevel, failCount } from './formula-check.js';
import { contentLang, otherOf, langMode, setLangMode, LANG_SHORT, LANG_NAME, mainLang, bothByDefault, hasLang, langStale, langFilled, applyTranslation, langView, fromView, markCurrent } from './content-lang.js';
import { translateRequest, pickDirection } from './content-ai.js';
import { layerRole, textLayers, fillDesign, overflows, pageTemplates } from './content-fill.js';
import { OCCASION_GROUPS, occasionsIn, brandGroups, suggestGroups, isFintech, hasOccasion, seasonalContent } from './occasions.js';
import { PILLAR_COLORS, normalizeStrategy, isSetUp, calendarSlots, weekProgress, pillarDeficits } from './strategy-model.js';
import { reconcile, pillarIndex, withPillarIds } from './strategy-view.js';
import { visualHTML, visualTopic, shapeFor, placeElements } from './content-visual.js';
import { modelsFor, brandLook, brandColors } from './ai-image.js';
import { STATUSES, SLIDE_TYPES, OBJECTIVES, canMove, newContent, designGone, readyToSend, carouselSlides, newSlide, starterSlides, editSlides, moveSlide, captionRoom, slideHint, slideWords, SLIDE_LABELS, migrateSlides, CONTENT_TYPES, FORMATS, formatOf, formatLabel, verticalFormat, formulaPlan, applyPlan, sourceOk, Q_TYPES, coverRotation, captionWithQ, statusMoves, withBrandDefaults, CONTENT_COLORS, onDay, unplanned, inMonth, matches, planDate, validDate } from './content-model.js';

export function installContent(ctx) {
  const { getDesign, agentDesign, makeLangVersion, S, ACT, PAGES, ic, esc, toast, modal, user, brand, saveContent: saveRaw, save: saveAll, persist, PLATFORMS, api, createDesign, TPL, RATIOS, thumb, brandTplMap, saveTplRoles, designPages, STV = {}, aiImage = () => null, Im, brandBgs = { list: () => [], lay: () => null } } = ctx;
  // the tracked page globals (runtime.js): destroy() removes these listeners and timers when the studio unmounts
  const { document, addEventListener, setTimeout, clearTimeout } = ctx.scope;
  /** Saves one content; with the content modal open, the calendar behind it shows the change too */
  const saveContent = (c) => { const r = saveRaw(real(c)); if (M.id) calSync(); return r; };
  const approveOn = () => !!(brand() || {}).approveContent;
  const role = () => (persist.readOnly ? 'viewer' : user.role);
  const list = () => S.contents || [];
  const findReal = (id) => list().find((c) => c.id === id);
  /**
   * The modal's language: null = the main copy; else the open content (L.cid) is edited in that language through a view
   * (content-lang.js): find() gives the view, so every field, check and AI action works on that language, and
   * saveContent writes the view back into the real content (real()).
   */
  const L = { lang: null, cid: null };
  const find = (id) => { const c = findReal(id); return c && L.lang && id === L.cid && hasLang(c, L.lang) ? langView(c, L.lang) : c; };
  const real = (c) => (c && c.__lang ? fromView(c, findReal(c.id) || {}) : c);
  /** The content's main language and the one it can add (per content: English, Arabic or both) */
  const mainOf = (c) => contentLang(findReal(c.id) || real(c), brand());
  const otherOfC = (c) => otherOf(mainOf(c));
  const initials = (n) => { const w = String(n || '').trim().split(/\s+/).filter(Boolean); return w.length ? (w[0][0] + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase() : '?'; };
  const netIc = (k) => PLATFORMS[k] ? `<span class="pf" title="${esc(PLATFORMS[k].n)}" style="background:${PLATFORMS[k].c}">${ic('net_' + k, 12)}</span>` : '';
  /** Content only opens as a modal over the calendar */
  const goto = (id) => { location.hash = '#/content?content=' + encodeURIComponent(id); };
  /** Fills an empty brief audience and CTA from the brand (never overwrites); true when something changed */
  const fillDefaults = (c) => {
    const n = withBrandDefaults(c, brand()), changed = n.brief.audience !== (c.brief || {}).audience || n.copy.cta !== (c.copy || {}).cta;
    if (changed) { c.brief = n.brief; c.copy = n.copy; }
    return changed;
  };
  const rerender = () => { const h = location.hash.split('?')[0].split('/'); if (h[1] === 'content' && !h[2] && ctx.route) ctx.route(); };

  /* ============================================================
     The Content calendar (#/content), in the Planner's look (its classes: .ptool, .pviews, .psearch, .pfilter, .cal,
     .cal-bar, .mcal, .mc-grid, .mcd, .cal-post, .week/.day, .l7, .pside, .tray, .dcard). Month (default), Week (day
     columns, no hours: content has no time; one day and a day strip on phones) and List (by date, undated last).
     The side panel lists unplanned content, or the post ideas (its Ideas tab). Dragging a card only changes its planned date (onto a day, or back onto
     the panel to clear it); status never changes here, that stays on the content page. Viewers only look.
     ============================================================ */
  const { window: win } = ctx.scope;
  const C = { view: 'month', mo: new Date(), ws: null, focus: null, q: '', st: null, pl: null, ghosts: true, suggesting: null, side: true, openDd: null }; // st / pl: statuses / pillar ids shown (a Set), null = all
  const pad2 = (n) => String(n).padStart(2, '0');
  const iso = (d) => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  const dparse = (k) => new Date(k + 'T00:00');
  const addD = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const monday = (d) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
  const fmt = (d, o) => d.toLocaleDateString('en', o);
  const dlabel = (k) => fmt(dparse(k), { weekday: 'short', day: 'numeric', month: 'short' });
  const narrow = () => win.innerWidth <= 760;
  const canPlan = () => role() !== 'viewer';
  const stColor = (s) => CONTENT_COLORS[s] || '#94a3b8';
  const vis = (c) => matches(c, { q: C.q, statuses: C.st, pillars: plSet() });
  const shown = () => list().filter(vis);
  const fmtOf = (c) => { const b = c.brief || {}, n = (c.slides || []).length, f = formatOf(b); return f === 'carousel' ? 'Carousel' + (n ? ' · ' + n : '') : f === 'single' ? '' : formatLabel(f); }; // a single post says nothing: it is the default
  const nets = (c) => ((c.brief || {}).pf || []).filter((k) => PLATFORMS[k]);
  const badges = (c) => (c.status === 'Writing' && c.review && c.review.note ? '<span class="ct-badge warn">Changes requested</span>' : '') + (designGone(c, S.designs) ? '<span class="ct-badge off">Design deleted</span>' : '');
  const drag = (c) => (canPlan() ? `draggable="true" data-ctdrag="${esc(c.id)}"` : '');
  /** The ⋯ button on a card (shown on hover and focus): the same menu as a right-click */
  const moreBtn = (c) => (canPlan() ? `<button type="button" class="ct-more" data-act="ctMenu" data-cid="${esc(c.id)}" aria-haspopup="menu" aria-label="More actions for ${esc(c.title || 'Untitled content')}" tabindex="-1">${ic('more', 16)}</button>` : '');
  /** Formula checks failing on planned content (not an Idea): a small red dot with "Fails N checks" */
  const fails = (c) => failCount(c, { brand: brand() });
  const failDot = (n) => (n ? `<i class="ct-fdot" title="Fails ${n} check${n > 1 ? 's' : ''}" aria-hidden="true"></i>` : '');
  const failLab = (n) => (n ? `, fails ${n} check${n > 1 ? 's' : ''}` : '');
  /** A content card on the month grid or in a week day: format icon, title, format and networks, tinted by status */
  const tile = (c, nf = fails(c)) => `<div class="cal-post ct-cp${plColor(c.pillar) ? ' ct-pl' : ''}" role="button" tabindex="0" ${drag(c)} data-act="ctOpen" data-cid="${esc(c.id)}" style="--sc:${stColor(c.status)}${plColor(c.pillar) ? ';--pc:' + plColor(c.pillar) : ''}" aria-label="${esc(c.title || 'Untitled content')}, ${esc(label(c.status))}${c.occasion ? ', seasonal' : ''}${failLab(nf)}">
    <span class="cp-th">${ic((c.brief || {}).format === 'carousel' ? 'layers' : 'doc', 16)}</span><span class="cp-b"><span class="cp-t">${failDot(nf)}${c.occasion ? `<span><i class="ct-star" aria-hidden="true">${ic('star', 11)}</i>${esc(c.title || 'Untitled content')}</span>` : esc(c.title || 'Untitled content')}</span>${fmtOf(c) ? `<b>${esc(fmtOf(c))}</b>` : ''}${badges(c)}</span><span class="cp-f">${nets(c).map((k) => `<span title="${esc(PLATFORMS[k].n)}">${ic('net_' + k, 15)}</span>`).join('')}</span>${moreBtn(c)}</div>`;
  /** a day before today: content can't be planned there (no +, no click to add, no drop) */
  const past = (k) => !!k && k < iso(new Date());
  const pastMsg = 'That day has passed. Plan it for today or later.';
  const addBtn = (k) => (canPlan() && !past(k) ? `<button class="add7" data-act="ctNew" data-date="${k}" title="New content on ${dlabel(k)}" aria-label="New content on ${dlabel(k)}">${ic('plus', 14)}</button>` : '');
  /** Occasions on the visible days (the brand's groups), by date */
  const occMap = (from, to) => { const m = {}; occasionsIn(from, to, brandGroups(brand()), { fintech: isFintech(brand()) }).forEach((o) => { (m[o.date] = m[o.date] || []).push(o); }); return m; };
  /** A day's occasion labels: on a day still to come, a click plans a seasonal post for it (once) */
  const occTags = (L, k) => (L || []).filter((o) => !list().some((c) => c.occasion === o.id && c.date === k)).map((o) => { // its post on that day says it already
    const done = hasOccasion(list(), o), tip = `${o.name}${o.lunar ? ' (the date may move by a day)' : ''}`;
    return canPlan() && !past(k) && !done
      ? `<button type="button" class="ct-occ" data-act="ctOcc" data-oid="${esc(o.id)}" title="${esc(tip)}: plan a seasonal post" aria-label="Plan a post for ${esc(o.name)}">${ic('star', 11)}<span>${esc(o.name)}</span></button>`
      : `<span class="ct-occ ${done ? 'done' : ''}" title="${esc(tip)}${done ? ': planned' : ''}">${ic(done ? 'check' : 'star', 11)}<span>${esc(o.name)}</span></span>`;
  }).join('');
  const nOf = (n) => `${n} piece${n === 1 ? '' : 's'}`;
  const calBar = (title, n, unit, rh = '') => `<div class="cal-bar"><div class="cal-gut"><button data-act="ctNav" data-n="-1" title="Previous ${unit}" aria-label="Previous ${unit}">${ic('chevL', 16)}</button><button data-act="ctNav" data-n="1" title="Next ${unit}" aria-label="Next ${unit}">${ic('chevR', 16)}</button></div><b aria-live="polite">${title}</b>${rh ? `<span class="ct-meta" title="${nOf(n)} shown">${rh}</span>` : `<span>${nOf(n)}</span>`}</div>`; // with a rhythm, the progress takes the place of "N pieces"

  /* ============================================================
     Rhythm on the calendar (the brand's strategy, once it has 3+ pillars): pending proposals as dashed ghost tiles
     (a click or Enter opens the idea popover: Approve, Edit, Reject), "+ Open slot" chips on the days that still need a post (Pick a pending
     proposal, Suggest for this day, New content), "a/b planned" and the pillar most behind its target in the bar,
     and a pillar stripe on content. Ghosts and slots only on today and later. Proposals come from strategy-ui's
     cache when it is loaded, or are fetched for the visible days (pending only) and kept per range.
     ============================================================ */
  let RS = normalizeStrategy(undefined); // the brand's strategy, read once per calendar render
  const rhythmOn = () => isSetUp(RS);
  const plColor = (v) => { const i = pillarIndex(RS, v); return i >= 0 ? PILLAR_COLORS[i % PILLAR_COLORS.length] : ''; };
  /** The pillar filter as ids plus names (older content may carry the name), or null for all */
  const plSet = () => { if (!C.pl) return null; const s = new Set(); RS.pillars.forEach((p) => { if (C.pl.has(p.id)) { s.add(p.id); if (p.name) s.add(p.name); } }); return s.size ? s : null; };
  const PR = new Map(); // brand id → Map('from|to' → { list, at, loading })
  async function fetchRange(bid, from, to) {
    const m = PR.get(bid) || new Map(); PR.set(bid, m);
    const k = from + '|' + to, e = m.get(k) || { list: null, at: 0, loading: false }; m.set(k, e);
    if (e.loading) return; e.loading = true;
    try {
      const r = await api(`/social/strategy/${encodeURIComponent(bid)}/proposals?from=${from}&to=${to}&status=pending`);
      e.list = Array.isArray(r) ? r : [];
    } catch (err) { if (!e.list) e.list = []; } // no ghosts rather than an error on the calendar
    e.at = Date.now(); e.loading = false;
    if ((brand() || {}).id === bid) calSync();
  }
  /** Pending proposals dated from max(from, today) to `to`, or null while they load */
  function proposalsIn(from, to) {
    const b = brand() || {}, today = iso(new Date()), lo = from < today ? today : from;
    if (!rhythmOn() || !b.id || lo > to) return [];
    const sc = STV.cachedProposals && STV.cachedProposals(b.id);
    let L;
    if (sc && sc.from <= lo) L = sc.list;
    else {
      const m = PR.get(b.id) || new Map(), e = m.get(lo + '|' + to);
      const wider = [...m].find(([k, x]) => { const [f, t] = k.split('|'); return x.list && f <= lo && t >= to && Date.now() - x.at <= 60000; }); // e.g. a week inside the month just loaded
      if (wider) L = wider[1].list;
      else {
        if (!e || (!e.loading && Date.now() - e.at > 60000)) fetchRange(b.id, lo, to); // again after a minute, on the next paint
        if (!e || !e.list) return null;
        L = e.list;
      }
    }
    return reconcile(L, list()).filter((p) => p && (p.status || 'pending') === 'pending' && validDate(p.date) && p.date >= lo && p.date <= to);
  }
  /** The ghosts to draw: the proposals, unless hidden, through the pillar filter and the search */
  function ghostsIn(props) {
    if (!props || !C.ghosts) return [];
    const q = C.q.trim().toLowerCase();
    return props.filter((p) => (!C.pl || C.pl.has((RS.pillars[pillarIndex(RS, p.pillar)] || {}).id)) && (!q || String(p.title || '').toLowerCase().includes(q)))
      .sort((a, b) => a.date.localeCompare(b.date) || String(a.title || '').localeCompare(String(b.title || '')));
  }
  /** Open-slot days as a Set (only once the proposals are in, so a slot never shows on a day an idea holds) */
  const slotsIn = (from, to, props) => new Set(props && rhythmOn() ? calendarSlots({ from, to, today: iso(new Date()), strategy: RS, contents: list(), proposals: props }).map((x) => x.date) : []);
  /** The bar's "a/b planned" and the pillar most behind its target (all content: filters don't change the plan) */
  function rhythmBar(from, to, unit) {
    if (!rhythmOn()) return '';
    let { planned, target } = weekProgress({ from, to, strategy: RS, contents: list() });
    if (unit === 'month') target = Math.round((RS.rhythm.perWeek * (Number(to.slice(8)) - Number(from.slice(8)) + 1)) / 7);
    const d = pillarDeficits(RS, withPillarIds(list(), RS), iso(new Date()))[0];
    const behind = d && d.gap > 0 ? `<i class="ct-rsep" aria-hidden="true">·</i><span class="ct-rh ct-rhp st-pc" style="--pc:${plColor(d.id)}" title="${esc(d.name)} is furthest behind its target share: ${d.actual}% of posts, target ${d.target}% (last 60 days and ahead)"><i aria-hidden="true"></i><span class="ct-rhn">${esc(d.name)} ${d.actual}%/${d.target}%</span></span>` : '';
    return `<span class="ct-rh${planned >= target ? ' ok' : ''}" title="Planned this ${unit} against the posting rhythm"><b>${planned}/${target}</b> planned</span>${behind}`;
  }
  const ghostLabel = (p) => { const i = pillarIndex(RS, p.pillar); return [p.format === 'carousel' ? 'Carousel' : 'Single', i >= 0 ? RS.pillars[i].name : p.pillar].filter(Boolean).join(' · '); };
  const ghostBusy = (p) => !!(STV.isBusy && STV.isBusy(p.id));
  /** A pending proposal on a month or week day: dashed, in its pillar's colour; a click (or Enter) opens the idea popover */
  const ghost = (p) => `<div class="cal-post ct-cp st-ghost ${ghostBusy(p) ? 'busy' : ''}" role="button" tabindex="0" data-act="ctGhost" data-pid="${esc(p.id)}" style="--pc:${plColor(p.pillar) || 'var(--text-3)'}" aria-haspopup="dialog" aria-busy="${ghostBusy(p)}" aria-label="Proposed: ${esc(p.title || 'Untitled idea')}, ${esc(ghostLabel(p))}${canPlan() ? '. Approve, edit or reject' : ''}">
    <span class="cp-th">${ghostBusy(p) ? '<i class="spin" aria-hidden="true"></i>' : ic(p.format === 'carousel' ? 'layers' : 'doc', 16)}</span><span class="cp-b"><span class="cp-t">${esc(p.title || 'Untitled idea')}</span><b>Proposed · ${esc(ghostLabel(p))}</b></span></div>`;
  /** "+ Open slot" on a day the rhythm still needs a post (viewers see it without the menu) */
  const slotChip = (k) => C.suggesting === k
    ? `<span class="ct-slot busy" role="status"><i class="spin" aria-hidden="true"></i><span>Suggesting…</span></span>`
    : canPlan()
      ? `<button type="button" class="ct-slot" data-act="ctSlot" data-date="${k}" aria-haspopup="menu" title="Open slot · plan a post for ${dlabel(k)}" aria-label="Open slot · plan a post for ${dlabel(k)}">${ic('plus', 12)}<span>${C.view === 'week' ? 'Open slot' : 'Slot'}</span></button>`
      : `<span class="ct-slot ro" title="Open slot: the posting rhythm has room for a post on ${dlabel(k)}">${C.view === 'week' ? 'Open slot' : 'Slot'}</span>`;
  let GH = new Map(); // id → the pending proposals in view at the last render, filters aside (the ghost and slot menus read them)
  const keepProps = (L) => { (L || []).forEach((p) => GH.set(p.id, p)); return L; };

  function monthView() {
    const f = new Date(C.mo.getFullYear(), C.mo.getMonth(), 1), s = monday(f), today = iso(new Date()), all = shown();
    let cells = [...Array(42)].map((_, i) => addD(s, i)); if (cells[35].getMonth() !== f.getMonth()) cells = cells.slice(0, 35);
    const occ = occMap(iso(cells[0]), iso(cells[cells.length - 1]));
    const from = iso(cells[0]), to = iso(cells[cells.length - 1]), props = proposalsIn(from, to), gs = ghostsIn(keepProps(props)), slots = slotsIn(from, to, props);
    const ml = iso(new Date(f.getFullYear(), f.getMonth() + 1, 0)), R = STV.radar, EV = R ? R.eventsIn(from, to) : []; // the events radar (radar-ui.js)
    return `<div class="cal mcal">${calBar(fmt(f, { month: 'long', year: 'numeric' }), inMonth(all, iso(f).slice(0, 7)).length, 'month', rhythmBar(iso(f), ml, 'month'))}<div class="mc-head">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((x) => `<span>${x}</span>`).join('')}</div><div class="mc-grid" style="--rows:${cells.length / 7}">${cells.map((d) => {
      const k = iso(d), cs = onDay(all, k), empty = !cs.length && canPlan() && !past(k);
      const items = [...cs.map((c) => tile(c)), ...gs.filter((p) => p.date === k).map(ghost)], n = items.length; // ghosts after the day's content
      return `<div class="day mcd ${d.getMonth() !== f.getMonth() ? 'other' : ''} ${k === today ? 'today' : ''} ${k < today ? 'past' : ''}${R ? R.heatCls(EV, k) : ''}" data-ctday="${k}"${empty ? ` data-act="ctNew" data-date="${k}" role="button" tabindex="0" aria-label="New content on ${dlabel(k)}"` : ''}><div class="mcd-h"><b>${d.getDate()}</b>${R ? R.dayDot(EV, k) : ''}${n > 3 ? `<small>${n}</small>` : ''}${addBtn(k)}</div>${occTags(occ[k], k)}${R ? R.dayChips(EV, k, from, { collapse: true, max: 1 }) : ''}${items.slice(0, n > 3 ? 2 : 3).join('')}${n > 3 ? `<button class="more7" data-act="ctDay" data-date="${k}">+${n - 2} more</button>` : ''}${slots.has(k) ? slotChip(k) : ''}</div>`;
    }).join('')}</div></div>`;
  }
  function weekView() {
    if (!C.ws) C.ws = monday(new Date());
    const all = [...Array(7)].map((_, i) => addD(C.ws, i)), today = iso(new Date()), cs = shown();
    if (!C.focus || !all.some((d) => iso(d) === C.focus)) C.focus = all.some((d) => iso(d) === today) ? today : iso(all[0]);
    const days = narrow() ? all.filter((d) => iso(d) === C.focus) : all, occ = occMap(iso(all[0]), iso(all[6]));
    const props = proposalsIn(iso(all[0]), iso(all[6])), gs = ghostsIn(keepProps(props)), slots = slotsIn(iso(all[0]), iso(all[6]), props);
    const R = STV.radar, first = iso(days[0]), EV = R ? R.eventsIn(iso(all[0]), iso(all[6])) : [];
    const col = (d) => {
      const k = iso(d), L = onDay(cs, k);
      return `<div class="day ${k === today ? 'today' : ''} ${k < today ? 'past' : ''}${R ? R.heatCls(EV, k) : ''}" data-ctday="${k}">
        <div class="dh"><b>${fmt(d, { weekday: 'short' })}</b><span>${d.getDate()}</span>${R ? R.dayDot(EV, k) : ''}${L.length ? `<em class="cn7">${L.length}</em>` : ''}${addBtn(k)}</div>
        ${occTags(occ[k], k)}${R ? R.dayChips(EV, k, first) : ''}${L.map((c) => tile(c)).join('')}${gs.filter((p) => p.date === k).map(ghost).join('')}${slots.has(k) ? slotChip(k) : canPlan() && !past(k) ? `<button class="slot" data-act="ctNew" data-date="${k}" aria-label="New content on ${dlabel(k)}">${ic('plus', 16)}</button>` : ''}</div>`;
    };
    const strip = narrow() ? `<div class="cal-strip" role="tablist">${all.map((d) => { const k = iso(d), n = onDay(cs, k).length; return `<button role="tab" aria-selected="${k === C.focus}" class="${k === C.focus ? 'on' : ''} ${k === today ? 'today' : ''}" data-act="ctFocus" data-date="${k}"><small>${fmt(d, { weekday: 'short' })}</small><b>${d.getDate()}</b>${n ? '<i></i>' : ''}</button>`; }).join('')}</div>` : '';
    const title = all[0].getMonth() === all[6].getMonth() ? fmt(all[0], { month: 'long', year: 'numeric' }) : `${fmt(all[0], { month: 'short' })} – ${fmt(all[6], { month: 'short', year: 'numeric' })}`;
    const n = cs.filter((c) => validDate(c.date) && c.date >= iso(all[0]) && c.date <= iso(all[6])).length;
    return `<div class="cal ${narrow() ? 'one' : ''}">${calBar(title, n, 'week', rhythmBar(iso(all[0]), iso(all[6]), 'week'))}${strip}<div class="week w7 ct-week" style="--days:${days.length}">${days.map(col).join('')}</div></div>`;
  }
  function listView() {
    const cs = shown(), today = iso(new Date()), tomorrow = iso(addD(new Date(), 1));
    const gs = ghostsIn(keepProps(proposalsIn(today, iso(addD(new Date(), 56))))); // the next 8 weeks of ideas, no open slots
    const R = STV.radar, q = C.q.trim().toLowerCase(), evs = R ? R.eventsIn(today, iso(addD(new Date(), 56))).filter((e) => R.big(e) && (!q || String(e.title).toLowerCase().includes(q))) : []; // and of big events (4–5)
    if (!cs.length && !gs.length && !evs.length) return `<div class="empty7">${ic('cal', 28)}<b>${list().length ? 'No content matches these filters' : 'No content yet'}</b><p class="sm-t">${list().length ? 'Clear a filter or plan something new.' : 'Plan a post: write it here, then send it to Studio.'}</p>${canPlan() ? `<button class="btn primary sm" data-act="ctNew">${ic('plus', 16)}New content</button>` : ''}</div>`;
    const dated = cs.filter((c) => validDate(c.date)).sort((a, b) => a.date.localeCompare(b.date) || STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status) || String(a.title || '').localeCompare(String(b.title || '')));
    const row = (c, nf = fails(c)) => `<div class="l7r ct-l7r" role="button" tabindex="0" ${drag(c)} data-act="ctOpen" data-cid="${esc(c.id)}"${nf ? ` aria-label="${esc(c.title || 'Untitled content')}${failLab(nf)}"` : ''}><span class="tt"><i class="pdot" style="--c:${stColor(c.status)}"></i></span><div class="thumbbox ct-ib">${ic((c.brief || {}).format === 'carousel' ? 'layers' : 'doc', 18)}</div><div style="min-width:0"><p>${failDot(nf)}${esc(c.title || 'Untitled content')}</p>${fmtOf(c) || badges(c) ? `<small>${esc(fmtOf(c))}${badges(c) ? ' ' + badges(c) : ''}</small>` : ''}</div><span class="pfs">${nets(c).map(netIc).join('')}</span><span class="chip ct-stat"><span class="ct-dot" style="background:${stColor(c.status)}"></span>${esc(label(c.status))}</span>${moreBtn(c)}</div>`;
    const grow = (p) => `<div class="l7r ct-l7r st-ghost ${ghostBusy(p) ? 'busy' : ''}" role="button" tabindex="0" data-act="ctGhost" data-pid="${esc(p.id)}" style="--pc:${plColor(p.pillar) || 'var(--text-3)'}" aria-haspopup="dialog" aria-label="Proposed: ${esc(p.title || 'Untitled idea')}, ${esc(ghostLabel(p))}"><span class="tt"><i class="pdot" style="--c:var(--pc)"></i></span><div class="thumbbox ct-ib">${ghostBusy(p) ? '<i class="spin" aria-hidden="true"></i>' : ic(p.format === 'carousel' ? 'layers' : 'doc', 18)}</div><div style="min-width:0"><p>${esc(p.title || 'Untitled idea')}</p><small>${esc(ghostLabel(p))}</small></div><span class="pfs"></span><span class="chip ct-stat st-gchip">Proposed</span></div>`;
    const rows = [...evs.map((e) => ({ date: e.date < today ? today : e.date, html: R.listRow(e), g: -1 })), ...dated.map((c) => ({ date: c.date, html: row(c) })), ...gs.map((p) => ({ date: p.date, html: grow(p), g: 1 }))].sort((a, b) => a.date.localeCompare(b.date) || (a.g || 0) - (b.g || 0)); // stable: events first in their day, content keeps its order, ghosts after it
    let last = '', out = '';
    rows.forEach((c) => {
      if (c.date !== last) { last = c.date; out += `<div class="l7d">${fmt(dparse(c.date), { weekday: 'long', day: 'numeric', month: 'long', year: c.date.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric' })}${c.date === today ? '<small>Today</small>' : c.date === tomorrow ? '<small>Tomorrow</small>' : ''}</div>`; }
      out += c.html;
    });
    const un = unplanned(cs).sort((a, b) => STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status) || String(a.title || '').localeCompare(String(b.title || '')));
    if (un.length) out += `<div class="l7d">Not planned yet</div>${un.map((c) => row(c)).join('')}`;
    return `<div class="l7">${out}</div>`;
  }
  /* The side panel's tab (Unplanned | Ideas), remembered per viewer */
  const TAB_KEY = 'uxb.ctSide.' + String(user._id || user.id || user.email || 'me');
  C.tab = (() => { try { return localStorage.getItem(TAB_KEY) === 'ideas' ? 'ideas' : 'unplanned'; } catch (e) { return 'unplanned'; } })();
  const setTab = (t) => { C.tab = t === 'ideas' ? 'ideas' : 'unplanned'; try { localStorage.setItem(TAB_KEY, C.tab); } catch (e) { /* private mode */ } };
  ACT.ctTab = (a) => { if (C.tab === a.dataset.v) return; setTab(a.dataset.v); rerender(); };
  /** strategy-ui planned new ideas: show them in the Ideas tab */
  STV.showIdeas = () => { if (C.tab === 'ideas' && C.side) return; setTab('ideas'); C.side = true; calSync(); };
  function side() {
    const L = unplanned(shown()), ideas = C.tab === 'ideas' && !!STV.ideasPanel, n = STV.ideaCount ? STV.ideaCount() : 0;
    const tabs = `<div class="pviews ct-stabs" role="tablist" aria-label="Side panel">${[['unplanned', 'Unplanned', L.length], ['ideas', 'Ideas', n]].map(([k, l, c]) => { const on = (k === 'ideas') === ideas;
      return `<button type="button" role="tab" aria-selected="${on}" class="${on ? 'on' : ''}" data-act="ctTab" data-v="${k}">${l}${c ? `<em>${c > 99 ? '99+' : c}</em>` : ''}</button>`; }).join('')}</div>`;
    const card = (c) => `<div class="dcard ct-dcard" role="button" tabindex="0" ${drag(c)} data-act="ctOpen" data-cid="${esc(c.id)}" style="--sc:${stColor(c.status)}"><div class="thumbbox ct-ib">${ic((c.brief || {}).format === 'carousel' ? 'layers' : 'doc', 18)}</div><div class="grow"><p class="sm-t">${esc(c.title || 'Untitled content')}</p><small class="xs-t muted"><i class="pdot" style="--c:${stColor(c.status)}"></i>${esc([label(c.status), fmtOf(c)].filter(Boolean).join(' · '))}</small></div>${moreBtn(c)}</div>`;
    if (ideas) return `<div class="widget pside ct-side" data-ctside="ideas">${tabs}<div class="pside-list">${STV.ideasPanel()}</div></div>`;
    return `<div class="widget pside ct-side" data-ctside="unplanned">${tabs}<p class="xs-t muted">${canPlan() ? 'Drag onto a day to plan it.' : 'Content with no planned date.'}</p>
      <div class="pside-list">${L.length ? `<div class="tray">${L.map(card).join('')}</div>` : '<p class="xs-t muted">Everything has a date.</p>'}</div></div>`;
  }
  function calendar() {
    const openK = C.openDd; C.openDd = null; GH = new Map();
    RS = normalizeStrategy((brand() || {}).strategy, brand());
    if (C.pl && !RS.pillars.some((p) => C.pl.has(p.id))) C.pl = null; // the brand changed, or its pillars did
    const R = STV.radar, evMode = R ? R.mode() : 'all';
    const active = (C.st ? C.st.size : 0) + (C.pl ? C.pl.size : 0) + (rhythmOn() && !C.ghosts ? 1 : 0) + (evMode !== 'all' ? 1 : 0), ap = approveOn();
    const fRow = (v, on, dot, l, act = 'ctfSt') => `<button type="button" role="menuitemcheckbox" aria-checked="${on}" data-act="${act}" data-v="${esc(v)}" class="pf-row ${on ? 'on' : ''}" style="--c:${dot || 'var(--accent)'}"><span class="pf-check ${on ? 'on' : ''}" aria-hidden="true"><svg viewBox="0 0 16 16" width="12" height="12"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>${dot ? '<i class="pdot"></i>' : ''}<span class="grow">${esc(l)}</span></button>`;
    // In review is offered with approval on, or when some content still sits there
    const sts = STATUSES.filter((s) => s !== 'In review' || ap || list().some((c) => c.status === s) || (C.st && C.st.has(s)));
    const filter = `<div class="dd pdd pfilter ${active ? 'pdd-on' : ''}" data-k="ctflt"><button type="button" class="ddb" data-act="ddt" aria-haspopup="menu" aria-label="Filter content${active ? `, ${active} active` : ''}">${ic('filter', 15)}<span>Filter</span>${active ? `<em class="pf-n">${active}</em>` : ''}</button>
      <div class="ddm ${openK === 'flt' ? 'noanim' : ''}" role="menu" ${openK === 'flt' ? '' : 'hidden'}><div class="pdd-h">Status</div>${fRow('All', !C.st, '', 'All statuses')}<div class="pdd-sep"></div>${sts.map((s) => fRow(s, !!C.st && C.st.has(s), stColor(s), label(s))).join('')}
        ${RS.pillars.length ? `<div class="pdd-sep"></div><div class="pdd-h">Pillar</div>${fRow('All', !C.pl, '', 'All pillars', 'ctfPl')}${RS.pillars.map((p, i) => fRow(p.id, !!C.pl && C.pl.has(p.id), PILLAR_COLORS[i % PILLAR_COLORS.length], p.name || 'Untitled pillar', 'ctfPl')).join('')}` : ''}
        ${rhythmOn() ? `<div class="pdd-sep"></div>${fRow('ghosts', C.ghosts, '', 'Show proposals', 'ctfGh')}` : ''}
        ${R ? `<div class="pdd-sep"></div><div class="pdd-h">Events</div>${R.modes.map(([k, l]) => fRow(k, evMode === k, '', l, 'ctfEv')).join('')}` : ''}
        ${active ? `<div class="pdd-sep"></div><button type="button" class="pf-reset" data-act="ctfReset">Clear filters</button>` : ''}</div></div>`;
    const views = [['month', 'Month'], ['week', 'Week'], ['list', 'List']];
    return `<div class="ptool ct-tool">
      <div class="ptool-l"><button class="btn secondary ptoday" data-act="ctNav" data-n="0">Today</button><div class="pviews" role="tablist">${views.map(([k, l]) => `<button role="tab" aria-selected="${C.view === k}" class="${C.view === k ? 'on' : ''}" data-act="ctView" data-v="${k}">${l}</button>`).join('')}</div></div>
      <div class="ptool-r"><label class="psearch">${ic('search', 18)}<input id="ctQ" type="search" placeholder="Search..." value="${esc(C.q)}" aria-label="Search content" autocomplete="off"></label>
        ${canPlan() ? `<button class="btn secondary ct-seas" data-act="ctSeasons" title="Plan greetings and seasonal posts">${ic('star', 16)}<span>Seasonal</span></button>` : ''}${canPlan() && STV.radar ? STV.radar.toolbar() : ''}${canPlan() && STV.planMenu ? STV.planMenu() : ''}${filter}<button class="picon ${C.side ? 'on' : ''}" data-act="ctSide" aria-pressed="${C.side}" title="${C.side ? 'Hide' : 'Show'} the side panel" aria-label="Side panel: unplanned content and ideas">${ic('panelR', 18)}</button></div></div>
      <div class="pl7 ct-pl7 ${C.side ? '' : 'noside'}"><div class="widget pcal ct-cal ${C.view === 'week' ? 'ctweek' : C.view}" style="padding:${C.view === 'list' ? 10 : 0}px">${C.view === 'month' ? monthView() : C.view === 'list' ? listView() : weekView()}</div>${C.side ? side() : ''}</div>${(setTimeout(fitCal, 0), '')}`;
  }
  /** The calendar and the side panel run down to the bottom of the window (like the Planner) */
  function fitCal() {
    const g = document.querySelector('.ct-pl7'); if (!g) return;
    const top = g.getBoundingClientRect().top + win.scrollY;
    let h = Math.max(420, Math.round(win.innerHeight - top - 16)); g.style.setProperty('--plh', h + 'px');
    const over = document.documentElement.scrollHeight - win.innerHeight; if (over > 0 && h - over >= 420) g.style.setProperty('--plh', h - over + 'px');
  }
  let calWide = !narrow();
  addEventListener('resize', () => {
    if (!onCal()) return;
    if (calWide !== !narrow() && C.view === 'week') { calWide = !narrow(); return rerender(); }
    fitCal();
  });

  /* ============================================================
     The content page (#/content/:id): header (title, status, Saved, Send to Studio), the Brief card (key message and a
     meta line; Edit brief opens the fields), Copy (hook, body, CTA, caption; the cover / closing questions behind + Add; ✦ Generate / ↻ Regenerate in its header),
     Slides (carousel) and a bottom row that opens Sources and Comments: one centered column, with the Checks panel
     (data-ct-rail) beside it while open. Typing changes the content at once and saves
     600 ms after the last keystroke, without re-rendering (focus and caret stay); only the dependent bits update.
     Clicks (chips, format, slides, status) save at once and repaint the page in place (the Checks node is kept).
     ============================================================ */
  const P = { id: null, t: 0, dirty: null, open: {}, mounted: [] };
  const LIMITS = ctx.CAPTION_LIMITS || {};
  const FIELDS = new Set(['title', 'brief.idea', 'brief.audience', 'brief.message', 'brief.inspo', 'brief.risk', 'copy.hook', 'copy.body', 'copy.cta', 'copy.caption', 'formula.coverQ', 'formula.closeQ']);
  const label = (s) => (!approveOn() && s === 'Approved' ? 'Ready' : s);
  const getP = (o, path) => path.split('.').reduce((x, k) => (x == null ? x : x[k]), o);
  const setP = (o, path, v) => { const ks = path.split('.'), last = ks.pop(); ks.reduce((x, k) => (x[k] = x[k] && typeof x[k] === 'object' ? x[k] : {}), o)[last] = v; };
  const when = (t) => (t ? new Date(t).toLocaleString('en', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
  const pageEl = () => document.querySelector('.ct-page[data-cid]');
  const cur = (a) => { const el = a && a.closest && a.closest('.ct-page[data-cid]'); return el ? find(el.dataset.cid) : null; };
  const opts = () => ({ role: role(), approveRequired: approveOn() });
  /** may the current user change this content? (viewers never; while In review, only Owners) */
  const canEdit = (c) => !!c && role() !== 'viewer' && !(approveOn() && c.status === 'In review' && role() !== 'admin');
  /** approved or in design with approval on: fields stay read-only until the user confirms it goes back to Writing */
  const locked = (c) => !!c && approveOn() && (c.status === 'Approved' || c.status === 'In design') && canEdit(c);
  const ro = (c) => (!canEdit(c) || locked(c) || genning(c) ? 'readonly' : '');
  const dis = (c) => (canEdit(c) ? '' : 'disabled');

  const D = new Set(); // ids being drafted (Draft it / Draft all from the calendar)
  const AIG = new Map(); // content id → what the AI is doing on it in the modal ('gen', 'chk' (Generate's fix pass), 'f:hook', 'q:cover', …)
  /** may the AI change this content? (whoever may edit it, never in a read-only workspace) */
  const aiOn = (c) => !!c && canEdit(c) && !persist.readOnly;
  const aiBusy = (c) => !!c && (AIG.has(c.id) || D.has(c.id));
  /** Generate (and its formula fix pass) / Draft running: the fields stay read-only until the answer is in */
  const genning = (c) => !!c && (AIG.get(c.id) === 'gen' || AIG.get(c.id) === 'chk' || D.has(c.id));

  /* ---------- saving ---------- */
  const setSaved = (t) => { const el = document.querySelector('[data-ct-saved]'); if (el) el.textContent = t; };
  function flush() {
    clearTimeout(P.t); P.t = 0; if (!P.dirty) return;
    const c = find(P.dirty); P.dirty = null; if (c) saveContent(c); setSaved('Saved');
  }
  /** A language view's typed change, into the real content in memory now (the save follows); fields like the title live on the view's own object */
  function keep(c) { const r0 = findReal(c.id), L0 = list(), i = L0.indexOf(r0); if (r0 && i >= 0) L0[i] = fromView(c, r0); }
  function queue(c) { if (c.__lang) keep(c); P.dirty = c.id; setSaved('Saving…'); clearTimeout(P.t); P.t = setTimeout(flush, 600); }
  function commit(c) { clearTimeout(P.t); P.t = 0; P.dirty = null; saveContent(c); setSaved('Saved'); }
  addEventListener('hashchange', flush); addEventListener('pagehide', flush);

  /* ---------- pieces ---------- */
  function statusMenu(c) {
    const moves = statusMoves(c, opts()), now = `<span class="ct-dot" data-s="${esc(c.status)}"></span>${esc(label(c.status))}`;
    // an Owner reviewing: Approve (a move) or Request changes (a note, then Writing), nothing that skips the note
    const reviewing = approveOn() && c.status === 'In review' && role() === 'admin';
    if (!moves.length && !reviewing) return `<span class="ct-pill">${now}</span>`;
    const shown = STATUSES.filter((s) => s !== 'In review' || approveOn());
    const item = (s) => { const on = s === c.status, ok = moves.includes(s), why = on || ok ? '' : (canMove(c, s, opts()).reason || '');
      return `<button type="button" ${ok ? `data-act="ctSetStatus" data-to="${esc(s)}"` : 'disabled'} class="ct-opt ${on ? 'on' : ''}" ${why ? `title="${esc(why)}"` : ''}><span class="ct-dot" data-s="${esc(s)}"></span><span class="grow">${esc(c.status === 'In review' && s === 'Approved' ? 'Approve' : label(s))}</span>${on ? ic('check', 14) : ''}</button>`; };
    return `<div class="dd ct-st"><button type="button" class="ddb ct-pill" data-act="ddt" aria-haspopup="true" aria-label="Status: ${esc(label(c.status))}. Change status">${now}</button>
      <div class="ddm ct-pmenu" hidden>${shown.map(item).join('')}${reviewing ? `<div class="ct-msep"></div><button type="button" class="ct-opt" data-act="ctReqChanges">${ic('pencil', 14)}<span class="grow">Request changes</span></button>` : ''}</div></div>`;
  }
  /** The planned date: planning metadata, so approved content keeps its approval (only viewers and In review lock it) */
  function dateField(c) {
    const d = canEdit(c) ? '' : 'disabled';
    return `<span class="ct-date"><input type="date" class="ct-ptx" id="ctDate" data-ct-date value="${validDate(c.date) ? esc(c.date) : ''}" aria-label="Planned date" ${d ? d : `min="${iso(new Date())}"`}>${validDate(c.date) && !d ? `<button type="button" class="btn ghost icon sm" data-act="ctDateClear" title="Clear the date" aria-label="Clear the planned date">${ic('x', 14)}</button>` : ''}</span>`;
  }
  function setDate(c, v) {
    if (!c || !canEdit(c)) { paint(); return toast(role() === 'viewer' ? 'View only' : 'In review: only an Owner can change it now'); }
    flush(); c = find(c.id); if (!c || (validDate(c.date) ? c.date : '') === (v || '')) return;
    if (past(v)) { paint(); return toast(pastMsg); }
    let n; try { n = planDate(c, v || null); } catch (err) { paint(); return toast('Pick a valid date'); }
    saveContent(n); setSaved('Saved'); paint();
  }
  /** Draft it (calendar card menu, Draft all in the Ideas panel): only on an Idea someone may edit, never in a read-only workspace */
  const canDraft = (c) => !!c && c.status === 'Idea' && canEdit(c) && canPlan() && !persist.readOnly;
  /**
   * The Copy header's one AI button: ✦ Generate while hook, body, CTA and caption are empty, else ↻ Regenerate.
   * Needs the key message (disabled with a tooltip without it); hidden for viewers. data-act sits on the wrapper so a
   * click on the disabled button still answers, and never folds the section.
   */
  function genBtn(c) {
    if (!aiOn(c)) return '';
    const on = genning(c), noMsg = !String((c.brief || {}).message || '').trim(), empty = copyEmpty(c, (brand() || {}).cta);
    const carousel = (c.brief || {}).format === 'carousel', what = `the hook, body, call to action and caption${carousel ? ' and the slides' : ''}`;
    const tip = on ? '' : noMsg ? 'Write the key message first' : empty ? `Write ${what} with AI` : `Write ${what} again with AI (you can undo it)`;
    const off = on || noMsg || aiBusy(c);
    return `<span class="ct-gen" data-act="ctGen" data-ct-gen title="${esc(tip)}"><button type="button" class="btn secondary sm" data-ct-key="gen" ${off ? 'disabled' : ''} ${on ? 'aria-busy="true"' : ''}>${on ? `<i class="spin" aria-hidden="true"></i>${AIG.get(c.id) === 'chk' ? 'Checking…' : 'Generating…'}` : empty ? `${ic('wand', 14)}Generate` : `${ic('refresh', 14)}Regenerate`}</button></span>`;
  }
  function sendBtn(c) {
    c = findReal(c.id) || real(c);
    const both = langFilled(c, otherOfC(c)), tag = both ? ` <small class="ct-sendl">${LANG_SHORT[mainOf(c)]} + ${LANG_SHORT[otherOfC(c)]}</small>` : '';
    const r = readyToSend(c, approveOn()), why = role() === 'viewer' ? 'View only' : r.ok ? '' : r.missing;
    return `<span class="ct-send" data-ct-send-wrap title="${esc(why)}"><button type="button" class="btn primary sm" data-act="ctSend" data-ct-send data-cid="${esc(c.id)}" ${why ? 'disabled aria-disabled="true"' : ''}>Send to Studio${tag}${ic('chevR', 16)}</button></span>`;
  }
  /** The Content Formula checks for this content (the brand's rules, its other contents for the hook rotation) */
  const checksOf = (c) => checkContent(c, { brand: brand(), others: list() });
  const K = { open: true, all: false }; // the Checks panel in the rail column (open by default), and whether n/a rows show
  /** The score ring in the header: passes out of the checks that apply; a click opens the Checks panel */
  function scoreBtn(c, r = checksOf(c)) {
    const lv = scoreLevel(r.score, r.total), p = r.total ? r.score / r.total : 1, C2 = 2 * Math.PI * 9;
    return `<button type="button" class="ct-score ${lv}" data-act="ctChecks" data-ct-score aria-expanded="${K.open}" title="Content Formula check" aria-label="Formula check: ${r.score} of ${r.total} pass. ${K.open ? 'Hide' : 'Show'} the checks"><svg viewBox="0 0 22 22" width="22" height="22" aria-hidden="true"><circle cx="11" cy="11" r="9" class="ct-scbg"/><circle cx="11" cy="11" r="9" class="ct-scfg" stroke-dasharray="${(C2 * p).toFixed(1)} ${C2.toFixed(1)}" transform="rotate(-90 11 11)"/></svg><b>${r.score}/${r.total}</b></button>`;
  }
  function capInfo(c) {
    const r = captionRoom((c.copy || {}).caption, (c.brief || {}).pf, LIMITS);
    if (!r) return { t: 'Pick networks in the brief to see the limit', cls: '' };
    const n = PLATFORMS[r.net] ? PLATFORMS[r.net].n : r.net;
    return r.left >= 0 ? { t: `${r.left.toLocaleString('en')} left (${n})`, cls: r.left < r.limit * 0.1 ? 'near' : '' } : { t: `${(-r.left).toLocaleString('en')} over (${n})`, cls: 'over' };
  }
  const copySum = (c) => String((c.copy || {}).hook || '').trim() || 'No hook yet';
  const netList = (pf) => { const L = Object.keys(PLATFORMS).filter((k) => (S.platforms || {})[k] || pf.includes(k)); return L.length ? L : Object.keys(PLATFORMS); };

  /** Redraws the Generate button in place (focus kept on it) */
  function swapGen(el, c) {
    const g = el.querySelector('[data-ct-gen]'); if (!g) return;
    const had = g.contains(document.activeElement); g.outerHTML = genBtn(c);
    if (had) { const n = el.querySelector('[data-ct-gen] button'); n && n.focus(); }
  }
  function sec(key, title, sum, body, openDef, act = '') {
    const open = key in P.open ? P.open[key] : openDef;
    return `<details class="ct-sec card" data-ct-sec="${key}" ${open ? 'open' : ''}><summary><b>${title}</b><span class="ct-sum xs-t muted" data-ct-sum="${key}">${esc(sum)}</span>${act}${ic('chevD', 16, 'ct-chev')}</summary><div class="ct-sb">${body}</div></details>`;
  }
  function field(c, path, lab, { area, req, ph, rows = 3, extra = '' } = {}) {
    const id = 'ctf-' + path.replace('.', '-'), v = getP(c, path) || '';
    const a = `id="${id}" data-ctf="${path}" placeholder="${esc(ph || '')}" ${ro(c)}${req ? ' aria-required="true"' : ''}`;
    return `<div class="ct-f" data-ct-field="${path}"><div class="ct-fl"><label for="${id}">${lab}${req ? '<i class="ct-req" aria-hidden="true">*</i>' : ''}</label>${extra}</div>
      ${area ? `<textarea class="inp ta" dir="auto" rows="${rows}" ${a}>${esc(v)}</textarea>` : `<input class="inp" dir="auto" ${a} value="${esc(v)}">`}</div>`;
  }

  /* The page's properties, Notion style: one row each (icon, name, value), every value edited in place, no extra step */
  const FMT_IC = { single: 'image', carousel: 'layers', story: 'story', reel: 'reel' };
  function prop(icon, name, value, id = '') { return `<div class="ct-prop"${id ? ` data-ct-prop="${id}"` : ''}><span class="ct-pk">${ic(icon, 15)}<span>${name}</span></span><div class="ct-pval">${value}</div></div>`; }
  /** A one-choice select (content type, objective): the value as a pill, the choices in a menu; picking the current one clears it */
  function pick(act, cur, opts, ph, d) {
    // a value outside the list (an objective written as a sentence, say) still shows, as it is
    const now = opts.find(([k]) => k === cur) || (cur ? [cur, cur] : null);
    return `<div class="dd ct-sel"><button type="button" class="ddb ct-pill ${now ? '' : 'empty'}" data-act="ddt" aria-haspopup="true" ${now && now[1].length > 40 ? `title="${esc(now[1])}"` : ''} ${d}>${esc(now ? now[1] : ph)}</button>
      <div class="ddm ct-pmenu" hidden>${opts.map(([k, l]) => `<button type="button" class="ct-opt ${k === cur ? 'on' : ''}" data-act="${act}" data-v="${esc(k)}"><span class="grow">${esc(l)}</span>${k === cur ? ic('check', 14) : ''}</button>`).join('')}</div></div>`;
  }
  /** English, Arabic or both: one choice on the brief (both shows the two languages as tabs above the copy) */
  function langSeg(c) {
    const x = findReal(c.id) || real(c), mode = langMode(x, brand()), d = dis(c) || (TRL.has(c.id) || aiBusy(c) ? 'disabled' : '');
    const opt = (v, l, cls = '') => `<button type="button" class="${mode === v ? 'on' : ''}" data-act="ctLangMode" data-v="${v}" aria-pressed="${mode === v}" ${d}>${cls ? `<span class="${cls}" lang="ar">${l}</span>` : l}</button>`;
    return `<div class="ct-seg ct-langseg" role="group" aria-label="Language">${opt('en', 'English')}${opt('ar', 'العربية', 'ct-ar')}${opt('both', 'Both')}</div>`;
  }
  function propsSec(c) {
    const b = c.brief || {}, pf = b.pf || [], d = dis(c), f = formatOf(b), r = ro(c);
    const fmt = `<div class="ct-seg" role="group" aria-label="Format">${FORMATS.map(([k, l]) => `<button type="button" class="${f === k ? 'on' : ''}" data-act="ctFmt" data-v="${k}" aria-pressed="${f === k}" ${d}>${ic(FMT_IC[k], 14)}${l}</button>`).join('')}</div>`;
    const nets = `<div class="ct-nets" role="group" aria-label="Platforms">${Object.keys(PLATFORMS).map((k) => `<button type="button" class="ct-net ${pf.includes(k) ? 'on' : ''}" data-act="ctNetPick" data-k="${k}" aria-pressed="${pf.includes(k)}" title="${esc(PLATFORMS[k].n)}" style="--c:${PLATFORMS[k].c}" ${d}>${ic('net_' + k, 15)}<span>${esc(PLATFORMS[k].n)}</span></button>`).join('')}</div>`;
    const txt = (path, ph) => `<input class="ct-ptx" data-ctf="${path}" id="ctf-${path.replace('.', '-')}" value="${esc(getP(c, path) || '')}" placeholder="${esc(ph)}" ${r}>`;
    const plan = typeField(c, true);
    return `<section class="ct-props" aria-label="Properties">
      ${prop('story', 'Status', statusMenu(c))}
      ${prop('cal', 'Date', dateField(c))}
      ${prop(FMT_IC[f], 'Format', fmt)}
      ${prop('globe', 'Platforms', nets)}
      ${prop('languages', 'Language', langSeg(c))}
      ${prop('type', 'Type', pick('ctType', (c.formula || {}).type || '', CONTENT_TYPES, 'Empty', d))}
      ${prop('trend', 'Objective', pick('ctObj', b.objective || '', OBJECTIVES.map((o) => [o, o]), 'Empty', d))}
      ${prop('doc', 'Idea', txt('brief.idea', 'Empty'))}
      ${prop('users', 'Audience', txt('brief.audience', 'Empty'))}
    </section>${plan}
    <div class="ct-callout"><span class="ct-cico" aria-hidden="true">${ic('chat', 16)}</span><input class="ct-msg" dir="auto" id="ctf-brief-message" data-ctf="brief.message" value="${esc(b.message || '')}" placeholder="Key message: the one thing this post should say" aria-label="Key message" aria-required="true" ${r}></div>
    ${inspoSec(c)}
    <div class="ct-risk"><span class="ct-cico" aria-hidden="true">${ic('shield', 15)}</span><input class="ct-ptx" dir="auto" id="ctf-brief-risk" data-ctf="brief.risk" value="${esc(b.risk || '')}" placeholder="Risk line: what this post must not say or promise" aria-label="Risk line" maxlength="300" ${r}></div>`;
  }
  /** Inspiration: up to 4 reference images (shown small, stored scaled down) and one line describing the look or the post */
  const REF_MAX = 4;
  function inspoSec(c) {
    const b = c.brief || {}, refs = b.refs || [], d = dis(c), r = ro(c), can = !d && !r;
    const th = refs.map((x, i) => `<figure class="ct-ref"><img src="${esc(x.url)}" alt="Inspiration ${i + 1}" loading="lazy">${can ? `<button type="button" class="ct-refx" data-act="ctRefDel" data-i="${i}" title="Remove" aria-label="Remove inspiration image ${i + 1}">${ic('x', 12)}</button>` : ''}</figure>`).join('');
    const add = can && refs.length < REF_MAX ? `<label class="ct-refadd" title="Add an image" tabindex="0">${ic('image', 16)}<span>${refs.length ? '' : 'Add image'}</span><input type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden data-ct-ref></label>` : '';
    return `<div class="ct-inspo" data-ct-inspo><div class="ct-inspoh">${ic('star', 14)}<b>Inspiration</b></div>
      ${th || add ? `<div class="ct-refs">${th}${add}</div>` : ''}
      <input class="ct-ptx" id="ctf-brief-inspo" data-ctf="brief.inspo" value="${esc(b.inspo || '')}" placeholder="Describe it: a post you liked, a style, a mood" aria-label="Inspiration description" maxlength="400" ${r}></div>`;
  }
  /** An image file as a small JPEG data URL (longest side 720 px) so the content stays light */
  function refImage(f) {
    return new Promise((res, rej) => {
      if (!/^image\//.test(f.type)) return rej(new Error(f.name + ' isn’t an image'));
      const u = URL.createObjectURL(f), im = new Image();
      im.onerror = () => { URL.revokeObjectURL(u); rej(new Error(f.name + ' isn’t an image this browser can open')); };
      im.onload = () => {
        const k = Math.min(1, 720 / Math.max(im.naturalWidth, im.naturalHeight)), cv = document.createElement('canvas');
        cv.width = Math.round(im.naturalWidth * k); cv.height = Math.round(im.naturalHeight * k);
        const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(im, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(u); res(cv.toDataURL('image/jpeg', 0.82));
      };
      im.src = u;
    });
  }
  /** Content type chips and, once picked, the formula's format and slide plan with Use this plan */
  function typeField(c, planOnly) {
    const f = c.formula || {}, d = dis(c);
    const chips = `<div class="chips" role="group" aria-labelledby="ctTypeL">${CONTENT_TYPES.map(([k, l]) => `<button type="button" class="chip ${f.type === k ? 'on' : ''}" data-act="ctType" data-v="${k}" aria-pressed="${f.type === k}" ${d}>${esc(l)}</button>`).join('')}</div>`;
    const plan = formulaPlan(f.type, f);
    let box = '';
    if (plan) {
      const runs = []; plan.slides.forEach((t) => { const r = runs[runs.length - 1]; if (r && r.t === t) r.n++; else runs.push({ t, n: 1 }); });
      const list = runs.map((r) => SLIDE_LABELS[r.t] + (r.n > 1 ? ' ×' + r.n : '')).join(' · ');
      const opt = f.type === 'news'
        ? `<div class="seg ct-pseg" role="group" aria-label="Story size">${[['big', 'Big story'], ['small', 'Update']].map(([v, l]) => { const on = (f.size === 'small' ? 'small' : 'big') === v; return `<button type="button" class="${on ? 'on' : ''}" data-act="ctPlanOpt" data-k="size" data-v="${v}" aria-pressed="${on}" ${d}>${l}</button>`; }).join('')}</div>`
        : f.type === 'calendar' ? `<button type="button" class="chip ${f.why ? 'on' : ''}" data-act="ctPlanOpt" data-k="why" aria-pressed="${!!f.why}" ${d}>+ Why it matters</button>` : '';
      box = `<div class="ct-plan">${ic(plan.format === 'carousel' ? 'layers' : 'doc', 16)}<div class="grow"><p class="sm-t">${esc(plan.reason)}</p>${list ? `<p class="xs-t muted">${esc(list)}</p>` : ''}</div>${opt}<button type="button" class="btn secondary sm" data-act="ctPlan" ${d}>Use this plan</button></div>`;
    }
    if (planOnly) return box;
    return `<div class="ct-f"><div class="ct-fl"><span class="ct-lab" id="ctTypeL">Content type</span></div>${chips}${box}</div>`;
  }
  /** Sources behind the facts (label + http(s) link), edited as rows */
  function sourcesField(c) {
    const L = c.sources || [], d = dis(c), r = ro(c);
    const rows = L.map((x, i) => { const bad = !!String(x.url || '').trim() && !sourceOk(x);
      return `<li class="ct-src"><input class="inp" data-ct-src="label" data-i="${i}" value="${esc(x.label || '')}" placeholder="Label" aria-label="Source ${i + 1} label" maxlength="120" ${r}><input class="inp${bad ? ' bad' : ''}" type="url" data-ct-src="url" data-i="${i}" value="${esc(x.url || '')}" placeholder="https://…" aria-label="Source ${i + 1} link" aria-invalid="${bad}" maxlength="500" ${r}><button type="button" class="btn ghost icon sm" data-act="ctSrcDel" data-i="${i}" title="Remove" aria-label="Remove source ${i + 1}" ${d}>${ic('x', 14)}</button></li>`; }).join('');
    return `<div class="ct-f"><p class="xs-t muted">For facts with numbers or dates</p>${rows ? `<ul class="ct-srcs">${rows}</ul>` : ''}<button type="button" class="btn ghost sm ct-srcadd" data-act="ctSrcAdd" ${d}>${ic('plus', 14)}Add source</button></div>`;
  }
  /** Cover (slide 1) or closing (last slide) question: hook-type chips, the field, ✦ Suggest; the cover adds the rotation hint */
  function qField(c, which) {
    const f = c.formula || {}, cover = which === 'cover', path = cover ? 'formula.coverQ' : 'formula.closeQ', t = cover ? f.coverType : f.closeType;
    const id = 'ctf-' + path.replace('.', '-'), lab = cover ? 'Cover question' : 'Closing question', d = dis(c);
    const chips = `<div class="chips" role="group" aria-label="${lab} type">${Q_TYPES[which].map(([k, l]) => `<button type="button" class="chip ${t === k ? 'on' : ''}" data-act="ctQType" data-f="${which}" data-v="${k}" aria-pressed="${t === k}" ${d}>${esc(l)}</button>`).join('')}</div>`;
    const note = cover ? coverRotation(list(), c) : '', empty = !String(getP(c, path) || '').trim();
    const rm = canEdit(c) ? `<button type="button" class="btn ghost icon sm ct-qrm" data-act="ctQHide" data-f="${which}" data-ct-qrm="${which}" title="Remove" aria-label="Remove the ${lab.toLowerCase()}" ${empty ? '' : 'hidden'}>${ic('x', 14)}</button>` : '';
    return `<div class="ct-f ct-q" data-ct-field="${path}"><div class="ct-fl"><label for="${id}">${lab}</label>${rm}<span class="ct-fx"><button type="button" class="btn ghost sm" data-act="ctQSug" data-ct-qsug data-f="${which}">${ic('wand', 14)}Suggest</button></span></div>${chips}
      <input class="inp" dir="auto" id="${id}" data-ctf="${path}" value="${esc(getP(c, path) || '')}" placeholder="${cover ? 'A question people answer without swiping' : 'An opinion question about the story'}" maxlength="200" ${ro(c)}>${note ? `<p class="ct-hint xs-t">${ic('alert', 14)}${esc(note)}</p>` : ''}</div>`;
  }
  /** The cover / closing question shows when it has text, or once opened (+ Add, or a Fix that targets it); else a small link */
  const Q_KEY = { cover: 'coverQ', close: 'closeQ' };
  const qShown = (c, which) => !!P.open[Q_KEY[which]] || !!String((c.formula || {})[Q_KEY[which]] || '').trim();
  const qSlot = (c, which) => (qShown(c, which) ? qField(c, which)
    : canEdit(c) ? `<button type="button" class="ct-qadd" data-act="ctQOpen" data-f="${which}" data-ct-key="qadd-${which}">${ic('plus', 13)}Add a ${which === 'cover' ? 'cover' : 'closing'} question</button>` : '');
  /**
   * The language bar, at the top of Copy: EN | AR (the second language's tab has a dot when the main copy changed
   * since it was translated). Without the second language: + Arabic, to translate with AI or write it yourself.
   */
  const TRL = new Set(); // content ids being translated
  function langBar(c) {
    const x = findReal(c.id) || c, m = mainOf(c), o = otherOfC(c); if (!hasLang(x, o)) return '';
    const on = L.lang && L.cid === c.id ? L.lang : m, busy = TRL.has(c.id), ai = aiOn(x) && canEdit(x), stale = langStale(x, o), filled = langFilled(x, o);
    const name = (l) => (l === 'ar' ? 'العربية' : 'English');
    const tab = (l) => `<button type="button" class="${on === l ? 'on' : ''}" data-act="ctLang" data-v="${l}" aria-pressed="${on === l}" ${aiBusy(c) || busy ? 'disabled' : ''}><span lang="${l}">${name(l)}</span>${l === o && (stale && filled) ? '<i class="ct-ldot" aria-label="Changed since the translation"></i>' : ''}${l === o && !filled ? '<i class="ct-lempty">empty</i>' : ''}</button>`;
    const tr = ai && filled ? `<button type="button" class="btn ghost sm" data-act="ctLangTr" ${busy ? 'disabled' : ''} title="Replace the ${esc(LANG_NAME[o])} copy with a new translation from ${esc(LANG_NAME[m])}">${busy ? '<i class="spin" aria-hidden="true"></i>Translating…' : `${ic('wand', 14)}Translate again`}</button>` : '';
    const empty = on === o && !filled ? `<div class="ct-lempty-card">${ic('languages', 18)}<div class="grow"><b>Write it in ${esc(LANG_NAME[o])}</b><p>Type below, or translate the ${esc(LANG_NAME[m])} copy in your brand voice.</p></div>${ai ? `<button type="button" class="btn primary sm" data-act="ctLangTr" ${busy ? 'disabled' : ''}>${busy ? '<i class="spin" aria-hidden="true"></i>Translating…' : `${ic('wand', 14)}Translate from ${esc(LANG_NAME[m])}`}</button>` : ''}</div>` : '';
    const note = stale && filled && on === o ? `<div class="ct-lnote" data-ct-lnote>${ic('alert', 14)}<span class="grow">${esc(LANG_NAME[m])} changed since this was translated.</span>${ai ? `<button type="button" class="btn ghost sm" data-act="ctLangTr" ${busy ? 'disabled' : ''}>${ic('refresh', 13)}Update</button>` : ''}<button type="button" class="btn ghost sm" data-act="ctLangOk">Keep</button></div>` : '';
    return `<div class="ct-langbar" data-ct-langbar><div class="ct-lseg" role="tablist" aria-label="Language of the copy">${tab(m)}${tab(o)}</div><span class="grow"></span>${on === o ? tr : ''}</div>${empty}${note}`;
  }
  function copySec(c) {
    const k = capInfo(c);
    return sec('copy', 'Copy', copySum(c), langBar(c) + field(c, 'copy.hook', 'Hook', { req: 1, ph: 'The first line that stops the scroll' }) + qSlot(c, 'cover')
      + field(c, 'copy.body', 'Body', { area: 1, rows: 4, ph: 'The post text' })
      + field(c, 'copy.cta', 'Call to action', { ph: 'What should people do next?' }) + qSlot(c, 'close')
      + field(c, 'copy.caption', 'Caption', { area: 1, rows: 4, ph: 'The caption that goes out with the post', extra: `<span class="ct-cnt xs-t ${k.cls}" data-ct-cap aria-live="polite">${esc(k.t)}</span><button type="button" class="btn ghost sm" data-act="ctCapQ" ${dis(c)}>${ic('plus', 14)}Start with the cover question</button>` }), true, genBtn(c));
  }
  function slideRow(c, s, i, shown) {
    const v = shown[i] || s, ed = canEdit(c), d = dis(c), r = ro(c), w = slideWords(v), n = i + 1;
    return `<li class="ct-slide" data-ct-slide="${esc(s.id)}">
      <button type="button" class="ct-grip" ${ed ? 'draggable="true"' : 'disabled'} data-ct-grip="${esc(s.id)}" aria-label="Move slide ${n}: drag, or press the up and down arrows" title="Drag to reorder">${ic('menu', 16)}</button>
      <span class="ct-sn" aria-hidden="true">${n}</span>
      <div class="ct-sf">
        <div class="ct-srow"><select class="field ct-stype" data-cts="type" aria-label="Slide ${n} type" ${d}>${SLIDE_TYPES.map((t) => `<option value="${t}" ${s.type === t ? 'selected' : ''}>${esc(SLIDE_LABELS[t])}</option>`).join('')}</select>
          <span class="ct-wc xs-t ${w.level}" data-ct-wc title="${esc(slideHint(v) || '15–25 words per slide')}">${w.n} word${w.n === 1 ? '' : 's'}</span>
          ${s.linked ? `<span class="chip ct-link" data-ct-link>Follows the ${i === 0 ? 'hook' : 'CTA'}</span>` : ''}<span class="grow"></span>
          <button type="button" class="btn ghost icon sm" data-act="ctSlideDup" data-sid="${esc(s.id)}" title="Duplicate" aria-label="Duplicate slide ${n}" ${d}>${ic('copy', 16)}</button>
          <button type="button" class="btn ghost icon sm" data-act="ctSlideDel" data-sid="${esc(s.id)}" title="Delete" aria-label="Delete slide ${n}" ${d}>${ic('trash', 16)}</button></div>
        <input class="inp" dir="auto" data-cts="title" value="${esc(v.title)}" placeholder="Title" aria-label="Slide ${n} title" ${r}>
        <textarea class="inp ta ct-sbody" dir="auto" data-cts="body" rows="2" placeholder="Body (optional)" aria-label="Slide ${n} body" ${r}>${esc(v.body)}</textarea>
      </div></li>`;
  }
  function slidesSec(c) {
    const list = c.slides || [], shown = carouselSlides(c);
    return sec('slides', 'Slides', list.length + ' slide' + (list.length === 1 ? '' : 's'), `<ol class="ct-slides">${list.map((s, i) => slideRow(c, s, i, shown)).join('')}</ol>
      <button type="button" class="btn secondary sm" data-act="ctSlideAdd" ${dis(c)}>${ic('plus', 16)}Add slide</button>`, true);
  }
  const approveBtns = () => `<button type="button" class="btn primary sm" data-act="ctApprove">${ic('check', 16)}Approve</button><button type="button" class="btn secondary sm" data-act="ctReqChanges">Request changes</button>`;
  /** Sources and Comments: one row at the bottom; each opens its section in place (Comments open on a changes-requested note) */
  function extras(c) {
    const on = approveOn(), r = role(), rv = c.review || {}, cms = c.comments || [], srcs = c.sources || [];
    let acts = ''; // In review keeps its buttons in the banner at the top
    if (on && c.status === 'Writing' && r !== 'viewer') acts = `<button type="button" class="btn primary sm" data-act="ctSubmit" title="An Owner approves it before it goes to Studio">${ic('send', 16)}Submit for review</button>`;
    else if (on && (c.status === 'Approved' || c.status === 'In design') && rv.by && !rv.note) acts = `<span class="xs-t muted ct-appr">${ic('check', 14)}Approved by ${esc(rv.by)}${rv.at ? ' · ' + esc(when(rv.at)) : ''}</span>`;
    const so = !!P.open.sources, co = 'comments' in P.open ? !!P.open.comments : !!(rv.note && c.status === 'Writing');
    const btn = (k, icon, l, n, open) => `<button type="button" class="btn ghost sm ct-xb ${open ? 'on' : ''}" data-act="ctMore" data-k="${k}" data-ct-key="more-${k}" aria-expanded="${open}" aria-controls="ctX-${k}">${ic(icon, 15)}${l}${n ? `<em>${n}</em>` : ''}</button>`;
    const list = cms.map((m) => `<li class="ct-cm"><span class="ct-by" aria-hidden="true">${esc(initials(m.by))}</span><div class="grow"><p class="xs-t muted"><b>${esc(m.by || 'Someone')}</b> · ${esc(when(m.at))}</p><p class="sm-t ct-pre">${esc(m.text)}</p></div></li>`).join('');
    const add = r === 'viewer' ? '' : `<div class="ct-cadd"><textarea class="inp ta" id="ctComment" rows="2" maxlength="2000" placeholder="Add a comment" aria-label="Add a comment"></textarea><button type="button" class="btn secondary sm" data-act="ctComment">Comment</button></div>`;
    return `<div class="ct-xrow">${btn('sources', 'link', 'Sources', srcs.length, so)}${btn('comments', 'chat', 'Comments', cms.length, co)}<span class="grow"></span>${acts}</div>
      ${so ? `<section class="card ct-xp" id="ctX-sources" aria-label="Sources">${sourcesField(c)}</section>` : ''}
      ${co ? `<section class="card ct-xp" id="ctX-comments" aria-label="Comments"><ul class="ct-cms">${list || '<li class="xs-t muted">No comments yet</li>'}</ul>${add}</section>` : ''}`;
  }
  function banners(c) {
    const rv = c.review || {}, out = [];
    if (rv.note && c.status === 'Writing') out.push(`<div class="note warn ct-pin" data-ct-note>${ic('alert', 16)}<div class="grow"><b>Changes requested${rv.by ? ' by ' + esc(rv.by) : ''}</b>${rv.at ? ` <span class="muted">· ${esc(when(rv.at))}</span>` : ''}<p class="ct-pre">${esc(rv.note)}</p></div></div>`);
    if (approveOn() && c.status === 'In review') out.push(role() === 'admin'
      ? `<div class="note ct-revbar">${ic('clock', 16)}<span class="grow">Waiting for your review</span>${approveBtns()}</div>`
      : `<div class="note">${ic('lock', 16)}<span>In review: an Owner approves it or asks for changes. You can still comment.</span></div>`);
    else if (locked(c)) out.push(`<div class="note">${ic('check', 16)}<span>${c.status === 'In design' ? 'In design' : 'Approved'}${rv.by ? ' (approved by ' + esc(rv.by) + ')' : ''}. Editing sends it back to Writing to be approved again.</span></div>`);
    if (persist.readOnly) out.push(`<div class="note">${ic('eye', 16)}<span>View only</span></div>`);
    return out.join('');
  }
  function page(id) {
    const c = find(id);
    if (!c) return `<div class="ct-page">${M.id ? `<div class="ct-head"><span class="grow"></span><span class="ct-mx"><button type="button" class="btn ghost icon sm" data-ct-close title="Close (Esc)" aria-label="Close">${ic('x', 18)}</button></span></div>` : `<a class="btn ghost sm" href="#/content">${ic('chevL', 16)}Content</a>`}<div class="empty">${ic('doc', 28)}<p>This content isn’t in ${esc((brand() || {}).name || 'this brand')}. It was deleted, or it belongs to another brand.</p></div></div>`;
    if (P.id !== id) {
      flush(); P.id = id; P.open = {}; L.lang = null; L.cid = id;
      const b0 = c.brief || {}, fresh = !String(b0.message || '').trim() && !String(b0.idea || '').trim();
      P.focusMsg = fresh && canEdit(c) && !locked(c);
      c.slides = migrateSlides(c.slides || []); // old point/stat/quote/cta map to the formula types (saved with the next edit)
      if (c.status === 'Writing' && role() !== 'viewer' && fillDefaults(c)) saveContent(c); // brand audience and CTA in empty fields
    }
    const carousel = (c.brief || {}).format === 'carousel';
    const lang = c.__lang || mainOf(c);
    return `<div class="ct-page" data-cid="${esc(c.id)}" data-ct-lang="${lang}"${locked(c) ? ' data-ct-locked' : ''}>
      <header class="ct-head">${M.id ? '' : `<a class="btn ghost sm" href="#/content">${ic('chevL', 16)}Content</a>`}
        <span class="ct-crumb">${ic(FMT_IC[formatOf(c.brief)], 15)}<span>Content</span></span>
        ${M.id ? `<span class="ct-mx">${canPlan() && canEdit(c) ? `<button type="button" class="btn ghost icon sm" data-act="ctDelete" data-cid="${esc(c.id)}" title="Delete" aria-label="Delete this content">${ic('trash', 16)}</button>` : ''}<button type="button" class="btn ghost icon sm" data-ct-close title="Close (Esc)" aria-label="Close">${ic('x', 18)}</button></span>` : ''}
        <div class="ct-hact"><span class="ct-saved xs-t muted" data-ct-saved aria-live="polite">${P.dirty ? 'Saving…' : 'Saved'}</span>${scoreBtn(c)}${sendBtn(c)}</div></header>
      ${banners(c)}
      <div class="ct-wrap${(K.open && K.cid === c.id) || contentDesign(c) ? '' : ' one'}"><div class="ct-main"><input class="ct-title" data-ctf="title" value="${esc(c.title)}" placeholder="Untitled" aria-label="Title" maxlength="140" ${ro(c)}>${propsSec(c)}${copySec(c)}${carousel ? slidesSec(c) : ''}${extras(c)}</div>
        <aside class="ct-rail" data-ct-rail data-cid="${esc(c.id)}" aria-label="Formula checks"></aside></div></div>`;
  }
  function mounted(el) { const c = el && el.dataset.cid ? find(el.dataset.cid) : null; if (c) P.mounted.forEach((f) => { try { f(el, c); } catch (e) { console.error(e); } }); }
  /** Repaints the page in place after a click (scroll kept; the Checks node, a draft comment and the focused field kept) */
  function paint() {
    const el = pageEl(); if (!el) return;
    const rail = el.querySelector('[data-ct-rail]'), cm = el.querySelector('#ctComment'), draft = cm ? cm.value : '';
    const f = document.activeElement, ds = (f && el.contains(f) && f.dataset) || {}, sel = ds.ctf ? `[data-ctf="${ds.ctf}"]` : ds.ctKey ? `[data-ct-key="${ds.ctKey}"]` : null;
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
      const b = row.querySelector('[data-cts="body"]');
      if (b && b !== document.activeElement && !String(s.body || '').trim() && b.value !== String(shown[i].body || '')) b.value = shown[i].body || '';
      hintOf(row, shown[i]);
    });
    const w = el.querySelector('[data-ct-send-wrap]'); if (w) w.outerHTML = sendBtn(c);
    const r = checksOf(c), sc = el.querySelector('[data-ct-score]'); if (sc) sc.outerHTML = scoreBtn(c, r);
    const ck = el.querySelector('[data-ct-checks]'); if (ck) ck.outerHTML = checksHTML(c, r);
    el.querySelectorAll('[data-ct-qrm]').forEach((x) => { x.hidden = !!String((c.formula || {})[Q_KEY[x.dataset.ctQrm]] || '').trim(); });
    const cs = el.querySelector('[data-ct-sum="copy"]'); if (cs) cs.textContent = copySum(c);
    swapGen(el, c); // Generate ↔ Regenerate, and the key message gate
  }
  function hintOf(row, s) {
    const h = row.querySelector('[data-ct-wc]'), w = slideWords(s); if (!h) return;
    h.textContent = `${w.n} word${w.n === 1 ? '' : 's'}`; h.className = 'ct-wc xs-t ' + w.level; h.title = slideHint(s) || '15–25 words per slide';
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
    const b = c.brief || (c.brief = {}), v = FORMATS.some(([k]) => k === a.dataset.v) ? a.dataset.v : 'single'; if (formatOf(b) === v) return;
    b.format = v;
    if (v === 'carousel' && !(c.slides || []).length) { c.slides = starterSlides(); P.open.slides = true; }
    commit(c); paint();
  });
  ACT.ctRefDel = edit((c, a) => {
    const b = c.brief || (c.brief = {}), i = +a.dataset.i; if (!(b.refs || [])[i]) return;
    b.refs = b.refs.filter((_, j) => j !== i); commit(c); paint();
  });
  document.addEventListener('change', async (e) => {
    const t = e.target; if (!t || !t.dataset || !('ctRef' in t.dataset)) return;
    const c = cur(t), files = [...(t.files || [])]; t.value = '';
    if (!c || !files.length || !canEdit(c) || locked(c)) return;
    const room = REF_MAX - ((c.brief || {}).refs || []).length; if (room <= 0) return;
    if (files.length > room) toast(`Up to ${REF_MAX} images: kept the first ${room}`);
    const urls = [];
    for (const f of files.slice(0, room)) { try { urls.push(await refImage(f)); } catch (err) { toast(err.message); } }
    const x = find(c.id); if (!x || !urls.length) return;
    const b = x.brief || (x.brief = {}); b.refs = [...(b.refs || []), ...urls.map((url) => ({ url }))].slice(0, REF_MAX);
    commit(x); paint();
  });
  document.addEventListener('keydown', (e) => { const l = e.target; if ((e.key === 'Enter' || e.key === ' ') && l && l.classList && l.classList.contains('ct-refadd')) { e.preventDefault(); const i = l.querySelector('input'); i && i.click(); } });
  ACT.ctNetPick = edit((c, a) => {
    const b = c.brief || (c.brief = {}), k = a.dataset.k; if (!PLATFORMS[k]) return;
    const pf = new Set(b.pf || []); pf.has(k) ? pf.delete(k) : pf.add(k);
    b.pf = Object.keys(PLATFORMS).filter((x) => pf.has(x)); commit(c); paint();
  });
  ACT.ctType = edit((c, a) => {
    const f = c.formula || (c.formula = {}), v = a.dataset.v; if (!CONTENT_TYPES.some(([k]) => k === v)) return;
    f.type = f.type === v ? '' : v; commit(c); paint();
  });
  ACT.ctPlanOpt = edit((c, a) => {
    const f = c.formula || (c.formula = {});
    if (a.dataset.k === 'size') f.size = a.dataset.v === 'small' ? 'small' : 'big'; else if (a.dataset.k === 'why') f.why = !f.why; else return;
    commit(c); paint();
  });
  /** Use this plan: sets the format and adds the plan's missing slides, empty, in order (typed slides stay) */
  ACT.ctPlan = edit((c) => {
    const f = c.formula || {}, plan = formulaPlan(f.type, f); if (!plan) return;
    const b = c.brief || (c.brief = {}); b.format = plan.format;
    if (plan.format !== 'carousel') { commit(c); paint(); return toast('Static post'); }
    let added = 0;
    c.slides = editSlides(c, (arr) => { const r = applyPlan(arr, plan); added = r.added; return r.slides; });
    P.open.slides = true; commit(c); paint();
    toast(added ? `${added} slide${added > 1 ? 's' : ''} added` : 'Your slides already follow this plan');
  });
  ACT.ctQType = edit((c, a) => {
    const w = a.dataset.f, k = w === 'cover' ? 'coverType' : 'closeType', v = a.dataset.v; if (!Object.hasOwn(Q_TYPES, w) || !Q_TYPES[w].some(([x]) => x === v)) return;
    const f = c.formula || (c.formula = {}); f[k] = f[k] === v ? '' : v; commit(c); paint();
  });

  /** Opens the cover / closing question field (focus in it); called by + Add and by a Fix that targets it */
  function openQ(which, focus = true) {
    const k = Q_KEY[which]; if (!k) return;
    const was = document.querySelector(`[data-ctf="formula.${k}"]`);
    if (!was) { P.open[k] = true; paint(); }
    const n = document.querySelector(`[data-ctf="formula.${k}"]`); if (n && focus) n.focus({ preventScroll: true });
    n && n.scrollIntoView({ block: 'nearest' });
  }
  ACT.ctQOpen = (a) => { if (cur(a)) openQ(a.dataset.f); };
  /** × on an empty question field hides it again (a question with text stays) */
  ACT.ctQHide = (a) => {
    const c = cur(a), k = Q_KEY[a.dataset.f]; if (!c || !k) return;
    if (String((c.formula || {})[k] || '').trim()) return;
    P.open[k] = false; paint();
    const n = document.querySelector(`[data-ct-key="qadd-${a.dataset.f}"]`); n && n.focus({ preventScroll: true });
  };
  /** + Sources / Comments in the bottom row */
  ACT.ctMore = (a) => {
    const c = cur(a), k = a.dataset.k; if (!c || (k !== 'sources' && k !== 'comments')) return;
    const now = a.getAttribute('aria-expanded') === 'true'; P.open[k] = !now; paint();
    if (!now) { const n = document.getElementById('ctX-' + k); n && n.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  };
  /** Start with the cover question: it becomes the caption's first line (the rest kept, never twice) */
  ACT.ctCapQ = (a) => {
    const c = cur(a); if (!c) return;
    const q = String((c.formula || {}).coverQ || '').trim(); if (!q) return toast('Write the cover question first');
    const cap = (c.copy || {}).caption || '', next = captionWithQ(cap, q); if (next === cap) return toast('The caption already starts with it');
    if (!ctx.ct.setField('copy.caption', next, () => toast('Caption starts with the cover question'))) toast('View only');
  };
  ACT.ctSrcAdd = edit((c) => {
    c.sources = [...(c.sources || []), { label: '', url: '' }]; commit(c); paint();
    const n = document.querySelector(`[data-ct-src="label"][data-i="${c.sources.length - 1}"]`); n && n.focus();
  });
  ACT.ctSrcDel = edit((c, a) => { const i = +a.dataset.i; c.sources = (c.sources || []).filter((_, j) => j !== i); commit(c); paint(); });
  ACT.ctSlideAdd = edit((c) => {
    const s = newSlide('why');
    c.slides = editSlides(c, (arr) => { const at = arr.length && arr[arr.length - 1].type === 'take' ? arr.length - 1 : arr.length; arr.splice(at, 0, s); return arr; });
    commit(c); paint(); focusSlide(s.id);
  });
  ACT.ctSlideDup = edit((c, a) => {
    const id = a.dataset.sid, i = (c.slides || []).findIndex((s) => s.id === id); if (i < 0) return;
    const copy = { ...c.slides[i], title: carouselSlides(c)[i].title, id: newSlide().id, linked: false };
    c.slides = editSlides(c, (arr) => { arr.splice(i + 1, 0, copy); return arr; }); commit(c); paint(); focusSlide(copy.id);
  });
  ACT.ctSlideDel = edit((c, a) => { c.slides = editSlides(c, (arr) => arr.filter((s) => s.id !== a.dataset.sid)); commit(c); paint(); });
  ACT.ctDateClear = (a) => setDate(cur(a), null);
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
  /* ============================================================
     Send to Studio: pick the template (single post) or the Cover / Middle / End templates (carousel) and the size,
     see the cover, a middle slide and the end filled in, then createDesign fills every page by role (content-fill).
     A brand template with no hook/title text asks which text is which first; the answer is saved on the template.
     Text with no place and text longer than its box go to the design's one-time fill notice in the editor.
     ============================================================ */
  const ROLE_OPTS = [['', 'Not used'], ['hook', 'Hook / title'], ['body', 'Body'], ['cta', 'Call to action'], ['risk', 'Risk line (disclaimer)']];
  const builtIns = () => Object.keys(TPL).filter((k) => !TPL[k].live && k !== 'blank');
  /** a brand template has no text it would put the hook in (and has text to choose from) */
  const needsRoles = (t) => !!t && t.own && textLayers(t.src).length > 0 && !t.src.some((l) => ['hook', 'title'].includes(layerRole(l)));
  const measure = (() => { let cv; return (text, font) => { cv = cv || document.createElement('canvas').getContext('2d'); if (!cv) return 0; cv.font = font; return cv.measureText(text).width; }; })();
  /** of the layers fillDesign wrote text into (its `filled`), those that don't fit their box: { slide, layerId, field } */
  const overflowList = (d, filled) => filled.filter((f) => { const l = (d.pages[f.slide] || { layers: [] }).layers.find((x) => x.id === f.layerId); return l && overflows(l, measure); });
  const slideCount = (c) => ((c.brief || {}).format === 'carousel' ? Math.max(1, (c.slides || []).length) : 1);

  ACT.ctSend = (a) => {
    const c0 = cur(a) || (a && a.dataset && find(a.dataset.cid)); if (!c0) return;
    if (role() === 'viewer') return toast('View only');
    flush();
    const c = findReal(c0.id); if (!c) return; // the main copy goes to Studio; the other language becomes its version
    const r = readyToSend(c, approveOn()); if (!r.ok) return toast(r.missing);
    if (!c.designId || designGone(c, S.designs)) return sendModal(c);
    modal(`<div class="mh"><h2>Send again?</h2><button class="btn ghost icon sm" data-close aria-label="Close">${ic('x')}</button></div>
      <div class="mb"><p class="sm-t">This creates a new design. The one already in Studio stays as it is.</p></div>
      <div class="mf"><button class="btn secondary" data-close>Cancel</button><button class="btn primary" data-ct-again>Send again</button></div>`, {
      onMount: (bg, close) => {
        const go = bg.querySelector('[data-ct-again]'); setTimeout(() => go.focus(), 30);
        go.addEventListener('click', () => { close(); const x = findReal(c.id); if (x) sendModal(x); });
      },
    });
  };

  /** The brand's last designs from content (newest first): their creative direction and background, so the next one differs */
  const recentLooks = () => (Array.isArray((brand() || {}).agentLooks) ? brand().agentLooks : []).slice(0, 6);
  function rememberLook(designId, dir) {
    const b = brand(); if (!b) return;
    const d = (S.designs || []).find((x) => x.id === designId), bg = d && (d.pages || []).flatMap((pg) => pg.layers || []).map((l) => l.bgOf).find(Boolean);
    b.agentLooks = [{ dir, bg: bg || '', at: Date.now() }, ...recentLooks()].slice(0, 6); saveAll();
  }
  /** The other language's version of a design just made from content (linked: it follows the original), with the content's own translation */
  async function langVersion(designId, o) {
    try { const v = await makeLangVersion(designId, o); if (v) toast(`${LANG_NAME[o]} version ready: switch above the canvas`); }
    catch (e) { toast(`Couldn’t make the ${LANG_NAME[o]} version. Use Versions above the canvas.`); }
  }
  /**
   * Send to Studio: the Studio Agent designs the post from scratch, from the content and the brand style (no template).
   * A size, the visual (content-visual.js) and an optional style note; "Use a template instead" opens the template flow (templateModal).
   */
  function sendModal(c) {
    const b = brand(), carousel = (c.brief || {}).format === 'carousel', n = slideCount(c);
    const sizes = Object.keys(RATIOS).filter((k) => !/x/.test(k));
    const st = { ratio: verticalFormat(formatOf(c.brief)) && sizes.includes('9:16') ? '9:16' : sizes.includes(b.defaultRatio) ? b.defaultRatio : sizes.includes('4:5') ? '4:5' : sizes[0], ai: null };
    const refs = ((c.brief || {}).refs || []).map((x) => x.url).filter((u) => /^data:image\/(png|jpeg|webp);base64,/.test(u || '')).slice(0, 4), made = { element: { pics: [], picked: [] }, picture: { pics: [], picked: [] } }, V = { visual: 'element', models: null, model: null, pics: [], picked: [], busy: 0, err: '', inspo: refs.length, used: [], backs: [], back: '' };
    // the brand's backgrounds, those made for this size first
    const all = brandBgs.list(), seen = () => [...all].sort((x, y) => (y.ratio === st.ratio) - (x.ratio === st.ratio)).slice(0, 12), backs = () => { V.backs = seen().map((x) => { const l = brandBgs.lay(x.id, RATIOS[st.ratio]); return l && { id: x.id, name: x.name, preview: thumb(l, st.ratio, 92, 92) }; }).filter(Boolean); if (!V.backs.some((x) => x.id === V.back)) V.back = ''; }; backs();
    const kind = (k) => { V.visual = k; Object.assign(V, made[k] || { pics: [], picked: [] }); }; kind('element');
    const ad = agentDesign && agentDesign();
    const body = () => `<div class="ct-ai-hero">${ic('wand', 20)}<p class="sm-t">The Studio Agent designs this ${carousel && n > 1 ? `${n}-slide carousel` : 'post'} from your content and ${esc(b.name || 'your brand')}’s style. You can change anything after.</p></div>
      <div class="lab"><span>Size</span><div class="seg" role="group" aria-label="Size">${sizes.map((r) => `<button type="button" class="${r === st.ratio ? 'on' : ''}" data-ct-ratio="${esc(r)}" aria-pressed="${r === st.ratio}">${esc(r)}</button>`).join('')}</div></div>
      <div class="lab"><span>Visual</span><div class="ctcv" id="ctVis">${visualHTML(V, { ic, esc })}</div></div>
      <div class="lab"><span>Style note <small class="muted">(optional)</small></span><textarea class="inp" id="ctAiNote" rows="2" maxlength="300" placeholder="e.g. dark background, one bold headline, show a phone screen"></textarea></div>
      ${st.ai === false ? `<p class="xs-t ct-ai-warn">${ic('alert', 14)}<span>Add an AI key in Settings → AI assistant to design with the agent, or use a template.</span></p>` : ''}`;
    modal(`<div class="mh"><h2>Send to Studio</h2><button class="btn ghost icon sm" data-close aria-label="Close">${ic('x')}</button></div>
      <div class="mb" id="ctAiBody">${body()}</div>
      <div class="mf"><button class="btn ghost" id="ctUseTpl">${ic('layout', 15)}Use a template</button><span class="grow"></span><button class="btn secondary" data-close>Cancel</button><button class="btn primary" id="ctAiGo">${ic('wand', 15)}Design with AI</button></div>`, {
      onMount: (bg, close) => {
        const go = bg.querySelector('#ctAiGo'), redraw = () => { const note = (bg.querySelector('#ctAiNote') || {}).value || ''; bg.querySelector('#ctAiBody').innerHTML = body(); bg.querySelector('#ctAiNote').value = note; go.disabled = st.ai === false; };
        if (ad) ad.ready().then((ok) => { st.ai = ok; redraw(); }).catch(() => { st.ai = false; redraw(); }); else { st.ai = false; redraw(); }
        const vis = () => { const e = bg.querySelector('#ctVis'); if (!e) return; const a = document.activeElement, at = a && e.contains(a) ? (a.dataset.cvKind ? `[data-cv-kind="${V.visual}"]` : 'cvPic' in a.dataset ? `[data-cv-pic][value="${a.value}"]` : 'cvBack' in a.dataset ? `[data-cv-back="${V.back}"]` : a.dataset.cv ? `[data-cv="${a.dataset.cv}"]` : '') : ''; e.innerHTML = visualHTML(V, { ic, esc }); const f = at && e.querySelector(at); if (f) f.focus(); };
        const img = aiImage(); (img ? img.ready(true) : Promise.resolve([])).catch(() => []).then((m) => { V.models = m; V.model = modelsFor(m, false, null).cur; if (!m.length) kind('graphic'); if (bg.isConnected) vis(); });
        /** Two pictures from the content: scenes first (they follow the inspiration and the brand), then one request each */
        const makePics = async () => {
          const x = findReal(c.id) || c, topic = visualTopic(real(x)) || visualTopic(c); if (!topic) { V.err = 'Give the content a title or a headline first'; return vis(); } const [w, h] = RATIOS[st.ratio], look = brandLook(b), palette = brandColors(b), about = [b.industry, b.tagline || b.about].filter(Boolean).join(': ').replace(/\s+/g, ' ').slice(0, 200);
          const k = V.visual, cut = k === 'element', into = made[k]; V.busy = 2; V.err = ''; vis();
          try {
            const r = await api('/ai/scenes', { method: 'POST', body: { texts: [topic], shape: shapeFor([w, h]), ...(cut ? { element: true } : { calm: w > h * 1.2 ? 'left' : 'bottom' }), ...(about ? { about } : {}), ...(look ? { look } : {}), ...(palette.length ? { palette } : {}), ...(V.used.length ? { avoid: V.used.slice(-8) } : {}), ...(refs.length ? { refs: refs.slice(0, 3), inspo: true } : {}) } }), style = String(r.style || '').replace(/[.\s]+$/, '');
            V.used.push(...r.scenes[0]); const note = ((bg.querySelector('#ctAiNote') || {}).value || '').trim().slice(0, 200);
            await Promise.all(r.scenes[0].map(async (scene) => { try { const p = await img.make({ prompt: `${scene} ${style ? style + '. ' : ''}${note ? note.replace(/[.\s]+$/, '') + '. ' : ''}${cut ? 'Highly detailed.' : 'Highly detailed, sharp focus on the main subject. No people, no text, letters or numbers in the image.'}`, w, h, provider: V.model, styled: false, cutout: cut }); into.pics.push({ url: p.url, w: p.w, h: p.h }); if (!into.picked.length) into.picked.push(into.pics.length - 1); } catch (e) { V.err = e.message; } V.busy--; if (bg.isConnected) vis(); }));
          } catch (e) { V.err = e.message; }
          V.busy = 0; if (bg.isConnected) vis();
        };
        bg.addEventListener('click', (e) => {
          const r = e.target.closest('[data-ct-ratio]'); if (r && r.dataset.ctRatio !== st.ratio) { st.ratio = r.dataset.ctRatio; backs(); redraw(); }
          const m = e.target.closest('[data-cv="make"]'); if (m && !m.disabled) makePics();
        });
        bg.addEventListener('change', (e) => { const t = e.target, d = t.dataset; if (d.cvKind) { if (V.busy) return vis(); kind(d.cvKind); vis(); } else if ('cvPic' in d) { const i = +t.value, p = V.picked; if (V.visual === 'element') { if (t.checked) { if (p.length < 3) p.push(i); else toast('Three elements at most'); } else p.splice(p.indexOf(i), 1); } else p.splice(0, p.length, i); vis(); } else if ('cvBack' in d) { V.back = d.cvBack; vis(); } else if ('cvModel' in d) V.model = t.value; });
        bg.querySelector('#ctUseTpl').addEventListener('click', () => { const x = findReal(c.id); close(); if (x) templateModal(x); });
        go.addEventListener('click', () => {
          if (go.disabled || !ad) return;
          const x = findReal(c.id); if (!x) { close(); return toast('This content was deleted'); }
          const r = readyToSend(x, approveOn()); if (!r.ok) { close(); return toast(r.missing); }
          const note = (bg.querySelector('#ctAiNote') || {}).value || '';
          const got = V.picked.map((i) => V.pics[i]).filter(Boolean), pic = V.visual === 'picture' && got[0], els = V.visual === 'element' ? got : [], bk = V.visual !== 'picture' && V.back && V.backs.find((y) => y.id === V.back); let layer = '', layers = [];
          const d = createDesign({ name: String(x.title || 'Untitled content').slice(0, 80), tpl: 'blank', ratio: st.ratio, slides: slideCount(x), source: 'Content', mutate: (d) => { d.contentId = x.id; if (pic) { const [w, h] = RATIOS[st.ratio], l = Im(0, 0, w, h, `url(${pic.url}) center/cover no-repeat`, { name: 'Visual', r: 0 }); layer = l.id; d.pages[0].layers.push(l); }
            if (bk) d.pages.forEach((pg) => { const l = brandBgs.lay(bk.id, RATIOS[st.ratio]); if (l) { pg.layers = l.layers; pg.bg = l.bg; } });
            if (els.length) { const at = placeElements(els, RATIOS[st.ratio]), L = els.map((e, i) => Im(at[i].x, at[i].y, at[i].w, at[i].h, `url(${e.url}) center/contain no-repeat`, { name: els.length > 1 ? `Element ${i + 1}` : 'Element', r: 0 })); layers = L.map((l) => l.id); d.pages[0].layers.push(...L); } } });
          x.designId = d.id; x.status = 'In design'; saveContent(x);
          const both = langFilled(findReal(x.id) || x, otherOfC(c));
          close(); toast(both ? `Opening Studio: the agent designs the ${LANG_NAME[mainOf(c)]} post, then the ${LANG_NAME[otherOfC(c)]} version is made from it` : 'Opening Studio: the agent is designing your post');
          location.hash = '#/editor/' + d.id;
          const looks = recentLooks(), direction = pickDirection(looks.map((l) => l.dir), Math.random, { visual: V.visual, content: real(x), full: !!pic });
          const prompt = agentDesignPrompt(real(x), brand(), { ratio: st.ratio, note, direction, visual: V.visual, layer, layers, back: bk ? bk.name : '', inspo: refs.length, avoid: [...new Set(looks.map((l) => l.bg).filter(Boolean))] });
          ad.start(d.id, prompt, () => { rememberLook(d.id, direction.id); if (both) langVersion(d.id, otherOfC(x)); }, refs);
        });
        setTimeout(() => { const t = bg.querySelector('#ctAiNote'); if (t) t.focus(); }, 30);
      },
    });
  }

  /** The template flow (cover / middle / end templates, text mapped by role), kept behind "Use a template" */
  function templateModal(c) {
    const b = brand(), carousel = (c.brief || {}).format === 'carousel', n = slideCount(c);
    const sizes = Object.keys(RATIOS).filter((k) => !/x/.test(k));
    const st = { ratio: verticalFormat(formatOf(c.brief)) && sizes.includes('9:16') ? '9:16' : sizes.includes(b.defaultRatio) ? b.defaultRatio : sizes.includes('4:5') ? '4:5' : sizes[0], picks: {} };
    let map = brandTplMap(st.ratio);
    const all = () => [...builtIns(), ...Object.keys(map)], has = (k) => !!k && all().includes(k);
    const last = b.contentTpl || {}, first = has(last.cover) ? last.cover : has('quote') ? 'quote' : all()[0];
    st.cover = first; st.middle = carousel && has(last.middle) ? last.middle : first; st.end = carousel && has(last.end) ? last.end : first;
    const follow = { middle: st.middle === st.cover, end: st.end === st.cover }; // Middle and End follow Cover until changed
    const slots = carousel ? [['cover', 'Cover', 'Slide 1'], ...(n > 2 ? [['middle', 'Middle', n > 3 ? `Slides 2 to ${n - 1}` : 'Slide 2']] : []), ...(n > 1 ? [['end', 'End', `Slide ${n}`]] : [])] : [['cover', 'Template', '']];
    const tplOf = (k) => TPL[k] || map[k];
    const options = (sel) => {
      const o = (k) => `<option value="${esc(k)}" ${k === sel ? 'selected' : ''}>${esc(tplOf(k).name)}</option>`, bt = Object.keys(map);
      return `<optgroup label="Templates">${builtIns().map(o).join('')}</optgroup>${bt.length ? `<optgroup label="${esc(b.name)} templates">${bt.map(o).join('')}</optgroup>` : ''}`;
    };
    const chosen = () => [...new Set(slots.map(([k]) => st[k]))];
    const tpl = () => (carousel ? { cover: st.cover, middle: st.middle, end: st.end } : st.cover);
    /** per page of an n-page design: built from a built-in template (its sample text is cleared on middle and end pages) */
    const builtIn = (n) => pageTemplates(n, tpl()).map((k) => !!TPL[k]);
    /** brand templates picked that need roles, once each */
    const roleTpls = () => chosen().filter((k) => needsRoles(map[k]));
    function rolesHTML() {
      const L = roleTpls(); if (!L.length) return '';
      return L.map((k) => { const t = map[k]; return `<div class="ct-roles card"><b class="sm-t">Which text is the hook / body / CTA?</b><small class="xs-t muted">${esc(t.name)}: saved on the template, so it’s asked once</small>
        ${textLayers(t.src).map((l) => `<label class="ct-role"><span class="grow"><b class="xs-t">${esc(l.name || 'Text')}</b><small class="xs-t muted">${esc(String(l.text || '').slice(0, 60))}</small></span><select class="field sm" data-ct-role="${esc(l.id)}" data-tk="${esc(k)}" aria-label="Role of ${esc(l.name || 'text')}">${ROLE_OPTS.map(([v, lab]) => `<option value="${v}" ${(st.picks[l.id] ?? l.role ?? '') === v ? 'selected' : ''}>${lab}</option>`).join('')}</select></label>`).join('')}</div>`; }).join('');
    }
    /** the cover, one middle and the end page (or the single post), filled the way Send will fill them */
    function previewHTML() {
      const k = carousel ? Math.min(n, 3) : 1, m = brandTplMap(st.ratio, st.picks);
      const slides = carousel ? (() => { const ss = carouselSlides(c), pick = k === 3 ? [ss[0], ss[1], ss[ss.length - 1]] : ss.slice(0, k); return pick.map((s) => ({ ...s, linked: false })); })() : [];
      const d = { pages: designPages(tpl(), st.ratio, k, m) };
      fillDesign(d, carousel ? { ...c, slides } : c, { builtIn: builtIn(k) });
      const lab = carousel ? (k === 3 ? ['Cover', 'Middle', 'End'] : k === 2 ? ['Cover', 'End'] : ['Cover']) : [''];
      return d.pages.map((pg, i) => `<figure class="ct-pv">${thumb(pg, st.ratio, 110, 138)}${lab[i] ? `<figcaption class="xs-t muted">${lab[i]}</figcaption>` : ''}</figure>`).join('');
    }
    const body = () => `${slots.map(([k, lab, sub]) => `<label class="lab">${lab}${sub ? ` <small class="xs-t muted">${sub}</small>` : ''}<select class="field" data-ct-slot="${k}">${options(st[k])}</select></label>`).join('')}
      <div class="lab"><span>Size</span><div class="seg" role="group" aria-label="Size">${sizes.map((r) => `<button type="button" class="${r === st.ratio ? 'on' : ''}" data-ct-ratio="${esc(r)}" aria-pressed="${r === st.ratio}">${esc(r)}</button>`).join('')}</div></div>
      <div data-ct-roles>${rolesHTML()}</div>
      <div class="ct-pvs" data-ct-pv aria-label="Preview">${previewHTML()}</div>`;
    modal(`<div class="mh"><h2>Send to Studio</h2><button class="btn ghost icon sm" data-close aria-label="Close">${ic('x')}</button></div>
      <div class="mb ct-sendm">${carousel ? `<p class="xs-t muted">${n} slide${n > 1 ? 's' : ''}: each page uses the template for its place.</p>` : ''}<div data-ct-sb>${body()}</div></div>
      <div class="mf"><button class="btn secondary" data-close>Cancel</button><button class="btn primary" id="ctSendGo">Send to Studio${ic('chevR', 16)}</button></div>`, {
      onMount: (bg, close) => {
        const sb = bg.querySelector('[data-ct-sb]');
        const redraw = () => { sb.innerHTML = body(); };
        const pv = () => { const el = sb.querySelector('[data-ct-pv]'); if (el) el.innerHTML = previewHTML(); };
        sb.addEventListener('change', (e) => {
          const t = e.target;
          if (t.dataset.ctSlot) {
            const k = t.dataset.ctSlot; st[k] = t.value;
            if (k === 'cover') { if (follow.middle) st.middle = t.value; if (follow.end) st.end = t.value; } else follow[k] = false;
            return redraw();
          }
          if (t.dataset.ctRole != null) { st.picks[t.dataset.ctRole] = t.value; pv(); }
        });
        sb.addEventListener('click', (e) => {
          const r = e.target.closest('[data-ct-ratio]'); if (!r || r.dataset.ctRatio === st.ratio) return;
          st.ratio = r.dataset.ctRatio; map = brandTplMap(st.ratio); redraw();
        });
        const go = bg.querySelector('#ctSendGo');
        go.addEventListener('click', async () => {
          if (go.disabled) return;
          const x = findReal(c.id); if (!x) { close(); return toast('This content was deleted'); }
          const r = readyToSend(x, approveOn()); if (!r.ok) { close(); return toast(r.missing); }
          go.disabled = true;
          try {
            // roles picked for brand templates are saved on them first (template API), then used like any saved role
            for (const k of roleTpls()) {
              const t = map[k], ids = new Set(textLayers(t.src).map((l) => l.id)), roles = {};
              Object.entries(st.picks).forEach(([id, v]) => { if (ids.has(id)) roles[id] = v; });
              if (Object.values(roles).some(Boolean)) await saveTplRoles(t.tid, t.vid, roles);
            }
          } catch (err) { go.disabled = false; return toast('Could not save the template’s text roles: ' + err.message); }
          map = brandTplMap(st.ratio, st.picks);
          const cover = map[st.cover];
          const d = createDesign({ name: String(x.title || 'Untitled content').slice(0, 80), tpl: tpl(), ratio: st.ratio, slides: slideCount(x), source: 'Content', tpls: map,
            mutate: (d) => { const res = fillDesign(d, x, { builtIn: builtIn(d.pages.length) }); d.contentId = x.id; if (cover) d.fromTpl = cover.tid; d.fillNotice = [...res.unplaced, ...overflowList(d, res.filled)]; } });
          const bk = brand(); bk.contentTpl = carousel ? { cover: st.cover, middle: st.middle, end: st.end } : { ...(bk.contentTpl || {}), cover: st.cover };
          x.designId = d.id; x.status = 'In design'; saveContent(x);
          const both = langFilled(findReal(x.id) || x, otherOfC(c));
          close(); toast(both ? `Sent to Studio: making the ${LANG_NAME[otherOfC(c)]} version…` : 'Sent to Studio'); location.hash = '#/editor/' + d.id;
          if (both) langVersion(d.id, otherOfC(x));
        });
      },
    });
  }

  /* typing: change the content now, save 600 ms after the last key, update only what depends on it */
  document.addEventListener('input', (e) => {
    const t = e.target, el = t.closest && t.closest('.ct-page[data-cid]'); if (!el) return;
    const c = find(el.dataset.cid); if (!c || !canEdit(c) || locked(c) || genning(c)) return;
    if (t.dataset.ctf) { if (!FIELDS.has(t.dataset.ctf)) return; setP(c, t.dataset.ctf, t.value); deps(el, c); return queue(c); }
    if (t.dataset.ctSrc) {
      const k = t.dataset.ctSrc, x = (c.sources || [])[+t.dataset.i]; if (!x || (k !== 'label' && k !== 'url')) return;
      x[k] = t.value.slice(0, k === 'url' ? 500 : 120);
      if (k === 'url') { const bad = !!t.value.trim() && !sourceOk(x); t.classList.toggle('bad', bad); t.setAttribute('aria-invalid', String(bad)); }
      return queue(c);
    }
    const row = t.closest('[data-ct-slide]'), k = t.dataset.cts;
    if (!row || (k !== 'title' && k !== 'body')) return;
    const s = (c.slides || []).find((x) => x.id === row.dataset.ctSlide); if (!s) return;
    s[k] = t.value;
    if (k === 'title' && s.linked) { s.linked = false; const l = row.querySelector('[data-ct-link]'); l && l.remove(); }
    if (k === 'body') s.qlink = false; // typed text never follows the cover / closing question again
    deps(el, c); queue(c);
  });
  document.addEventListener('change', (e) => {
    const t = e.target; if (!t.dataset || t.dataset.cts !== 'type') return;
    const row = t.closest('[data-ct-slide]'), el = t.closest('.ct-page[data-cid]'); if (!row || !el) return;
    const c = find(el.dataset.cid), s = c && (c.slides || []).find((x) => x.id === row.dataset.ctSlide), v = t.value;
    if (!s || !canEdit(c) || !SLIDE_TYPES.includes(v)) return;
    if (locked(c)) { t.value = s.type; return unlock(c, () => { const x = find(c.id), y = x && (x.slides || []).find((z) => z.id === s.id); if (y) { y.type = v; commit(x); paint(); } }); }
    s.type = v; commit(c); deps(el, c);
  });
  document.addEventListener('change', (e) => { const t = e.target; if (t && t.dataset && 'ctDate' in t.dataset) setDate(cur(t), t.value); });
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
    const ds = (t && t.dataset) || {}; if (!(ds.ctf || ds.ctSrc || ds.cts === 'title' || ds.cts === 'body')) return false;
    const el = t.closest('.ct-page[data-ct-locked]'); if (!el) return false;
    const row = t.closest('[data-ct-slide]'), sel = ds.ctf ? `[data-ctf="${ds.ctf}"]` : ds.ctSrc ? `[data-ct-src="${ds.ctSrc}"][data-i="${ds.i}"]` : `[data-ct-slide="${CSS.escape(row.dataset.ctSlide)}"] [data-cts="${ds.cts}"]`;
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

  /** The open content and its field writes, for the AI below (Fix, Suggest) */
  ctx.ct = {
    /** The content open on the page, or null */
    current: () => { const el = pageEl(); return el ? find(el.dataset.cid) : null; },
    canEdit, locked, paint, flush, find,
    /** Runs fn(pageEl, content) after every render of the page (the Checks node survives repaints, not route changes) */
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
        if (el && !inp && /^formula\.(coverQ|closeQ)$/.test(path)) { P.open[path.slice(8)] = true; paint(); } // a hidden question field shows with its new text
        else if (el) deps(el, x);
        then && then();
      };
      if (locked(c)) { unlock(c, () => { const x = find(c.id); x && apply(x); }); return true; }
      apply(c); return true;
    },
  };


  /* ============================================================
     The content modal's AI: one ✦ Generate / ↻ Regenerate in the Copy header (one 'draft' call writes the hook, body,
     CTA, caption and a carousel's slides, with Undo), and a formula check's Fix or a question's Suggest, which writes the
     first suggestion into its field (with Undo). Approved content asks to go back to Writing first, like typing does.
     ============================================================ */
  /**
   * The Checks panel (the right column while open): one row per Content Formula check with its icon, label and one-line
   * reason; failing or warning rows the AI can rewrite get Fix (writes the field, one Undo). n/a rows stay folded.
   */
  /** Status names, for the screen-reader label of each row's dot */
  const CHK_IC = { pass: ['check', 'Pass'], warn: ['alert', 'Warning'], fail: ['x', 'Fails'], na: ['minus', 'Not applicable'] };
  /** With two languages: a score chip per language (the one shown is pressed); a click switches the language */
  function langScores(c, r) {
    const x = findReal(c.id), m = mainOf(c), o = otherOfC(c); if (!x || !hasLang(x, o)) return '';
    const on = c.__lang || m;
    const chip = (l) => { const q = l === on ? r : checkContent(l === m ? x : langView(x, l), { brand: brand(), others: list() }), lv = scoreLevel(q.score, q.total);
      return `<button type="button" class="ct-chks ct-chkl2 ${lv}${l === on ? ' on' : ''}" data-act="ctLang" data-v="${l}" aria-pressed="${l === on}" title="${esc(LANG_NAME[l])}: ${q.score} of ${q.total} pass">${LANG_SHORT[l]} ${q.score}/${q.total}</button>`; };
    return `<span class="ct-chkls">${chip(m)}${chip(o)}</span>`;
  }
  function checksHTML(c, r = checksOf(c)) {
    const fixOn = aiOn(c), busy = aiBusy(c);
    const issues = r.checks.filter((x) => x.status === 'fail' || x.status === 'warn').sort((x, y) => (x.status === y.status ? 0 : x.status === 'fail' ? -1 : 1));
    const passed = r.checks.filter((x) => x.status === 'pass'), na = r.checks.filter((x) => x.status === 'na');
    const lvl = scoreLevel(r.score, r.total), rest = [...passed, ...na];
    const fix = (x) => (fixOn && x.fix ? `<button type="button" class="ct-chkfix" data-act="ctChkFix" data-k="${esc(x.id)}" ${busy ? 'disabled' : ''} title="Fix with AI">${AIG.get(c.id) === 'f:' + x.fix ? '<i class="spin"></i>' : ic('wand', 13)}<span>Fix</span></button>` : '');
    const issue = (x) => `<li class="ct-chkr ${x.status}" title="${esc(x.why)}"><i class="ct-chkdot" role="img" aria-label="${CHK_IC[x.status][1]}"></i><div class="grow"><b>${esc(x.label)}</b><p>${esc(x.why)}</p></div>${fix(x)}</li>`;
    const quiet = (x) => `<li class="ct-chkq ${x.status}" title="${esc(x.why)}">${ic(x.status === 'pass' ? 'check' : 'minus', 11)}${esc(x.label)}</li>`;
    const seg = r.checks.filter((x) => x.status !== 'na').map((x) => `<i class="${x.status}"></i>`).join('');
    const body = issues.length
      ? `<ul class="ct-chkl">${issues.map(issue).join('')}</ul>`
      : `<div class="ct-chkok">${ic('check', 16)}<b>Ready for Studio</b></div>`;
    const more = rest.length ? `<details class="ct-chkd" data-chkd="pass"${(K.pass ?? !issues.length) ? ' open' : ''}><summary><span class="grow">${passed.length} passed${na.length ? ` · ${na.length} n/a` : ''}</span>${ic('chevD', 14)}</summary><ul>${rest.map(quiet).join('')}</ul></details>` : '';
    return `<div class="card ct-chk" data-ct-checks role="region" aria-label="Formula checks">
      <div class="ct-chkh"><b>Formula</b>${langScores(c, r) || `<span class="ct-chks ${lvl}">${r.score}/${r.total}</span>`}<span class="grow"></span><span class="ct-chkinfo" tabindex="0" title="Checks the form only: still read the gem, the questions and the facts yourself." aria-label="Checks the form only: still read the gem, the questions and the facts yourself.">${ic('alert', 13)}</span><button type="button" class="btn ghost icon sm" data-act="ctChecks" title="Close" aria-label="Close the checks">${ic('x', 14)}</button></div>
      <div class="ct-chkseg" role="progressbar" aria-valuemin="0" aria-valuemax="${r.total}" aria-valuenow="${r.score}" aria-label="${r.score} of ${r.total} checks pass">${seg}</div>
      ${body}${more}</div>`;
  }
  ACT.ctChecks = () => { K.open = !K.open; const el = pageEl(), c = el && find(el.dataset.cid); if (!c) return; const sc = el.querySelector('[data-ct-score]'), had = !!sc && document.activeElement === sc; if (sc) { sc.outerHTML = scoreBtn(c); if (had) { const n = el.querySelector('[data-ct-score]'); n && n.focus(); } } railRefresh(); if (K.open) { const ck = el.querySelector('[data-ct-checks]'); ck && ck.scrollIntoView({ block: 'nearest' }); } };
  ACT.ctChkAll = () => { K.all = !K.all; railRefresh(); };
  // the panel repaints as you type: remember which folded groups are open
  document.addEventListener('toggle', (e) => { const d = e.target; if (d && d.dataset && d.dataset.chkd) { if (d.dataset.chkd === 'pass') K.pass = d.open; else K.all = d.open; } }, true);
  /** Fills the Checks column (one centered column while it is closed) and the AI buttons' state; runs after every render */
  function railPaint() {
    const el = pageEl(), c = el && find(el.dataset.cid); if (!el || !c) return;
    if (K.cid !== c.id) { Object.assign(K, { cid: c.id, open: true, all: false }); DP.id = null; DP.pi = 0; const sc = el.querySelector('[data-ct-score]'); if (sc) sc.outerHTML = scoreBtn(c); }
    const pv = previewHTML(c), rail = el.querySelector('[data-ct-rail]'); if (rail) rail.innerHTML = pv + (K.open ? checksHTML(c) : '');
    const wrap = el.querySelector('.ct-wrap'); if (wrap) wrap.classList.toggle('one', !K.open && !pv);
    el.querySelectorAll('[data-ct-qsug]').forEach((b) => {
      const on = AIG.get(c.id) === 'q:' + b.dataset.f; b.hidden = !aiOn(c); b.disabled = aiBusy(c);
      b.innerHTML = on ? '<i class="spin"></i>Suggesting…' : ic('wand', 14) + 'Suggest'; b.toggleAttribute('aria-busy', on);
    });
    swapGen(el, c);
  }
  const railRefresh = () => { if (pageEl()) railPaint(); };
  /* ---------- the design preview: content sent to Studio shows its design (and its language versions) in the rail ---------- */
  const DP = { id: null, pi: 0 }; // the version shown, and its page
  /** The content's design in Studio (pages built), or null when it has none or it was deleted */
  const contentDesign = (c) => { const x = findReal(c.id) || c; if (!x.designId || designGone(x, S.designs)) return null; const d = getDesign ? getDesign(x.designId) : null; return d && (d.pages || []).length ? d : null; };
  function previewHTML(c) {
    const d0 = contentDesign(c); if (!d0) return '';
    const fam = [d0, ...(S.designs || []).filter((x) => x.vOf === d0.id)].map((x) => (getDesign ? getDesign(x.id) : x)).filter((x) => x && (x.pages || []).length);
    const d = fam.find((x) => x.id === DP.id) || fam[0], n = d.pages.length, pi = Math.min(DP.pi, n - 1), ratio = d.ratio || '4:5';
    const langOf = (x) => ((x.vChange && x.vChange.lang) || (x.pages || []).flatMap((pg) => pg.layers || []).some((l) => l.type === 'text' && /[\u0600-\u06FF]/.test(l.text || '')) ? 'ar' : 'en');
    const tabs = fam.length > 1 ? `<div class="ct-lseg ct-dpv" role="group" aria-label="Versions">${fam.map((x) => { const on = x.id === d.id, l = langOf(x); return `<button type="button" class="${on ? 'on' : ''}" data-act="ctDpV" data-id="${esc(x.id)}" aria-pressed="${on}"><span lang="${l}">${l === 'ar' ? 'العربية' : 'English'}</span></button>`; }).join('')}</div>` : '';
    const strip = n > 1 ? `<div class="ct-dps">${d.pages.slice(0, 10).map((pg, i) => `<button type="button" class="ct-dpt${i === pi ? ' on' : ''}" data-act="ctDpP" data-i="${i}" aria-label="Page ${i + 1}" aria-pressed="${i === pi}">${thumb(pg, ratio, 44, 55)}</button>`).join('')}</div>` : '';
    return `<section class="card ct-dp" aria-label="Design preview">
      <div class="ct-dph"><b>Design</b>${n > 1 ? `<span class="xs-t muted">${pi + 1} / ${n}</span>` : ''}<span class="grow"></span><a class="btn ghost sm" href="#/editor/${esc(d.id)}" title="Open in Studio">${ic('ext', 14)}Open</a></div>
      ${tabs}<a class="ct-dpimg" href="#/editor/${esc(d.id)}" title="Open “${esc(d.name || 'Design')}” in Studio">${thumb(d.pages[pi], ratio, 268, 335)}</a>${strip}
      <p class="ct-dpn xs-t muted">${esc(d.name || 'Untitled design')}</p></section>`;
  }
  ACT.ctDpV = (a) => { DP.id = a.dataset.id; DP.pi = 0; railRefresh(); };
  ACT.ctDpP = (a) => { DP.pi = +a.dataset.i || 0; railRefresh(); };
  ctx.ct.onMount(railPaint);
  ctx.ct.onMount((el) => {
    if (!P.focusMsg) return; P.focusMsg = false;
    setTimeout(() => { const n = el.isConnected && el.querySelector('[data-ctf="brief.message"]'); if (n && !n.readOnly) n.focus({ preventScroll: true }); }, 0);
  });
  /** the content is the one open in the modal */
  const isOpen = (id) => { const el = pageEl(); return !!el && el.dataset.cid === id; };

  /** Runs one Fix / Suggest request on the open content; `got` runs only if that content is still open */
  async function ask(key, body, got) {
    const c = ctx.ct.current(); if (!c || !aiOn(c) || aiBusy(c)) return;
    const cid = c.id; AIG.set(cid, key); railRefresh();
    try {
      const r = await api('/ai/social-content', { method: 'POST', body });
      if (isOpen(cid)) got(r);
    } catch (e) { toast(aiError(e)); }
    finally { AIG.delete(cid); railRefresh(); }
  }
  /** Writes a field through ctx.ct.setField (autosave, page update) with "<msg> · Undo" */
  function put(field, text, msg) {
    const path = AI_FIELDS[field] || Q_FIELDS[field], prev = ctx.ct.get(path), cid = (ctx.ct.current() || {}).id;
    const ok = ctx.ct.setField(path, text, () => undoToast(msg, () => { const c = ctx.ct.current(); if (c && c.id === cid) ctx.ct.setField(path, prev); }));
    if (!ok) toast('View only');
  }
  /** Fix / Suggest: asks to leave Approved first, then one request; the first suggestion goes into the field */
  function askFirst(c, key, body, field, msg) {
    unlock(c, () => ask(key, body, (r) => {
      const L = cleanSuggestions(r); if (!L.length) return toast('The AI returned nothing. Try again.');
      put(field, L[0], msg);
    }));
  }
  /** Fix on a formula check: the improve / questions request on the check's field with the failing reason as the note */
  ACT.ctChkFix = (a) => {
    const c = ctx.ct.current(); if (!c || !aiOn(c) || aiBusy(c)) return;
    const x = checksOf(c).checks.find((y) => y.id === a.dataset.k), q = x && fixRequest(x, c, brand()); if (!q) return;
    askFirst(c, 'f:' + q.field, q.body, q.field, `${AI_FIELD_LABEL[q.field]} fixed`);
  };
  /** ✦ Suggest on the cover / closing question: a question of the chosen hook type goes into the field */
  ACT.ctQSug = (a) => {
    const c = ctx.ct.current(), w = a.dataset.f, f = (c && c.formula) || {}; if (!c || !aiOn(c) || aiBusy(c)) return;
    const body = questionsRequest(c, brand(), w, w === 'cover' ? f.coverType : f.closeType); if (!body) return;
    const field = w === 'cover' ? 'coverQ' : 'closeQ';
    askFirst(c, 'q:' + w, body, field, `${AI_FIELD_LABEL[field]} suggested`);
  };

  /** ✦ Generate / ↻ Regenerate (the Copy header): never folds the section; approved content asks to go back to Writing first */
  ACT.ctGen = (a, e) => {
    if (e) e.preventDefault();
    const c = cur(a); if (!c || !aiOn(c) || aiBusy(c)) return;
    if (!String((c.brief || {}).message || '').trim()) {
      toast('Write the key message first');
      const n = document.querySelector('[data-ctf="brief.message"]'); if (n && !n.readOnly) n.focus();
      return;
    }
    unlock(c, () => generate(c.id));
  };
  /**
   * One 'draft' call replaces the hook, body, CTA, caption (and a carousel's slides) and fills an empty brief; the
   * fields stay read-only meanwhile. Then it is brought to the Content Formula: the safe fixes (autoFormula), then at
   * most 2 AI fixes (one per field, sequential, first suggestion written; the button says Checking…). The toast gives
   * the score ("Copy generated · Formula 7/7") and its one Undo puts back exactly what was there before Generate.
   */
  /* ---------- the second language: switch, start, translate, remove ---------- */
  ACT.ctLang = (a) => {
    const c = cur(a); if (!c) return; const x = findReal(c.id), l = a.dataset.v, o = otherOfC(c);
    if (aiBusy(c) || TRL.has(c.id)) return;
    flush(); L.cid = c.id; L.lang = l === o && hasLang(x, o) ? o : null; paint(); railRefresh();
  };
  /** Language: English, Arabic or both; dropping a language that has text says so, with Undo */
  ACT.ctLangMode = edit((c, a) => {
    const x = findReal(c.id), v = a.dataset.v; if (!x || TRL.has(x.id) || aiBusy(x) || langMode(x, brand()) === v) return;
    flush(); const m = contentLang(x, brand()), o = otherOf(m), prev = JSON.parse(JSON.stringify(x));
    const lost = v === m ? (langFilled(x, o) ? o : null) : v === o && langFilled(x, o) && !copyEmpty(x, '') ? m : null;
    const n = setLangMode(x, v, brand()); saveRaw(n); if (M.id) calSync(); setSaved('Saved');
    L.cid = x.id; L.lang = null;
    paint(); railRefresh();
    if (lost) undoToast(`${LANG_NAME[lost]} copy removed`, () => { const z = findReal(x.id); if (!z) return; saveRaw({ ...prev, upd: Date.now() }); if (M.id) calSync(); if (isOpen(x.id)) { L.lang = null; paint(); railRefresh(); } });
    else if (v === 'both') toast(`${LANG_NAME[o]} added: switch between the two above the copy`);
  });
  /** Translate with AI (or again): the main copy into the second language; Undo puts back what was there */
  ACT.ctLangTr = edit(async (c) => {
    const id = c.id, o = otherOfC(c); flush();
    const x = findReal(id); if (!x || !aiOn(x) || TRL.has(id) || aiBusy(x)) return;
    const main = { ...x }, prev = x.tr && x.tr[o] ? JSON.parse(JSON.stringify(x.tr[o])) : null;
    if (copyEmpty(main, '') && !(main.slides || []).some((s) => String(s.title || s.body || '').trim())) return toast(`Write the ${LANG_NAME[mainOf(c)]} copy first`);
    TRL.add(id); if (isOpen(id)) paint();
    try {
      const r = await api('/ai/social-content', { method: 'POST', body: translateRequest(main, brand(), o) });
      const y = findReal(id); if (!y) return toast('This content was deleted');
      if (!r || !r.translation) return toast('The AI returned no translation. Try again.');
      saveRaw(applyTranslation(y, o, r.translation)); if (M.id) calSync(); setSaved('Saved');
      L.cid = id; L.lang = o; P.open.copy = true;
      undoToast(prev ? `${LANG_NAME[o]} updated from ${LANG_NAME[mainOf(c)]}` : `Translated to ${LANG_NAME[o]}: check it before you send`, () => {
        const z = findReal(id); if (!z) return;
        const tr = { ...(z.tr || {}) }; if (prev) tr[o] = prev; else delete tr[o];
        saveRaw({ ...z, tr }); if (M.id) calSync(); if (!prev && L.cid === id) L.lang = null; if (isOpen(id)) { paint(); railRefresh(); }
      });
    } catch (err) { toast(aiError(err)); }
    finally { TRL.delete(id); if (isOpen(id)) { paint(); railRefresh(); } }
  });
  ACT.ctLangOk = edit((c) => { const x = findReal(c.id), o = otherOfC(c); if (!x) return; flush(); saveRaw(markCurrent(x, o)); setSaved('Saved'); paint(); });

  async function generate(id) {
    flush(); const c = find(id); if (!c || !aiOn(c) || locked(c) || aiBusy(c)) return;
    const regen = !copyEmpty(c, (brand() || {}).cta);
    AIG.set(id, 'gen'); P.open.copy = true; if (isOpen(id)) paint();
    let done = null;
    try {
      const r = await api('/ai/social-content', { method: 'POST', body: draftRequest(c, brand()) });
      flush(); const x = find(id); if (!x) return toast('This content was deleted');
      const snap = copySnapshot(x), n = applyGenerated(x, r && r.draft);
      if (!n) return toast('The AI returned no copy. Try again.');
      if ((n.brief || {}).format === 'carousel' && (n.slides || []).length) P.open.slides = true;
      saveContent(autoFormula(n).content); setSaved('Saved');
      done = () => { const z = find(id); if (z) undoToast(formulaToast(regen, checksOf(z)), () => {
        const y = find(id); if (!y) return;
        if (!canEdit(y)) return toast(role() === 'viewer' ? 'View only' : 'In review: only an Owner can change it now');
        const back = (z) => { flush(); saveContent(restoreCopy(find(z.id) || z, snap)); if (isOpen(id)) paint(); };
        locked(y) ? unlock(y, () => { const z = find(id); z && back(z); }) : back(y);
      }); };
      // the fix pass: at most 2 AI calls, one per field, on what still fails or warns
      AIG.set(id, 'chk'); if (isOpen(id)) paint();
      const tried = new Set();
      for (let i = 0; i < 2; i++) {
        const y = find(id); if (!y || !aiOn(y) || locked(y)) break;
        const k = nextFix(checksOf(y), tried); if (!k) break;
        tried.add(k.fix);
        const q = fixRequest(k, y, brand()); if (!q) continue;
        let t = '';
        try { t = cleanSuggestions(await api('/ai/social-content', { method: 'POST', body: q.body }))[0] || ''; } catch (e) { break; }
        const z = find(id); if (!z) break;
        if (t) { saveContent(autoFormula(applyFix(z, q.field, t)).content); if (isOpen(id)) paint(); }
      }
    } catch (err) { toast(aiError(err)); }
    finally { AIG.delete(id); if (isOpen(id)) paint(); if (done) done(); }
  }

  /**
   * Draft it (calendar card menu, Draft all in the Ideas panel): one AI call fills the empty brief, copy and (carousel)
   * slides of an Idea and moves it to Writing. Resolves { ok } or { ok: false, error }; the content is read again after
   * the answer, so what was typed meanwhile stays.
   */
  async function draftContent(id) {
    if (D.has(id)) return { ok: false, error: 'Already drafting this one' };
    flush(); const c = find(id);
    if (!c) return { ok: false, error: 'This content was deleted' };
    if (!canDraft(c)) return { ok: false, error: persist.readOnly || role() === 'viewer' ? 'View only' : 'Only ideas can be drafted' };
    if (AIG.has(id)) return { ok: false, error: 'The AI is already writing this one' };
    const body = draftRequest(c, brand());
    D.add(id); if (isOpen(id)) paint();
    try {
      const r = await api('/ai/social-content', { method: 'POST', body });
      const d = r && r.draft; if (!d || typeof d !== 'object') return { ok: false, error: 'The AI returned no draft. Try again.' };
      flush(); const x = find(id);
      if (!x) return { ok: false, error: 'This content was deleted' };
      saveContent(applyDraft(x, d)); return { ok: true };
    } catch (e) { return { ok: false, error: aiError(e) };
    } finally { D.delete(id); if (isOpen(id)) paint(); }
  }
  STV.draft = draftContent;
  ACT.ctDraft = async (a) => {
    const id = a.dataset.cid, r = await draftContent(id);
    if (r.ok) { toast('Drafted. Check it and make it yours.'); if (onCal() && !pageEl()) rerender(); } else toast(r.error);
  };

  /* ============================================================
     The content modal (#/content?content=:id): from the calendar, a card opens the content page in a dialog over it,
     like a Planner task. It is page() itself (same editor, autosave, rail, locks), with Close in
     the header. Esc, the X or a click on the backdrop closes it (Back too: opening adds a history entry); focus goes
     back to the card. Saves repaint the calendar behind it. #/content/:id redirects here: there is no full page any more.
     ============================================================ */
  const M = { id: null, bg: null, pushed: false, from: null, down: false };
  const onCal = () => /^#\/content\/?$/.test(location.hash.split('?')[0]);
  const qid = () => (onCal() ? new URLSearchParams(location.hash.split('?')[1] || '').get('content') : null);
  /** Repaints the calendar under the modal (in place: no route, the scroll and the top bar stay) */
  function calPaint() { const v = document.querySelector('#view > .page'); if (v && onCal() && v.querySelector('.ct-pl7, .ct-tool')) v.innerHTML = PAGES.content.view(); }
  let calT = 0;
  /* An async repaint (proposals loaded, a change from strategy-ui, a save in the modal) waits while the search has focus
     or a dropdown, menu or popover is open, and runs once that closes */
  let calDeferred = false;
  const calBusy = () => { const a = document.activeElement; return !!((a && a.id === 'ctQ') || menu || document.querySelector('.ct-tool .ddm:not([hidden]), .st-pop')); };
  function calSync() { clearTimeout(calT); calT = setTimeout(() => { if (calBusy()) calDeferred = true; else { calDeferred = false; calPaint(); } }, 60); }
  const calResume = () => { if (calDeferred) setTimeout(() => { if (calDeferred && !calBusy()) { calDeferred = false; calPaint(); } }, 0); };
  document.addEventListener('focusout', calResume); document.addEventListener('click', calResume);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') calResume(); });
  /** Opens content in the modal from the calendar; `el` is what was clicked (focus goes back to it on close) */
  function openItem(id, el) {
    M.from = { cid: id, side: !!(el && el.closest && el.closest('[data-ctside]')) };
    if (qid() === id) return syncModal();
    location.hash = '#/content?content=' + encodeURIComponent(id); // the hash updates at once; hashchange comes later
    syncModal(); M.pushed = true;
  }
  /** Makes the modal match the URL */
  function syncModal() {
    if (M.id && !(M.bg && M.bg.isConnected)) closeModal({ nav: false }); // removed by a brand switch
    const id = qid();
    if (M.id && M.id !== id) closeModal({ nav: false, keepFocus: !!id });
    if (id && !M.id) openModal(id);
  }
  function openModal(id) {
    flush(); M.id = id; P.id = null;
    const c = find(id), bg = document.createElement('div'); bg.className = 'modal-bg ct-mbg';
    bg.innerHTML = `<div class="modal ct-modal" role="dialog" aria-modal="true" tabindex="-1" aria-label="${esc((c && c.title) || 'Content')}">${page(id)}</div>`;
    bg.addEventListener('mousedown', (e) => { M.down = e.target === bg; });
    bg.addEventListener('click', (e) => {
      if (e.target.closest('[data-ct-close]') || (e.target === bg && M.down)) closeModal();
    });
    document.getElementById('modal-root').append(bg); M.bg = bg;
    document.body.classList.add('ct-mopen');
    mounted(pageEl());
    bg.querySelector('.ct-modal').focus({ preventScroll: true });
  }
  /** Closes the modal (saving first). nav: also takes ?content= off the URL (Back when the modal added the entry) */
  function closeModal({ nav = true, keepFocus = false } = {}) {
    if (!M.id) return;
    flush(); clearTimeout(calT);
    M.id = null; P.id = null; if (M.bg) M.bg.remove(); M.bg = null;
    document.body.classList.remove('ct-mopen');
    if (nav && qid()) { if (M.pushed) history.back(); else location.replace('#/content'); }
    M.pushed = false;
    if (!onCal()) return;
    calPaint();
    if (keepFocus || !M.from) return;
    const { cid, side } = M.from; M.from = null;
    const sel = `[data-act="ctOpen"][data-cid="${CSS.escape(cid)}"]`;
    const el = document.querySelector((side ? '[data-ctside] ' : '.ct-cal ') + sel) || document.querySelector(sel);
    if (el) el.focus({ preventScroll: false });
  }
  addEventListener('hashchange', () => { if (M.id && !onCal()) closeModal({ nav: false }); });
  /* Esc closes it and Tab stays inside it, unless a confirm opened on top of it */
  document.addEventListener('keydown', (e) => {
    if (!M.id || !M.bg || e.defaultPrevented) return;
    const root = document.getElementById('modal-root'); if (root && root.lastElementChild !== M.bg) return;
    if (e.key === 'Escape') {
      const dd = M.bg.querySelector('.ddm:not([hidden])'); if (dd) return;
      e.preventDefault(); closeModal();
    } else if (e.key === 'Tab') {
      const L = [...M.bg.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])')].filter((x) => x.offsetParent !== null);
      if (!L.length) return;
      const first = L[0], last = L[L.length - 1], a = document.activeElement;
      if (e.shiftKey && (a === first || !M.bg.contains(a) || a === M.bg.querySelector('.ct-modal'))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (a === last || !M.bg.contains(a))) { e.preventDefault(); first.focus(); }
    }
  });

  PAGES.content = {
    t: 'Content', s: 'Plan and write posts before you design them',
    actions: () => (persist.readOnly || location.hash.split('/')[2] ? '' : `<button class="btn primary" data-act="ctNew">${ic('plus')}New content</button>`),
    view: (arg) => {
      if (STV.onRoute) STV.onRoute(); // the sidebar's count of ideas waiting, and the ideas themselves
      if (!arg) { setTimeout(syncModal); return calendar(); }
      if (arg === 'strategy') { location.replace('#/content'); return ''; } // the old Strategy page (bell links, bookmarks): the calendar has it all
      location.replace('#/content?content=' + encodeURIComponent(decodeURIComponent(arg))); return ''; // old page links (bookmarks, bell, Studio): the modal over the calendar
    },
    /** only ?content= changed: open, switch or close the modal; the calendar stays as it is */
    query: () => syncModal(),
  };

  /* New content (top bar), or planned on a day (calendar: data-date) */
  ACT.ctNew = (a) => {
    if (persist.readOnly || role() === 'viewer') return toast('View only: ask an admin or editor to add content');
    let c = newContent({ title: 'Untitled content', by: user.name, brand: brand() });
    const d = a && a.dataset && a.dataset.date; if (past(d)) return toast(pastMsg);
    if (d) { try { c = planDate(c, d); } catch (err) { /* a bad day: unplanned */ } }
    if (bothByDefault((S.set || {}).exLang)) c = setLangMode({ ...c, lang: mainLang(brand()) }, 'both', brand()); // Settings → Languages: English + Arabic
    saveContent(c); onCal() ? openItem(c.id, a) : goto(c.id);
  };
  ACT.ctOpen = (a) => { if (a.dataset.cid) onCal() ? openItem(a.dataset.cid, a) : goto(a.dataset.cid); };
  /** radar-ui made a post from an event: open it like a card would (the modal on the calendar) */
  STV.openContent = (id, el) => { onCal() ? openItem(id, el) : goto(id); };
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
  /* ============================================================
     Seasonal posts: occasions (occasions.js) shown on the calendar days, and a dialog that plans posts for the ones
     to come: pick the groups (saved on the brand), the period and the occasions; each becomes planned content on its
     day (once per occasion). With "Draft with AI", the hook and caption come from POST /ai/social-content and the post
     starts in Writing; without (or if the AI fails), it is an Idea with the brief filled, ready for the AI rail.
     ============================================================ */
  const occById = (id) => { const at = String(id).split('@')[1]; return at ? occasionsIn(at, at, OCCASION_GROUPS.map(([k]) => k), { fintech: isFintech(brand()) }).find((o) => o.id === id) : null; };
  const seasonal = (o) => seasonalContent(newContent({ title: o.name, by: user.name, brand: brand() }), o, brand());
  ACT.ctOcc = (a) => {
    if (!canPlan()) return toast('View only');
    const o = occById(a.dataset.oid); if (!o) return;
    if (past(o.date)) return toast(pastMsg);
    if (hasOccasion(list(), o)) return toast('Already planned');
    const c = seasonal(o); saveContent(c); openItem(c.id, a);
  };
  /** Drafts hook and caption for a seasonal post; throws when the AI can't answer */
  async function draftSeasonal(c) {
    const h = cleanSuggestions(await api('/ai/social-content', { method: 'POST', body: aiRequest('hooks', c, brand()) }));
    if (h[0]) c.copy = { ...c.copy, hook: h[0] };
    const cap = cleanSuggestions(await api('/ai/social-content', { method: 'POST', body: aiRequest('caption', c, brand()) }));
    if (cap[0]) c.copy = { ...c.copy, caption: cap[0] };
    if (h[0]) c.status = 'Writing';
  }
  ACT.ctSeasons = () => {
    if (!canPlan()) return toast('View only');
    const st = { months: 3, groups: brandGroups(brand()), off: new Set(), ai: true, busy: false };
    const today = iso(new Date());
    const until = () => { const d = new Date(); d.setMonth(d.getMonth() + st.months); return iso(d); };
    const items = () => occasionsIn(today, until(), st.groups, { fintech: isFintech(brand()) });
    const free = () => items().filter((o) => !hasOccasion(list(), o));
    const picked = () => free().filter((o) => !st.off.has(o.id));
    const gName = (g) => (OCCASION_GROUPS.find(([k]) => k === g) || [, g])[1];
    function listHTML() {
      const L = items();
      if (!st.groups.length) return '<p class="sm-t muted ct-sz-empty">Pick at least one group of occasions.</p>';
      if (!L.length) return '<p class="sm-t muted ct-sz-empty">No occasions in this period. Try a longer period or another group.</p>';
      let last = '', out = '';
      L.forEach((o) => {
        const mo = fmt(dparse(o.date), { month: 'long', year: 'numeric' });
        if (mo !== last) { last = mo; out += `<div class="ct-sz-mo">${esc(mo)}</div>`; }
        const done = hasOccasion(list(), o), on = !done && !st.off.has(o.id);
        out += `<label class="ct-sz-row ${done ? 'done' : ''}" title="${esc(done ? 'Already in the calendar' : o.angle || '')}">
          <span class="ct-sz-d"><b>${fmt(dparse(o.date), { day: 'numeric' })}</b><small>${fmt(dparse(o.date), { weekday: 'short' })}</small></span>
          <span class="grow ct-sz-n">${esc(o.name)}${o.lunar ? '<i title="The date may move by a day">≈</i>' : ''}</span>
          <span class="ct-sz-g">${esc(gName(o.group))}</span>
          ${done ? `<span class="ct-sz-done">${ic('check', 13)}Planned</span>` : `<input type="checkbox" data-sz-o="${esc(o.id)}" ${on ? 'checked' : ''} aria-label="${esc(o.name)}">`}</label>`;
      });
      return out;
    }
    const n = () => picked().length;
    const goLabel = () => (n() ? `Plan ${n()} post${n() > 1 ? 's' : ''}` : 'Plan posts');
    const body = () => { const sg = suggestGroups(brand()), same = sg.length === st.groups.length && sg.every((g) => st.groups.includes(g)), f = free().length, all = f && n() === f;
      return `<div class="ct-sz-top">
        <div class="chips" role="group" aria-label="Occasion groups">${OCCASION_GROUPS.map(([k, l]) => `<button type="button" class="chip ${st.groups.includes(k) ? 'on' : ''}" data-sz-g="${k}" aria-pressed="${st.groups.includes(k)}">${esc(l)}</button>`).join('')}${same ? '' : `<button type="button" class="ct-sz-use" data-sz-sug title="Suggested for ${esc((brand() || {}).name || 'your brand')}: ${sg.map(gName).map(esc).join(', ')}">${ic('wand', 14)}Suggested</button>`}</div>
        <div class="seg" role="group" aria-label="Period">${[[1, '1 month'], [3, '3 months'], [6, '6 months']].map(([m, l]) => `<button type="button" class="${st.months === m ? 'on' : ''}" data-sz-m="${m}" aria-pressed="${st.months === m}">${l}</button>`).join('')}</div></div>
      <div class="ct-sz-list">${f ? `<div class="ct-sz-bar"><span aria-live="polite">${n()} selected</span><button type="button" data-sz-all="${all ? 0 : 1}">${all ? 'Clear' : 'Select all'}</button></div>` : ''}${listHTML()}</div>`; };
    modal(`<div class="mh"><h2>Seasonal posts</h2><button class="btn ghost icon sm" data-close aria-label="Close">${ic('x')}</button></div>
      <div class="mb ct-sz" data-sz>${body()}</div>
      <div class="mf"><label class="ct-sz-ai grow" title="Hook and caption in ${esc((brand() || {}).lang || 'English')}, in your brand voice. You review each post before it goes to Studio."><input type="checkbox" data-sz-ai ${st.ai ? 'checked' : ''}><span>Draft with AI</span></label><button class="btn secondary" data-close>Cancel</button><button class="btn primary" data-sz-go ${n() ? '' : 'disabled'}>${goLabel()}</button></div>`, {
      onMount: (bg, close) => {
        bg.querySelector('.modal').classList.add('ct-sz-modal');
        const box = bg.querySelector('[data-sz]'), go = bg.querySelector('[data-sz-go]');
        const sync = () => { go.disabled = st.busy || !n(); if (!st.busy) go.textContent = goLabel(); const b = box.querySelector('.ct-sz-bar span'); if (b) b.textContent = `${n()} selected`; const t = box.querySelector('[data-sz-all]'), all = free().length && n() === free().length; if (t) { t.dataset.szAll = all ? '0' : '1'; t.textContent = all ? 'Clear' : 'Select all'; } };
        const redraw = () => { const y = box.querySelector('.ct-sz-list') ? box.querySelector('.ct-sz-list').scrollTop : 0; box.innerHTML = body(); const l = box.querySelector('.ct-sz-list'); if (l) l.scrollTop = y; sync(); };
        box.addEventListener('click', (e) => {
          if (st.busy) return;
          const g = e.target.closest('[data-sz-g]'), m = e.target.closest('[data-sz-m]'), all = e.target.closest('[data-sz-all]');
          if (g) {
            const k = g.dataset.szG; st.groups = st.groups.includes(k) ? st.groups.filter((x) => x !== k) : OCCASION_GROUPS.map(([x]) => x).filter((x) => x === k || st.groups.includes(x));
            const b = brand(); if (b) { b.seasons = st.groups.slice(); saveAll(); rerenderSoon(); }
            return redraw();
          }
          if (e.target.closest('[data-sz-sug]')) { st.groups = suggestGroups(brand()); const b = brand(); if (b) { b.seasons = st.groups.slice(); saveAll(); rerenderSoon(); } return redraw(); }
          if (m) { st.months = +m.dataset.szM; return redraw(); }
          if (all) { if (all.dataset.szAll === '1') st.off.clear(); else free().forEach((o) => st.off.add(o.id)); return redraw(); }
        });
        box.addEventListener('change', (e) => {
          const t = e.target;
          if (t.dataset.szO) { t.checked ? st.off.delete(t.dataset.szO) : st.off.add(t.dataset.szO); sync(); }
        });
        bg.querySelector('[data-sz-ai]').addEventListener('change', (e) => { st.ai = e.target.checked; });
        go.addEventListener('click', async () => {
          const todo = picked(); if (st.busy || !todo.length) return;
          st.busy = true; go.disabled = true; bg.querySelectorAll('[data-sz] input,[data-sz] button,[data-sz-ai]').forEach((x) => { x.disabled = true; });
          let ai = st.ai, aiFail = '', made = 0;
          for (const o of todo) {
            if (!bg.isConnected) break; // closed: what was made stays
            if (hasOccasion(list(), o)) continue;
            const c = seasonal(o);
            if (ai) {
              go.innerHTML = `<i class="spin"></i>Drafting ${made + 1} of ${todo.length}…`;
              try { await draftSeasonal(c); } catch (err) { ai = false; aiFail = aiError(err); }
            }
            saveRaw(c); made++;
          }
          close(); rerender();
          toast(`${made} seasonal post${made === 1 ? '' : 's'} planned${aiFail ? `. AI drafting stopped: ${aiFail}` : ''}`);
        });
      },
    });
  };
  let rsT = 0; const rerenderSoon = () => { clearTimeout(rsT); rsT = setTimeout(rerender, 0); };

  /* ============================================================
     Remove content from the calendar: a right-click (or the ⋯ button, the context-menu key or Shift+F10) on a card
     opens a small menu: Open, Remove from calendar (clears the date; it goes back to Unplanned) and Delete. Delete
     (also the Delete key on a focused card and the trash in the modal) removes it at once with an Undo toast; the
     design already sent to Studio stays. Viewers get no menu; In review content can only be deleted by an Owner.
     ============================================================ */
  const undoToast = (msg, undo, action = 'Undo') => {
    document.querySelectorAll('.toast.tu').forEach((x) => x.remove());
    const t = document.createElement('div'); t.className = 'toast tu'; t.setAttribute('role', 'status');
    t.innerHTML = ic('check', 16) + '<span>' + esc(msg) + '</span><button type="button">' + esc(action) + '</button>'; document.body.append(t);
    const x = setTimeout(() => t.remove(), action === 'Undo' ? 7000 : 12000);
    t.querySelector('button').addEventListener('click', () => { clearTimeout(x); t.remove(); undo(); });
  };
  STV.undoToast = undoToast;
  function deleteContent(id) {
    const c = find(id); if (!c) return;
    if (!canPlan()) return toast('View only');
    if (!canEdit(c)) return toast('In review: only an Owner can delete it');
    if (M.id === id) closeModal();
    const arr = S.contents, i = arr.findIndex((x) => x.id === id); if (i < 0) return;
    const [gone] = arr.splice(i, 1); saveAll(); rerender();
    undoToast(`“${gone.title || 'Untitled content'}” deleted`, () => {
      if (find(gone.id)) return;
      S.contents.splice(Math.min(i, S.contents.length), 0, gone); saveAll(); rerender(); toast('Restored');
    });
  }
  function unplanContent(id) {
    const c = find(id); if (!c || !validDate(c.date)) return;
    if (!canPlan()) return toast('View only');
    const prev = c.date; let n; try { n = planDate(c, null); } catch (e) { return; }
    saveContent(n); rerender();
    undoToast('Moved to Unplanned', () => { const x = find(id); if (!x) return; try { saveContent(planDate(x, prev)); rerender(); } catch (e) { /* the day is gone */ } });
  }
  ACT.ctDelete = (a) => deleteContent(a.dataset.cid);
  /* the card menu */
  let menu = null;
  function closeMenu(focusBack) { if (!menu) return; const { el, from } = menu; menu = null; el.remove(); if (focusBack && from && from.isConnected) from.focus(); }
  /** A small menu at (x, y) for `from` (focus goes back to it on Esc); onPick(button) runs after it closes */
  function menuAt(from, x, y, html, label, onPick) {
    closeMenu(false);
    const el = document.createElement('div'); el.className = 'ct-menu'; el.setAttribute('role', 'menu'); el.setAttribute('aria-label', label);
    el.innerHTML = html;
    document.body.append(el);
    const r = el.getBoundingClientRect(), vw = win.innerWidth, vh = win.innerHeight;
    el.style.left = Math.max(8, Math.min(x, vw - r.width - 8)) + 'px'; el.style.top = Math.max(8, Math.min(y, vh - r.height - 8)) + 'px';
    menu = { el, from };
    el.addEventListener('click', (e) => { const b = e.target.closest('[data-m]'); if (!b) return; closeMenu(false); onPick(b); });
    el.addEventListener('keydown', (e) => {
      const bs = [...el.querySelectorAll('[data-m]')], j = bs.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); bs[(j + 1) % bs.length].focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); bs[(j - 1 + bs.length) % bs.length].focus(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(true); }
      else if (e.key === 'Tab') closeMenu(false);
    });
    el.querySelector('[data-m]').focus();
  }
  const mItem = (k, l, i, cls = '', extra = '') => `<button type="button" role="menuitem" data-m="${k}" class="${cls}"${extra}>${ic(i, 15)}<span>${l}</span></button>`;
  function openMenu(card, x, y) {
    const c = find(card.dataset.cid); if (!c || !canPlan()) return closeMenu(false);
    const items = [['open', 'Open', 'ext'], ...(canDraft(c) ? [['draft', 'Draft it', 'wand']] : []), ...(validDate(c.date) ? [['unplan', 'Remove from calendar', 'cal']] : []), ...(canEdit(c) ? [['delete', 'Delete', 'trash']] : [])];
    menuAt(card, x, y, items.map(([k, l, i]) => `${k === 'delete' ? '<div class="ct-menu-sep" role="separator"></div>' : ''}${mItem(k, l, i, k === 'delete' ? 'danger' : '')}`).join(''), c.title || 'Content', (b) => {
      const id = card.dataset.cid, k = b.dataset.m;
      if (k === 'open') ACT.ctOpen(card); else if (k === 'draft') ACT.ctDraft({ dataset: { cid: id } }); else if (k === 'unplan') unplanContent(id); else if (k === 'delete') deleteContent(id);
    });
  }
  /* A ghost tile (pending proposal): opens the idea popover (strategy-ui); viewers see it without the buttons */
  ACT.ctGhost = (a, e) => {
    e && e.stopPropagation && e.stopPropagation();
    const tile = a.closest('[data-pid].st-ghost') || a, p = GH.get(tile.dataset.pid);
    if (p && STV.openIdea) STV.openIdea(tile, p);
  };
  /* An open slot: pick a pending proposal (approves it on this day), suggest one for the day (AI), or new content */
  ACT.ctSlot = (a, e) => {
    e && e.stopPropagation && e.stopPropagation();
    const k = a.dataset.date; if (!canPlan() || !validDate(k) || past(k)) return;
    if (menu && menu.from === a) return closeMenu(true);
    const dist = (p) => Math.abs(dparse(p.date) - dparse(k));
    const picks = [...GH.values()].filter((p) => p.date !== k && !ghostBusy(p)).sort((x, y) => dist(x) - dist(y) || x.date.localeCompare(y.date)).slice(0, 5);
    const pickHtml = picks.length
      ? picks.map((p) => `<button type="button" role="menuitem" data-m="pick" data-pid="${esc(p.id)}" class="ct-mpick" style="--pc:${plColor(p.pillar) || 'var(--text-3)'}"><i class="pdot" aria-hidden="true"></i><span class="grow">${esc(p.title || 'Untitled idea')}</span><small>${esc(dlabel(p.date))}</small></button>`).join('')
      : '<p class="ct-mnote">No pending proposals in view</p>';
    const r = a.getBoundingClientRect();
    menuAt(a, r.left, r.bottom + 4,
      `<div class="pdd-h">Pick a pending proposal</div>${pickHtml}${picks.length ? `<p class="ct-mnote">Approves it on ${esc(dlabel(k))}</p>` : ''}<div class="ct-menu-sep" role="separator"></div>${mItem('suggest', 'Suggest for this day', 'wand')}${mItem('new', 'New content', 'plus')}`,
      `Open slot on ${dlabel(k)}`, (b) => {
        if (b.dataset.m === 'pick') { const p = GH.get(b.dataset.pid); if (p && STV.approve) STV.approve(p, { date: k }); }
        else if (b.dataset.m === 'suggest') suggestFor(k);
        else ACT.ctNew({ dataset: { date: k } });
      });
  };
  async function suggestFor(k) {
    if (!STV.suggest || C.suggesting) return;
    C.suggesting = k; calSync();
    try { const p = await STV.suggest(k); toast(`Suggested for ${dlabel(k)}: “${(p && p.title) || 'a new idea'}”`); }
    catch (err) { toast(aiError(err)); }
    C.suggesting = null; calSync();
  }
  /** strategy-ui says a brand's proposals changed: patch the ranges fetched here (p: the one the server sent back), repaint */
  STV.changed = (bid, p) => {
    if (p && p.id) (PR.get(bid) || new Map()).forEach((e, k) => {
      if (!e.list) return;
      const [lo, hi] = k.split('|'), i = e.list.findIndex((x) => x.id === p.id);
      if (i >= 0) e.list[i] = p; else if ((p.status || 'pending') === 'pending' && p.date >= lo && p.date <= hi) e.list.push(p);
    });
    if ((brand() || {}).id === bid) calSync();
  };
  const cardOfEl = (t) => t && t.closest && t.closest('.ct-cal [data-act="ctOpen"][data-cid], [data-ctside] [data-act="ctOpen"][data-cid], .ct-l7r[data-cid]');
  document.addEventListener('contextmenu', (e) => {
    const card = cardOfEl(e.target); if (!card || !onCal() || !canPlan()) return;
    e.preventDefault(); openMenu(card, e.clientX, e.clientY);
  });
  ACT.ctMenu = (a, e) => {
    e && e.stopPropagation && e.stopPropagation();
    const card = a.closest('[data-cid][data-act="ctOpen"]'); if (!card) return;
    if (menu && menu.from === card) return closeMenu(true);
    const r = a.getBoundingClientRect(); openMenu(card, r.left, r.bottom + 4);
  };
  document.addEventListener('pointerdown', (e) => { if (menu && !menu.el.contains(e.target) && !(e.target.closest && e.target.closest('[data-act="ctMenu"],[data-act="ctGhost"],[data-act="ctSlot"]'))) closeMenu(false); }, true);
  addEventListener('hashchange', () => closeMenu(false)); addEventListener('scroll', () => closeMenu(false), true);
  document.addEventListener('keydown', (e) => { // on a focused card: Delete removes it, the menu key or Shift+F10 opens the menu
    const t = e.target; if (!t || !t.matches || !t.matches('[data-act="ctOpen"][data-cid]') || !onCal() || !canPlan()) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteContent(t.dataset.cid); }
    else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); const r = t.getBoundingClientRect(); openMenu(t, r.left + 8, r.bottom + 4); }
  });

  /* ---------- calendar actions ---------- */
  ACT.ctNav = (a) => {
    const n = +a.dataset.n;
    if (C.view === 'month') C.mo = n === 0 ? new Date() : new Date(C.mo.getFullYear(), C.mo.getMonth() + n, 1);
    else if (C.view === 'week') { C.ws = n === 0 ? monday(new Date()) : addD(C.ws || monday(new Date()), 7 * n); if (n === 0) C.focus = iso(new Date()); }
    else return;
    rerender();
  };
  ACT.ctView = (a) => {
    const v = a.dataset.v; if (!['month', 'week', 'list'].includes(v)) return;
    if (v === 'month' && C.view === 'week' && C.ws) C.mo = addD(C.ws, 3);
    if (v === 'week' && C.view === 'month') { const n = new Date(); C.ws = C.mo.getMonth() === n.getMonth() && C.mo.getFullYear() === n.getFullYear() ? monday(n) : monday(new Date(C.mo.getFullYear(), C.mo.getMonth(), 1)); }
    C.view = v; rerender();
  };
  ACT.ctDay = (a) => { C.view = 'week'; C.ws = monday(dparse(a.dataset.date)); C.focus = a.dataset.date; rerender(); };
  ACT.ctFocus = (a) => { C.focus = a.dataset.date; rerender(); };
  ACT.ctfSt = (a) => { const v = a.dataset.v; if (v === 'All') C.st = null; else if (STATUSES.includes(v)) { const s = new Set(C.st || []); s.has(v) ? s.delete(v) : s.add(v); C.st = s.size ? s : null; } C.openDd = 'flt'; rerender(); };
  ACT.ctfPl = (a) => { const v = a.dataset.v; if (v === 'All') C.pl = null; else if (RS.pillars.some((p) => p.id === v)) { const s = new Set(C.pl || []); s.has(v) ? s.delete(v) : s.add(v); C.pl = s.size ? s : null; } C.openDd = 'flt'; rerender(); };
  ACT.ctfGh = () => { C.ghosts = !C.ghosts; C.openDd = 'flt'; rerender(); };
  ACT.ctfEv = (a) => { if (STV.radar) STV.radar.setMode(a.dataset.v); C.openDd = 'flt'; rerender(); }; // events: all, big only or off (remembered per viewer)
  ACT.ctfReset = () => { C.st = null; C.pl = null; C.ghosts = true; if (STV.radar) STV.radar.setMode('all'); rerender(); };
  ACT.ctSide = () => { C.side = !C.side; rerender(); };

  document.addEventListener('input', (e) => {
    if (e.target.id !== 'ctQ') return;
    C.q = e.target.value; const p = e.target.selectionStart; rerender();
    const n = document.getElementById('ctQ'); if (n) { n.focus(); n.setSelectionRange(p, p); }
  });
  document.addEventListener('keydown', (e) => { // Enter or Space on a focused card opens it; on an empty month day, plans new content there
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const t = e.target; if (!t || !t.matches) return;
    if (t.matches('[data-act="ctOpen"][data-cid]')) { e.preventDefault(); ACT.ctOpen(t); }
    else if (t.matches('.cal-post[data-act="ctGhost"]')) { e.preventDefault(); ACT.ctGhost(t); } // list rows: engine.js clicks .l7r on Enter
    else if (t.matches('[data-act="stIdea"]') && ACT.stIdea) { e.preventDefault(); ACT.stIdea(t); } // an Ideas row
    else if (t.matches('[data-act="ctNew"][data-ctday][role="button"]')) { e.preventDefault(); ACT.ctNew(t); }
  });

  /* drag a card onto a day to plan it, or onto the Unplanned panel to clear its date (the status never changes here).
     Capture phase, so the Planner's own .day drop handler (engine.js) never sees a content drag. */
  const ctDrag = (e) => !!(e.dataTransfer && [...e.dataTransfer.types].includes('text/content'));
  const target = (e) => e.target.closest && (e.target.closest('[data-ctday]') || e.target.closest('[data-ctside="unplanned"]'));
  const clearOver = (keep) => document.querySelectorAll('[data-ctday].over,[data-ctside].over').forEach((x) => x !== keep && x.classList.remove('over'));
  document.addEventListener('dragstart', (e) => {
    const c = e.target.closest && e.target.closest('[data-ctdrag]'); if (!c || !canPlan()) return;
    e.dataTransfer.setData('text/content', c.dataset.ctdrag); e.dataTransfer.effectAllowed = 'move'; c.classList.add('dragging');
  });
  document.addEventListener('dragend', () => { document.querySelectorAll('[data-ctdrag].dragging').forEach((x) => x.classList.remove('dragging')); clearOver(null); });
  document.addEventListener('dragover', (e) => {
    if (!ctDrag(e)) return; const t = target(e); clearOver(t); if (!t) return;
    if (past(t.dataset.ctday)) { e.stopImmediatePropagation(); e.dataTransfer.dropEffect = 'none'; t.classList.remove('over'); return; } // no drop on a past day
    e.preventDefault(); e.stopImmediatePropagation(); e.dataTransfer.dropEffect = 'move'; t.classList.add('over');
  }, true);
  document.addEventListener('drop', (e) => {
    if (!ctDrag(e)) return; const t = target(e); clearOver(null); if (!t) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!canPlan()) return toast('View only');
    const c = find(e.dataTransfer.getData('text/content')); if (!c) return;
    const to = t.dataset.ctday || null; if ((validDate(c.date) ? c.date : null) === to) return;
    if (past(to)) return toast(pastMsg);
    let n; try { n = planDate(c, to); } catch (err) { return toast('That day can’t be used'); }
    saveContent(n); rerender();
    toast(to ? 'Planned for ' + dlabel(to) : 'Date cleared');
  }, true);
}
