/* ============================================================
   Studio Events radar UI: the events a brand posts around, on the Content calendar. installRadar(ctx) puts STV.radar
   on the shared hooks; content-ui.js draws its chips, day dots, heat tint, List rows, the "Events" filter group and
   the Radar ▾ menu from it, strategy-ui.js the Ideas tab's Up next and Running stories.
   Events are per brand (S.data[brand].events and .stories, synced with the brand through save()); the economic
   calendar's high events (medium too under All) for the brand's markets (a brand with no markets picked gets them only if it is
   a finance brand; GET /social/calendar/events, fetched per visible day,
   in parallel, kept in memory; a failed day just shows none) join them as auto events, stored only once their status
   changes. On Month a day's market events fold into one chip that lists them (Make a post / Skip each); the heat tint
   marks days with an impact-5 event. A click on an event opens it in a modal in the project's style: Make a post (a News content on the prep
   day, then the content modal), Maybe, Skip, and Edit / Delete for stored events. Viewers only look.
   ============================================================ */
import { marketDay, isMarket, IMPACT, CATS, CERT, STATUS, LEAD, WINDOW, imp, countdown, prepInfo, upNext, dayHeat, eventsOnDay, econToEvents, mergeEvents, eventToContent, cleanEvent, cleanStory, storeStatus, removeById, upsert, addDays, shortDay, endOf } from './radar.js';
import { normalizeStrategy } from './strategy-model.js';
import { isFintech } from './occasions.js';

const MODES = [['all', 'All events'], ['big', 'Big only (4–5)'], ['off', 'Off']];

export function installRadar(ctx) {
  const { S, ic, esc, toast, modal, user, brand, saveContent, save, persist, api, STV } = ctx;
  const { document } = ctx.scope;
  const ro = () => !!persist.readOnly || user.role === 'viewer';
  const pad2 = (n) => String(n).padStart(2, '0');
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
  const longDay = (k) => new Date(k + 'T00:00').toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const tz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { return 'UTC'; } };
  const data = () => S.data[(brand() || {}).id] || {};
  const stored = () => (Array.isArray(data().events) ? data().events : []);
  const stories = () => (Array.isArray(data().stories) ? data().stories : []);
  const repaint = () => { if (STV.changed) STV.changed((brand() || {}).id); };
  const setEvents = (L) => { const d = data(); d.events = L; save(); repaint(); };
  const setStories = (L) => { const d = data(); d.stories = L; save(); repaint(); };

  /* ---------- the calendar's filter: All / Big only / Off, remembered per viewer ---------- */
  const MODE_KEY = 'uxb.ctEv.' + String(user._id || user.id || user.email || 'me');
  let mode = (() => { try { const v = localStorage.getItem(MODE_KEY); return MODES.some(([k]) => k === v) ? v : 'big'; } catch (e) { return 'big'; } })(); // new viewers start on Big only
  const setMode = (v) => { if (!MODES.some(([k]) => k === v)) return; mode = v; try { localStorage.setItem(MODE_KEY, v); } catch (e) { /* private mode */ } };

  /* ---------- auto events: the economic calendar, per day and market list ---------- */
  const econ = new Map(); // 'date|countries' → { rows (the feed's), at, loading }: one request per day and half hour, however often the calendar repaints
  /** The brand's markets (Brand kit → Strategy); a brand that never picked any gets the default ones only if it works in finance */
  const markets = () => { const b = brand() || {}, picked = b.strategy && Array.isArray(b.strategy.countries); return picked || isFintech(b) ? normalizeStrategy(b.strategy, b).countries : []; };
  const days = (from, to) => { const out = []; for (let k = from; k <= to && out.length < 120; k = addDays(k, 1)) out.push(k); return out; };
  function ensureEcon(from, to) {
    const cs = markets(); if (!cs.length) return;
    const ck = cs.join(',');
    days(from, to).forEach((date) => {
      const k = date + '|' + ck, e = econ.get(k);
      if (e && (e.loading || Date.now() - e.at < 30 * 60000)) return; // a day is fetched again after half an hour
      const x = { rows: e ? e.rows : null, at: Date.now(), loading: true }; econ.set(k, x);
      api('/social/calendar/events?' + new URLSearchParams({ date, tz: tz(), countries: ck }))
        .then((r) => { x.rows = r; })
        .catch(() => { if (!x.rows) x.rows = []; }) // no auto events that day rather than an error
        .finally(() => { x.loading = false; x.at = Date.now(); repaint(); });
    });
  }
  /** The cached auto events from..to: high only, medium too when includeMedium (the All filter) */
  const autoIn = (from, to, includeMedium = false) => { const ck = markets().join(','), out = []; days(from, to).forEach((d) => { const e = econ.get(d + '|' + ck); if (e && e.rows) out.push(...econToEvents(e.rows, d, { includeMedium })); }); return out; };

  /** Events seen at the last paint (auto ones included), so a click finds them */
  const known = new Map();
  const remember = (L) => { L.forEach((e) => known.set(e.id, e)); return L; };
  const findEvent = (id) => stored().find((e) => e.id === id) || known.get(id) || null;
  /** The events overlapping from..to (stored + auto), through the filter */
  function eventsIn(from, to, { ignoreMode = false } = {}) {
    if (!ignoreMode && mode === 'off') return [];
    ensureEcon(from, to);
    const L = mergeEvents(stored(), autoIn(from, to, mode === 'all')).filter((e) => e && e.date <= to && endOf(e) >= from && (ignoreMode || mode !== 'big' || imp(e) >= 4));
    return remember(L);
  }

  /* ---------- pieces for the calendar ---------- */
  const name = (e) => IMPACT[imp(e)].name;
  const dot = (e) => `<i class="rd-dot rd-i${imp(e)}" aria-hidden="true"></i>`;
  const stLab = (s) => (STATUS.find((x) => x.id === s) || {}).name || '';
  const chip = (e, k) => {
    const t = today(), tip = `${name(e)} · ${countdown(e, t)}${e.status ? ' · ' + stLab(e.status) : ''}${e.date < k ? ' · started ' + shortDay(e.date) : ''}`;
    return `<button type="button" class="rd-chip rd-i${imp(e)} ${e.status ? 'rd-s-' + e.status : ''}" data-act="rdOpen" data-eid="${esc(e.id)}" title="${esc(e.title)}: ${esc(tip)}" aria-label="${esc(e.title)}, ${esc(tip)}" aria-haspopup="dialog">${e.status === 'done' ? ic('check', 11) : dot(e)}<span>${esc(e.title)}</span></button>`;
  };
  const RD = {};
  RD.mode = () => mode;
  RD.modes = MODES;
  RD.setMode = setMode;
  RD.eventsIn = eventsIn;
  RD.big = (e) => imp(e) >= 4;
  /** The day's market events as one quiet chip ("US CPI +2", coloured by the top one); a click lists them */
  const marketChip = (m, k) => {
    const n = m.list.length, tip = `${n} market event${n > 1 ? 's' : ''}: ${m.list.map((e) => (e.time ? e.time + ' ' : '') + e.title).join(', ')}`;
    return `<button type="button" class="rd-chip rd-mkt rd-i${imp(m.top)}" data-act="rdMarket" data-date="${k}" title="${esc(tip)}" aria-label="${esc(tip)}" aria-haspopup="dialog">${ic('chart', 11)}<span>${esc(m.label)}</span></button>`;
  };
  /**
   * A day's chips: events starting that day (or running into the first day shown), biggest first. With `collapse`
   * (Month), the market events fold into one chip and at most `max` other events show, then "+N"; without (Week),
   * every event gets its chip.
   */
  RD.dayChips = (L, k, first, { collapse = false, max = 99 } = {}) => {
    let on = eventsOnDay(L, k).filter((e) => e.date === k || (k === first && e.date < k)), head = '';
    if (collapse) { const m = marketDay(on, k); if (m) head = marketChip(m, k); on = on.filter((e) => !isMarket(e)); }
    const more = on.length - max;
    return head + on.slice(0, max).map((e) => chip(e, k)).join('') + (more > 0 ? `<button type="button" class="rd-chip rd-more" data-act="ctDay" data-date="${k}" aria-label="${more} more event${more > 1 ? 's' : ''} on this day">+${more}</button>` : '');
  };
  /** The day's top impact as a dot (header) and its class (heat tint only for a 5) */
  RD.dayDot = (L, k) => { const h = dayHeat(L, k); return h ? `<i class="rd-dot rd-i${h} rd-hd" title="Top event: ${IMPACT[h].name}" aria-hidden="true"></i>` : ''; };
  RD.heatCls = (L, k) => { const h = dayHeat(L, k); return h >= 5 ? ` rd-heat rd-h${h}` : ''; };
  /** A List row for an event */
  RD.listRow = (e) => {
    const p = prepInfo(e, today());
    return `<div class="l7r ct-l7r rd-row" role="button" tabindex="0" data-act="rdOpen" data-eid="${esc(e.id)}" aria-haspopup="dialog"><span class="tt">${dot(e)}</span><div class="thumbbox ct-ib rd-ib rd-i${imp(e)}">${ic('trend', 18)}</div><div style="min-width:0"><p>${esc(e.title)}</p><small>${esc([name(e) + ' event', countdown(e, today()), e.auto ? 'Economic calendar' : ''].filter(Boolean).join(' · '))}</small></div><span class="pfs">${p && p.now ? '<span class="rd-prep now">Prep now</span>' : ''}</span><span class="chip ct-stat">${esc(e.status ? stLab(e.status) : 'Event')}</span></div>`;
  };
  /** Radar ▾ in the toolbar (editors): add an event, edit the running stories */
  RD.toolbar = () => (ro() ? '' : `<div class="dd pdd rd-dd"><button type="button" class="btn secondary rd-ddb" data-act="ddt" aria-haspopup="menu" title="Events radar" aria-label="Events radar">${ic('trend', 16)}<span class="rd-ddl">Radar</span>${ic('chevD', 14)}</button>
    <div class="ddm" role="menu" hidden><button type="button" role="menuitem" data-act="rdNew">${ic('plus', 15)}<span class="grow">Add event</span></button><button type="button" role="menuitem" data-act="rdStories">${ic('layers', 15)}<span class="grow">Running stories</span></button></div></div>`);

  /* ---------- the Ideas tab: Up next and Running stories ---------- */
  let sort = 'date';
  RD.ideasSections = () => {
    const t = today();
    ensureEcon(t, addDays(t, 13)); // the next two weeks of the economic calendar; later days join once shown on the calendar
    const L = remember(upNext(mergeEvents(stored(), autoIn(t, addDays(t, WINDOW))), t, { sort })); // auto events: high only, whatever the calendar filter
    const seg = `<div class="seg rd-seg" role="group" aria-label="Sort">${[['date', 'Date'], ['size', 'Size']].map(([k, l]) => `<button type="button" class="${sort === k ? 'on' : ''}" data-act="rdSort" data-v="${k}" aria-pressed="${sort === k}" title="Sort by ${k === 'date' ? 'date' : 'impact'}">${l}</button>`).join('')}</div>`;
    const add = ro() ? '' : `<button type="button" class="btn ghost icon sm st-ib" data-act="rdNew" title="Add event" aria-label="Add event">${ic('plus', 16)}</button>`;
    const row = (e) => { const p = prepInfo(e, t);
      return `<div class="dcard st-irow rd-urow" role="button" tabindex="0" data-act="rdOpen" data-eid="${esc(e.id)}" aria-haspopup="dialog" aria-label="${esc(e.title)}, ${esc(name(e))}, ${esc(countdown(e, t))}${p && p.now ? ', prep now' : ''}">
        ${dot(e)}<div class="grow"><p class="sm-t st-it">${esc(e.title)}</p><small class="xs-t muted"><span>${esc(countdown(e, t))}</span>${e.status ? `<span aria-hidden="true">·</span><span>${esc(stLab(e.status))}</span>` : ''}</small></div>${p && p.now ? '<span class="rd-prep now">Prep now</span>' : ''}</div>`; };
    const up = `<section class="st-isec rd-sec" aria-label="Up next"><div class="st-ish rd-ish"><b title="Events in the next ${WINDOW} days">Up next</b><span class="grow"></span>${seg}${add}</div>
      ${L.length ? `<div class="st-ilist">${L.slice(0, 12).map(row).join('')}</div>${L.length > 12 ? `<p class="xs-t muted">+${L.length - 12} more on the calendar</p>` : ''}` : `<p class="xs-t muted">No events in the next ${WINDOW} days.${ro() ? '' : ' Add one, or pick markets in Brand kit → Strategy.'}</p>`}</section>`;
    const SL = stories().slice().sort((a, b) => imp(b) - imp(a));
    const srow = (s) => `<div class="dcard st-irow rd-urow" role="button" tabindex="0" data-act="rdStory" data-sid="${esc(s.id)}" aria-haspopup="dialog" aria-label="${esc(s.title)}, running story, ${esc(name(s))}">
        ${dot(s)}<div class="grow"><p class="sm-t st-it">${esc(s.title)}</p>${s.brief ? `<small class="xs-t muted rd-sb">${esc(s.brief)}</small>` : ''}</div>${ro() ? '' : `<span class="st-iacts"><button type="button" class="btn ghost icon sm st-ib" data-act="rdStoryPost" data-sid="${esc(s.id)}" title="Make a post" aria-label="Make a post on ${esc(s.title)}">${ic('plus', 16)}</button></span>`}</div>`;
    const sedit = ro() ? '' : `<button type="button" class="btn ghost icon sm st-ib" data-act="rdStories" title="Edit running stories" aria-label="Edit running stories">${ic('pencil', 15)}</button>`;
    const run = `<section class="st-isec rd-sec" aria-label="Running stories"><div class="st-ish"><b>Running stories</b><span class="grow"></span>${sedit}</div>
      ${SL.length ? `<div class="st-ilist">${SL.map(srow).join('')}</div>` : `<p class="xs-t muted">Ongoing themes to post about between events.${ro() ? '' : ' Add the ones your audience follows.'}</p>`}</section>`;
    return up + run;
  };

  /* ---------- the event modal ---------- */
  const tag = (inner) => `<span class="st-mtag">${inner}</span>`;
  const sourceHTML = (s) => { const m = String(s || '').match(/https?:\/\/[^\s,;]+/i); return m ? `${esc(s.replace(m[0], '').trim())} <a href="${esc(m[0])}" target="_blank" rel="noopener noreferrer">${esc(m[0])}</a>` : esc(s); };
  const contentOf = (id) => (S.contents || []).find((c) => c.id === id);
  function openContent(id, el) { if (STV.openContent) STV.openContent(id, el); else location.hash = '#/content?content=' + encodeURIComponent(id); }
  function makePost(e, from) {
    if (ro()) return toast('View only: ask an Owner or Editor');
    const have = e.contentId && contentOf(e.contentId);
    if (have) return openContent(have.id, from);
    const c = eventToContent(e, { by: user.name, brand: brand(), today: today() });
    saveContent(c);
    setEvents(storeStatus(stored(), e, 'post', { contentId: c.id }));
    toast(`Planned for ${shortDay(c.date)}: “${c.title}”`);
    openContent(c.id, from);
  }

  function eventForm(e, f = 'rdE') {
    const im = imp(e);
    return `<div class="mb"><div class="st-form rd-form" data-rdform><div class="fgrid">
      <div class="fld full"><label for="${f}-t">Title</label><input class="inp" id="${f}-t" name="title" maxlength="140" value="${esc(e.title || '')}" placeholder="e.g. Fed decision"></div>
      <div class="fld"><label for="${f}-d">Date</label><input type="date" class="inp" id="${f}-d" name="date" value="${esc(e.date || '')}"></div>
      <div class="fld"><label for="${f}-e">Ends <span class="muted">(optional)</span></label><input type="date" class="inp" id="${f}-e" name="end" value="${esc(e.end || '')}"></div>
      <div class="fld full"><label id="${f}-iL">Impact</label><div class="seg rd-iseg" role="group" aria-labelledby="${f}-iL">${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="${im === n ? 'on' : ''}" data-rdimp="${n}" aria-pressed="${im === n}"><i class="rd-dot rd-i${n}" aria-hidden="true"></i>${n} · ${IMPACT[n].name}</button>`).join('')}</div><p class="xs-t muted rd-hint" data-rdhint>${esc(IMPACT[im].hint)}</p></div>
      <div class="fld full"><label id="${f}-cL">Categories</label><div class="chips" role="group" aria-labelledby="${f}-cL">${CATS.map((c) => { const on = (e.cats || []).includes(c.id); return `<button type="button" class="chip ${on ? 'on' : ''}" data-rdcat="${c.id}" aria-pressed="${on}">${esc(c.name)}</button>`; }).join('')}</div></div>
      <div class="fld full"><label for="${f}-c">Date certainty</label><select class="field" id="${f}-c" name="cert">${Object.entries(CERT).map(([k, l]) => `<option value="${k}" ${(e.cert || 'confirmed') === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
      <div class="fld full"><label for="${f}-b">Brief</label><textarea class="inp" id="${f}-b" name="brief" rows="3" maxlength="2000" placeholder="What happens and why it matters">${esc(e.brief || '')}</textarea></div>
      <div class="fld full"><label for="${f}-a">Post angle</label><textarea class="inp" id="${f}-a" name="angle" rows="2" maxlength="1000" placeholder="The post you would make">${esc(e.angle || '')}</textarea></div>
      <div class="fld full"><label for="${f}-s">Source</label><input class="inp" id="${f}-s" name="source" maxlength="500" value="${esc(e.source || '')}" placeholder="Where the date comes from, or a link"></div>
    </div></div></div>`;
  }

  /** The event in a modal: read it, set its status, Make a post; Edit / Delete when stored; `edit` opens on the form */
  function eventModal(e0, from, edit = false) {
    let e = e0; const isNew = !e0.id;
    const st = { impact: imp(e0), cats: (e0.cats || []).slice() };
    const head = () => `<div class="mh st-mh rd-mh">${isNew ? '<h2>Add event</h2>' : `<span class="rd-imp rd-i${imp(e)}">${dot(e)}${esc(name(e))}</span>${tag(ic('clock', 14) + esc(countdown(e, today())))}${tag(esc(CERT[e.cert] || CERT.confirmed))}${(e.cats || []).map((c) => tag(esc((CATS.find((x) => x.id === c) || { name: c }).name))).join('')}`}<span class="grow"></span><button class="btn ghost icon sm" data-close aria-label="Close">${ic('x')}</button></div>`;
    const view = () => {
      const p = prepInfo(e, today()), c = e.contentId && contentOf(e.contentId);
      const prep = p ? `<div class="rd-prepbox ${p.now ? 'now' : ''}"><span class="rd-prep ${p.now ? 'now' : ''}">${esc(p.text)}</span><span class="xs-t muted">${p.now ? `Start now: a ${esc(name(e).toLowerCase())} event needs about ${LEAD[imp(e)]} day${LEAD[imp(e)] > 1 ? 's' : ''} of lead time.` : `About ${LEAD[imp(e)]} day${LEAD[imp(e)] > 1 ? 's' : ''} of lead time for a ${esc(name(e).toLowerCase())} event.`}</span></div>` : '';
      return `<div class="mb st-mbody"><h2 class="st-mt">${esc(e.title)}</h2><p class="xs-t muted rd-when">${esc(longDay(e.date))}${e.end && e.end > e.date ? ` to ${esc(shortDay(e.end))}` : ''}${e.auto ? ' · from the economic calendar' : ''}${e.status ? ` · <b>${esc(stLab(e.status))}</b>` : ''}</p>${prep}
        ${e.brief ? `<div class="st-msec"><small>Brief</small><p>${esc(e.brief)}</p></div>` : ''}
        ${e.angle ? `<div class="st-msec"><small>Post angle</small><p>${esc(e.angle)}</p></div>` : ''}
        ${e.source ? `<div class="st-msec"><small>Source</small><p>${sourceHTML(e.source)}</p></div>` : ''}
        ${c ? `<div class="st-msec"><small>Post</small><p><button type="button" class="btn ghost sm" data-rm="open">${ic('doc', 14)}${esc(c.title || 'Untitled content')}</button></p></div>` : ''}</div>`;
    };
    const isStored = () => stored().some((x) => x.id === e.id);
    const sbtn = (k, l, cls = 'secondary') => `<button class="btn ${e.status === k ? 'primary' : cls} rd-sb" data-rm="${k}" aria-pressed="${e.status === k}">${l}</button>`;
    const footView = () => {
      if (ro()) return '';
      const c = e.contentId && contentOf(e.contentId);
      const left = isStored() ? `<button class="btn ghost" data-rm="edit">${ic('pencil', 15)}Edit</button><button class="btn ghost rd-del" data-rm="delete">${ic('trash', 15)}Delete</button>` : '';
      const post = c ? `${sbtn('done', 'Posted')}<button class="btn primary" data-rm="open">Open post</button>` : `<button class="btn primary" data-rm="post">${ic('plus', 15)}Make a post</button>`;
      return `<div class="mf">${left}<span class="grow"></span>${sbtn('maybe', 'Maybe')}${sbtn('skip', 'Skip')}${post}</div>`;
    };
    const footEdit = () => `<div class="mf"><button class="btn ghost" data-rm="${isNew ? 'cancel' : 'back'}">Cancel</button><span class="grow"></span><button class="btn primary" data-rm="save">${ic('check', 15)}${isNew ? 'Add event' : 'Save'}</button></div>`;
    modal(`<div data-rdm><div data-rdh>${head()}</div><div data-rdb>${edit ? eventForm(e) : view()}</div><div data-rdf>${edit ? footEdit() : footView()}</div></div>`, {
      onMount: (bg, close) => {
        const H = bg.querySelector('[data-rdh]'), B = bg.querySelector('[data-rdb]'), F = bg.querySelector('[data-rdf]');
        const show = (formMode) => { H.innerHTML = head(); B.innerHTML = formMode ? eventForm({ ...e, impact: st.impact, cats: st.cats }) : view(); F.innerHTML = formMode ? footEdit() : footView(); const x = bg.querySelector(formMode ? '[name="title"]' : '[data-rm="post"],[data-rm="open"],[data-close]'); if (x) x.focus(); };
        bg.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close(); } });
        bg.addEventListener('click', (ev) => {
          const im = ev.target.closest('[data-rdimp]');
          if (im) { st.impact = +im.dataset.rdimp; bg.querySelectorAll('[data-rdimp]').forEach((b) => { const on = +b.dataset.rdimp === st.impact; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); const h = bg.querySelector('[data-rdhint]'); if (h) h.textContent = IMPACT[st.impact].hint; return; }
          const ct = ev.target.closest('[data-rdcat]');
          if (ct) { const k = ct.dataset.rdcat; st.cats = st.cats.includes(k) ? st.cats.filter((x) => x !== k) : [...st.cats, k]; ct.classList.toggle('on'); ct.setAttribute('aria-pressed', st.cats.includes(k)); return; }
          const b = ev.target.closest('[data-rm]'); if (!b || b.disabled) return;
          const k = b.dataset.rm;
          if (k === 'open') { const c = contentOf(e.contentId); close(); if (c) openContent(c.id, from); return; }
          if (ro()) return toast('View only: ask an Owner or Editor');
          if (k === 'post') { close(); return makePost(e, from); }
          if (k === 'maybe' || k === 'skip' || k === 'done') {
            const to = e.status === k ? '' : k;
            setEvents(storeStatus(stored(), e, to)); e = findEvent(e.id) || { ...e, status: to };
            toast(to ? `Marked ${stLab(to)}` : 'Status cleared');
            return show(false);
          }
          if (k === 'edit') { st.impact = imp(e); st.cats = (e.cats || []).slice(); return show(true); }
          if (k === 'back') return show(false);
          if (k === 'cancel') return close();
          if (k === 'delete') {
            const gone = e, at = stored().findIndex((x) => x.id === gone.id);
            setEvents(removeById(stored(), gone.id)); close();
            if (STV.undoToast) STV.undoToast(`“${gone.title}” deleted`, () => { const L = stored().slice(); if (L.some((x) => x.id === gone.id)) return; L.splice(Math.max(0, at), 0, gone); setEvents(L); });
            return;
          }
          if (k === 'save') {
            const fm = bg.querySelector('[data-rdform]'), val = (n) => { const x = fm.querySelector(`[name="${n}"]`); return x ? x.value.trim() : ''; };
            const next = cleanEvent({ ...e, title: val('title'), date: val('date'), end: val('end'), impact: st.impact, cats: st.cats, cert: val('cert'), brief: val('brief'), angle: val('angle'), source: val('source') });
            if (!val('title')) { toast('Give it a title'); return fm.querySelector('[name="title"]').focus(); }
            if (!next) { toast('Pick a date'); return fm.querySelector('[name="date"]').focus(); }
            if (val('end') && val('end') < next.date) { toast('The end comes after the date'); return fm.querySelector('[name="end"]').focus(); }
            setEvents(upsert(stored(), next)); e = next;
            toast(isNew ? `“${next.title}” added` : 'Saved');
            if (isNew) return close();
            return show(false);
          }
        });
        const first = bg.querySelector(edit ? '[name="title"]' : '[data-rm="post"],[data-rm="open"],[data-close]'); if (first) first.focus();
      },
      onClose: () => { if (from && from.isConnected) from.focus({ preventScroll: true }); },
    });
  }
  /** The day's market events in a small modal: impact dot, time, title, country; Make a post / Skip on each, a click on the title opens the event */
  function marketModal(k, from) {
    const list = () => { const m = marketDay(eventsIn(k, k), k); return m ? m.list : []; };
    const row = (e) => { const c = e.contentId && contentOf(e.contentId);
      return `<li class="rd-mrow ${e.status === 'skip' ? 'rd-s-skip' : ''}">${dot(e)}<span class="rd-mtime">${esc(e.time || '')}</span><button type="button" class="rd-mt" data-mo="${esc(e.id)}" title="${esc(name(e))}">${esc(e.title)}</button>${e.country ? `<span class="chip rd-mc">${esc(e.country)}</span>` : ''}
        ${ro() ? (e.status ? `<span class="xs-t muted">${esc(stLab(e.status))}</span>` : '') : `<span class="rd-macts">${c ? `<button type="button" class="btn ghost sm" data-mp="${esc(e.id)}">Open post</button>` : `<button type="button" class="btn secondary sm" data-mp="${esc(e.id)}">${ic('plus', 14)}Make a post</button>`}<button type="button" class="btn ghost sm" data-ms="${esc(e.id)}" aria-pressed="${e.status === 'skip'}">${e.status === 'skip' ? 'Skipped' : 'Skip'}</button></span>`}</li>`; };
    const body = () => { const L = list(); return L.length ? `<ul class="rd-mlist">${L.map(row).join('')}</ul>` : '<p class="sm-t muted">No market events on this day.</p>'; };
    modal(`<div class="mh st-mh"><h2>Market events</h2><span class="st-mtag">${ic('cal', 14)}${esc(longDay(k))}</span><span class="grow"></span><button class="btn ghost icon sm" data-close aria-label="Close">${ic('x')}</button></div>
      <div class="mb" data-mlb>${body()}</div><div class="mf"><span class="xs-t muted grow">From the economic calendar for ${esc(markets().join(', '))}.</span><button class="btn secondary" data-close>Close</button></div>`, {
      onMount: (bg, close) => {
        const B = bg.querySelector('[data-mlb]');
        bg.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close(); } });
        bg.addEventListener('click', (ev) => {
          const o = ev.target.closest('[data-mo]'), p = ev.target.closest('[data-mp]'), sk = ev.target.closest('[data-ms]');
          if (o) { const e = findEvent(o.dataset.mo); close(); if (e) eventModal(e, from); return; }
          if (p) { const e = findEvent(p.dataset.mp); close(); if (e) makePost(e, from); return; }
          if (sk) { if (ro()) return; const e = findEvent(sk.dataset.ms); if (!e) return; setEvents(storeStatus(stored(), e, e.status === 'skip' ? '' : 'skip')); B.innerHTML = body(); }
        });
        const f = bg.querySelector('[data-mp],[data-mo],[data-close]'); if (f) f.focus();
      },
      onClose: () => { if (from && from.isConnected) from.focus({ preventScroll: true }); },
    });
  }
  RD.market = marketModal;
  RD.open = (id, from) => { const e = findEvent(id); if (e) eventModal(e, from); else toast('That event is no longer in view'); };
  RD.add = (date) => { if (ro()) return toast('View only: ask an Owner or Editor'); const t = today(); eventModal({ title: '', date: date && date >= t ? date : t, impact: 3, cats: [], cert: 'confirmed' }, document.activeElement, true); };

  /* ---------- running stories ---------- */
  function storyToEvent(s) { const t = today(); return { id: s.id, title: s.title, brief: s.brief, impact: imp(s), angle: '', source: '', date: addDays(t, 1) }; }
  function storyPost(s, from) {
    if (ro()) return toast('View only: ask an Owner or Editor');
    const c = eventToContent(storyToEvent(s), { by: user.name, brand: brand(), today: today() });
    c.radar = { storyId: s.id };
    saveContent(c); repaint();
    toast(`Planned for ${shortDay(c.date)}: “${c.title}”`);
    openContent(c.id, from);
  }
  function storyModal(s, from) {
    const head = `<div class="mh st-mh rd-mh"><span class="rd-imp rd-i${imp(s)}">${dot(s)}${esc(name(s))}</span>${tag(ic('layers', 14) + 'Running story')}<span class="grow"></span><button class="btn ghost icon sm" data-close aria-label="Close">${ic('x')}</button></div>`;
    const body = `<div class="mb st-mbody"><h2 class="st-mt">${esc(s.title)}</h2>${s.brief ? `<div class="st-msec"><small>Brief</small><p>${esc(s.brief)}</p></div>` : ''}<p class="xs-t muted">A theme to post about between events: a filler idea when the week is quiet.</p></div>`;
    const foot = ro() ? '' : `<div class="mf"><button class="btn ghost" data-rm="edit">${ic('pencil', 15)}Edit stories</button><span class="grow"></span><button class="btn primary" data-rm="post">${ic('plus', 15)}Make a post</button></div>`;
    modal(`${head}${body}${foot}`, {
      onMount: (bg, close) => {
        bg.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close(); } });
        bg.addEventListener('click', (ev) => { const b = ev.target.closest('[data-rm]'); if (!b) return; close(); if (b.dataset.rm === 'post') storyPost(s, from); else storiesModal(); });
        const f = bg.querySelector('[data-rm="post"],[data-close]'); if (f) f.focus();
      },
      onClose: () => { if (from && from.isConnected) from.focus({ preventScroll: true }); },
    });
  }
  /** Add, edit and remove the running stories (title, impact, brief); saved with Save */
  function storiesModal() {
    if (ro()) return toast('View only: ask an Owner or Editor');
    let L = stories().map((s) => ({ ...s }));
    const row = (s, i) => `<li class="rd-srow" data-i="${i}"><div class="rd-srow1"><input class="inp grow" data-sf="title" maxlength="140" value="${esc(s.title || '')}" placeholder="e.g. The Fed is hiking again" aria-label="Story ${i + 1} title"><select class="field rd-simp" data-sf="impact" aria-label="Story ${i + 1} impact">${[5, 4, 3, 2, 1].map((n) => `<option value="${n}" ${imp(s) === n ? 'selected' : ''}>${n} · ${IMPACT[n].name}</option>`).join('')}</select><button type="button" class="btn ghost icon sm" data-sdel="${i}" title="Remove" aria-label="Remove story ${i + 1}">${ic('trash', 15)}</button></div>
      <textarea class="inp" data-sf="brief" rows="2" maxlength="2000" placeholder="Where it stands and why your audience cares" aria-label="Story ${i + 1} brief">${esc(s.brief || '')}</textarea></li>`;
    const list = () => (L.length ? `<ul class="rd-slist">${L.map(row).join('')}</ul>` : '<p class="sm-t muted">No running stories yet.</p>');
    modal(`<div class="mh"><h2>Running stories</h2><button class="btn ghost icon sm" data-close aria-label="Close">${ic('x')}</button></div>
      <div class="mb"><p class="xs-t muted">Ongoing themes your audience follows (the Fed, oil, a big IPO). They show in the Ideas tab as filler ideas.</p><div data-sl>${list()}</div><button type="button" class="btn ghost sm" data-sadd>${ic('plus', 14)}Add story</button></div>
      <div class="mf"><span class="grow"></span><button class="btn secondary" data-close>Cancel</button><button class="btn primary" data-ssave>Save</button></div>`, {
      onMount: (bg, close) => {
        const box = bg.querySelector('[data-sl]');
        const read = () => box.querySelectorAll('.rd-srow').forEach((r) => { const s = L[+r.dataset.i]; if (!s) return; r.querySelectorAll('[data-sf]').forEach((x) => { s[x.dataset.sf] = x.dataset.sf === 'impact' ? +x.value : x.value; }); });
        bg.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close(); } });
        bg.addEventListener('click', (ev) => {
          if (ev.target.closest('[data-sadd]')) { read(); L.push({ title: '', brief: '', impact: 3 }); box.innerHTML = list(); const x = box.querySelector(`.rd-srow[data-i="${L.length - 1}"] [data-sf="title"]`); if (x) x.focus(); return; }
          const d = ev.target.closest('[data-sdel]'); if (d) { read(); L.splice(+d.dataset.sdel, 1); box.innerHTML = list(); return; }
          if (ev.target.closest('[data-ssave]')) { read(); setStories(L.map(cleanStory).filter(Boolean)); close(); toast('Running stories saved'); }
        });
        const x = box.querySelector('[data-sf="title"]') || bg.querySelector('[data-sadd]'); if (x) x.focus();
      },
    });
  }

  /* ---------- actions ---------- */
  const { ACT } = ctx;
  const closeDd = () => document.querySelectorAll('.ddm').forEach((m) => { m.hidden = true; });
  ACT.rdOpen = (a, ev) => { ev && ev.stopPropagation && ev.stopPropagation(); RD.open(a.dataset.eid, a); };
  ACT.rdMarket = (a, ev) => { ev && ev.stopPropagation && ev.stopPropagation(); marketModal(a.dataset.date, a); };
  ACT.rdNew = (a) => { closeDd(); RD.add(a && a.dataset && a.dataset.date); };
  ACT.rdStories = () => { closeDd(); storiesModal(); };
  ACT.rdSort = (a) => { sort = a.dataset.v === 'size' ? 'size' : 'date'; repaint(); };
  ACT.rdStory = (a) => { const s = stories().find((x) => x.id === a.dataset.sid); if (s) storyModal(s, a); };
  ACT.rdStoryPost = (a, ev) => { ev && ev.stopPropagation && ev.stopPropagation(); const s = stories().find((x) => x.id === a.dataset.sid); if (s) storyPost(s, a); };

  STV.radar = RD;
  return RD;
}
