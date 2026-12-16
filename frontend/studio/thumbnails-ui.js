/* ============================================================
   Thumbnails from titles, the window (Studio → Start from → Thumbnails), in three steps: the layouts (one per presenter, set
   up once), the titles, then two options per title to choose from. The markup functions are pure (tested); the rules are in
   thumbnails.js. One run per brand is kept while the page is open, so closing the window loses nothing.
   ============================================================ */
import { CATEGORY, RATIO, parseTitles, detectRoles, withRoles, rolesOf, missing, presenterName, choices, buildThumb, createRun, rescale } from './thumbnails.js';
import { MODELS, modelsFor } from './ai-image.js';

const SIZE = [1280, 720];
export const layoutsOf = (b) => ((b && b.templates) || []).filter((t) => t.category === CATEGORY && t.ratio === RATIO && !t.live && !missing(t.layers || []).length);
const plain = (s) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/* ---------- step 1: layouts ---------- */
const LABEL = { title: 'Title', bg: 'Background', box: 'Text box' };
export function setupHTML({ layouts, sources, form }, { ic, esc }) {
  if (form) {
    const ids = rolesOf(form.layers), c = choices(form.layers), no = missing(form.layers), off = no.length || !form.name.trim();
    const pick = (k) => `<label class="th-f"><span>${LABEL[k]}</span><select class="field" data-th-role="${k}">${k === 'box' || !ids[k] ? `<option value="">${k === 'box' ? 'None' : 'Choose…'}</option>` : ''}${c[k].map((l) => `<option value="${esc(l.id)}" ${l.id === ids[k] ? 'selected' : ''}>${esc((k === 'title' ? plain(l.text) : l.name || 'Layer').slice(0, 60))}</option>`).join('')}</select></label>`;
    return `<div class="th-form"><div class="th-pv">${form.preview}</div><div class="th-fs">
      <label class="th-f"><span>Presenter</span><input class="field" id="thName" maxlength="60" dir="auto" value="${esc(form.name)}" placeholder="e.g. Hani, or Hani &amp; Milad"></label>
      ${pick('title')}${pick('bg')}${pick('box')}
      <p class="hint">Only these three change. The photo, logo and everything else stay as designed.</p>
      ${no.map((x) => `<div class="note warn">${ic('alert', 16)}<span>No ${x} found. ${x === 'title' ? 'The layout needs a text layer.' : 'The layout needs a picture behind everything.'}</span></div>`).join('')}
      <div class="th-acts"><button type="button" class="btn secondary" data-th="formBack">Back</button><button type="button" class="btn primary" data-th="saveLayout" ${off ? 'disabled' : ''}>Save layout</button></div></div></div>`;
  }
  const card = (x, act) => `<button type="button" class="th-src" data-th="${act}" data-k="${esc(x.k)}">${x.preview}<b dir="auto">${esc(x.name)}</b></button>`;
  return (layouts.length ? `<section><h3>Your layouts</h3><div class="th-grid">${layouts.map((x) => card(x, 'editLayout')).join('')}</div></section>` : '')
    + `<section><h3>${layouts.length ? 'Add another' : 'Choose one design for each presenter'}</h3><p class="sm-t muted">A layout is a finished thumbnail. Each new title reuses its photo, logo and text style. You do this once.</p>
      ${sources.length ? `<div class="th-grid">${sources.map((x) => card(x, 'useSource')).join('')}</div>` : '<p class="th-none">No 16:9 design here yet.</p>'}
      <div class="th-acts start"><button type="button" class="btn ${sources.length ? 'secondary' : 'primary'}" data-th="figma">${ic('figma', 16)}Import from Figma</button></div></section>`;
}

/* ---------- step 2: titles ---------- */
function presenterPick(name, label, cur, layouts, { esc }) {
  if (layouts.length > 4) return `<select class="field th-sel" data-th-p="${esc(name)}" aria-label="${esc(label)}">${layouts.map((l) => `<option value="${esc(l.id)}" ${l.id === cur ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select>`;
  return `<div class="th-seg" role="radiogroup" aria-label="${esc(label)}">${layouts.map((l) => `<label><input type="radio" name="p-${esc(name)}" data-th-p="${esc(name)}" value="${esc(l.id)}" ${l.id === cur ? 'checked' : ''}><span dir="auto">${esc(l.name)}</span></label>`).join('')}</div>`;
}
export function titlesHTML(st, h) { return `<label class="th-f"><span>Video titles, one per line</span><textarea class="field th-ta" id="thText" rows="5" dir="auto" placeholder="هل عادت الفضة للاتجاه الصعودي">${h.esc(st.text)}</textarea></label><div id="thRows">${titleRowsHTML(st, h)}</div>`; }
export function titleRowsHTML({ titles, extra, presenters, layouts, models, model, left }, h) {
  const { ic, esc } = h, n = titles.length * 2, ai = models && models.length;
  return (titles.length ? `<ul class="th-rows">${titles.map((t, i) => `<li><span dir="auto">${esc(t)}</span>${presenterPick('t' + i, `Presenter for ${t}`, presenters[i], layouts, h)}</li>`).join('')}</ul>` : '')
    + (extra ? `<div class="note warn">${ic('alert', 16)}<span>Only the first 10 are used. Create the other ${extra} after these.</span></div>` : '')
    + (ai && left != null && left < n ? `<div class="note warn">${ic('alert', 16)}<span>${plural(left, 'image')} left this hour. Every title gets one thumbnail before any gets a second.</span></div>` : '')
    + (models && !ai ? `<div class="note">${ic('image', 16)}<span>No image model yet (Settings → AI images). You can go on with your own backgrounds.</span></div>` : '')
    + `<div class="th-acts">${ai > 1 ? `<label class="th-model"><span>Images by</span><select class="field" data-th-model>${models.map((p) => `<option value="${p}" ${p === model ? 'selected' : ''}>${MODELS[p][0]} · ${MODELS[p][1]}</option>`).join('')}</select></label>` : ''}<span class="grow"></span>`
    + `<button type="button" class="btn primary" data-th="create" ${titles.length && models ? '' : 'disabled'}>${!titles.length ? 'Create thumbnails' : models && !ai ? 'Continue' : `Create ${n} thumbnails`}</button></div>`;
}

/* ---------- step 3: results ---------- */
export const ready = (items) => items.filter((it) => it.options[it.pick].state === 'done' && it.options[it.pick].url);
export function optionsHTML(it, { previews, fits, gone }, { ic, esc }) {
  return it.options.map((o, i) => {
    const L = 'AB'[i], wait = o.state === 'wait' || o.state === 'busy', none = !o.url;
    return `<div class="th-opt${it.pick === i ? ' on' : ''}${none ? ' none' : ''}"><label><input type="radio" name="o-${esc(it.id)}" data-th-o="${esc(it.id)}" value="${i}" ${it.pick === i ? 'checked' : ''} aria-label="Option ${L}"><span class="th-pv">${previews[i]}${wait ? '<i class="th-sh"></i>' : ''}<em>${it.pick === i ? ic('check', 13) : ''}${L}</em></span></label>
      ${wait ? `<p class="th-st" role="status"><i class="spin"></i>${o.state === 'busy' ? 'Making the background…' : 'Waiting…'}</p>` : o.error ? `<p class="th-st bad" role="alert">${esc(o.error)}</p>` : ''}
      <div class="th-oa"><button type="button" class="btn ghost sm" data-th="again" data-id="${esc(it.id)}" data-i="${i}" ${wait ? 'disabled' : ''}>${ic('refresh', 15)}${o.state === 'error' ? 'Try again' : 'New background'}</button><button type="button" class="btn ghost sm" data-th="upload" data-id="${esc(it.id)}" data-i="${i}" aria-label="Upload a background for option ${L}">${ic('upload', 15)}Upload</button></div></div>`;
  }).join('') + (gone ? `<p class="th-long" role="alert">${ic('alert', 15)}This layout was deleted. Choose a presenter.</p>` : fits[it.pick] ? '' : `<p class="th-long" role="alert">${ic('alert', 15)}Shorten the title: it is too long for this layout.</p>`);
}
const rowHTML = (it, layouts, h) => `<article class="th-item" data-item="${h.esc(it.id)}"><div class="th-ih"><input class="field" data-th-title="${h.esc(it.id)}" dir="auto" maxlength="160" aria-label="Title" value="${h.esc(it.title)}">${presenterPick(it.id, `Presenter for ${it.title}`, it.presenter, layouts, h)}</div><div class="th-opts" role="radiogroup" aria-label="Options for ${h.esc(it.title)}"></div></article>`;
export const footHTML = ({ fresh, total }, { ic }) => `<button type="button" class="btn ghost" data-th="over">Start over</button><span class="grow"></span><button type="button" class="btn secondary" data-th="download" ${total ? '' : 'disabled'}>${ic('download', 16)}Download PNG</button><button type="button" class="btn primary" data-th="save" ${fresh ? '' : 'disabled'}>${fresh ? `Save ${fresh} to Designs` : total ? 'Saved' : 'Save to Designs'}</button>`;

export const saveName = (title) => plain(title).slice(0, 120);
/** One .png per title: no character a system refuses, never twice the same */
export function fileNames(titles) {
  const seen = new Map();
  return titles.map((t) => { const b = plain(t).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').slice(0, 80).replace(/^[.\s]+|[.\s]+$/g, '') || 'thumbnail', k = b.toLowerCase(), n = (seen.get(k) || 0) + 1; seen.set(k, n); return `${b}${n > 1 ? ' ' + n : ''}.png`; });
}

/* ============================================================ */
export function installThumbnails(ctx) {
  const { S, ACT, RT, ic, esc, api, brand, toast, modal, busy, canEdit, rerender, createDesign, reIdPage, fitPage, ensureRatio, RATIOS, thumb, textHeight, syncTree, readImage, tplApi, persist, uid, save, scope } = ctx;
  const { document, window } = scope, h = { ic, esc }, $ = (q, r = document) => r.querySelector(q), copy = (x) => JSON.parse(JSON.stringify(x));
  const runs = new Map(); // brand id → { run, saved: item id → what was saved }
  const last = new Map(); // brand id → { text, presenter }
  const W = { el: null, close: null, step: '', form: null, sources: [], models: null, model: null, text: '', titles: [], extra: 0, presenters: [], bid: null };
  const pages = new Map(); // what a preview shows → the built page
  const open = () => W.el && W.el.isConnected, mine = () => runs.get(W.bid), B = () => S.brands.find((b) => b.id === W.bid) || brand();

  /* ---------- pages ---------- */
  const layoutOf = (b, id) => layoutsOf(b).find((t) => t.id === id);
  /** A layout's content as a short key, once per saved version (a save replaces its layers) */
  const revs = new WeakMap();
  const rev = (t) => { if (!t) return 0; if (!revs.has(t.layers)) { const x = JSON.stringify([t.bg, t.layers]); let n = 5381; for (let i = 0; i < x.length; i++) n = ((n * 33) ^ x.charCodeAt(i)) >>> 0; revs.set(t.layers, n); } return revs.get(t.layers); };
  function page(b, presenter, title, url) {
    const t = layoutOf(b, presenter); if (!t) return { page: { bg: '#0b1220', layers: [] }, ok: true, gone: true };
    const key = JSON.stringify([b.id, t.id, rev(t), title, url]); if (pages.has(key)) return pages.get(key);
    const r = buildThumb({ bg: t.bg, layers: t.layers }, { title, url }, textHeight, SIZE, syncTree);
    if (pages.size > 120) pages.clear(); pages.set(key, r); return r;
  }
  const keyOf = (it) => JSON.stringify([it.presenter, rev(layoutOf(B(), it.presenter)), it.title, it.options[it.pick].url]);
  // a font that arrives changes the measures: build again
  try { document.fonts.addEventListener('loadingdone', () => { pages.clear(); if (open() && W.step === 'results') W.el.querySelectorAll('.th-item').forEach((r) => drawOptions(r.dataset.item)); }); } catch (e) { /* no font events */ }
  async function fontsOf(b, it) { const t = layoutOf(b, it.presenter), l = t && t.layers.find((x) => x.role === 'title'); if (l && document.fonts) { try { await document.fonts.load(`${l.weight || 400} ${l.size || 40}px '${l.font}'`, it.title); } catch (e) { /* the fallback font */ } } }

  /* ---------- the window ---------- */
  ACT.thumbs = () => {
    if (!canEdit()) return; const b = brand(); if (open()) W.close();
    const l = last.get(b.id) || { text: '' };
    Object.assign(W, { bid: b.id, form: null, step: !layoutsOf(b).length ? 'layouts' : runs.has(b.id) ? 'results' : 'titles', text: l.text, presenters: [], titles: [], extra: 0 });
    W.close = modal(`<div class="mh"><h2 id="thH"></h2><button type="button" class="btn ghost sm" data-th="layouts" id="thLay">Layouts</button><button type="button" class="btn ghost icon sm" data-close aria-label="Close">${ic('x')}</button></div><div class="mb th"></div><div class="mf th-foot" hidden></div>`, { onMount: (bg) => { W.el = bg; $('.modal', bg).classList.add('xl'); $('.modal', bg).tabIndex = -1; $('.modal', bg).setAttribute('aria-labelledby', 'thH'); wire(bg); }, onClose: () => { W.el = null; } });
    draw(); models();
  };
  async function models() { try { W.models = await RT.aiImage.ready(true); } catch (e) { W.models = W.models || []; toast(e.message); } if (!W.models.includes(W.model)) W.model = modelsFor(W.models, false, null).cur; if (open() && W.step === 'titles') drawRows(); }
  const HEAD = { layouts: 'Thumbnail layouts', titles: 'Thumbnails from titles', results: 'Choose your thumbnails' };
  function draw() {
    if (!open()) return; const mb = $('.mb', W.el), b = B(), L = layoutsOf(b), foot = $('.mf', W.el);
    $('#thH', W.el).textContent = W.form ? 'Check the layout' : HEAD[W.step]; $('#thLay', W.el).hidden = W.step === 'layouts' && !L.length;
    $('#thLay', W.el).textContent = W.step === 'layouts' ? (runs.has(W.bid) ? 'Back to thumbnails' : 'Back to titles') : 'Layouts';
    foot.hidden = W.step !== 'results';
    if (W.step === 'layouts') {
      if (W.form) W.form.preview = outlined(W.form);
      else W.sources = sources(b);
      mb.innerHTML = setupHTML({ layouts: L.map((t) => ({ k: t.id, name: t.name, preview: thumb({ bg: t.bg, layers: t.layers }, RATIO, 220, 124) })), sources: W.sources.map((x, i) => ({ k: i, name: x.name, preview: thumb(x.page, x.ratio, 220, 124) })), form: W.form }, h);
    } else if (W.step === 'titles') { retitle(); mb.innerHTML = titlesHTML(view(), h); } else {
      mb.innerHTML = mine().run.items.map((it) => rowHTML(it, L, h)).join(''); mine().run.items.forEach((it) => drawOptions(it.id)); drawFoot();
    }
    mb.scrollTop = 0; ($('#thText', mb) || $('#thName', mb) || $('.modal', W.el)).focus({ preventScroll: true }); // Escape and Tab start inside the window
  }
  const view = () => ({ ...W, layouts: layoutsOf(B()), left: RT.aiImage.left() });
  function retitle() { const was = new Map(W.titles.map((t, i) => [t, W.presenters[i]])), L = layoutsOf(B()), want = (last.get(W.bid) || {}).presenter, def = L.some((l) => l.id === want) ? want : (L[0] || {}).id; Object.assign(W, parseTitles(W.text)); W.presenters = W.titles.map((t) => (L.some((l) => l.id === was.get(t)) ? was.get(t) : def)); }
  function drawRows() { const r = $('#thRows', W.el); if (r) r.innerHTML = titleRowsHTML(view(), h); }

  /* ---------- layouts ---------- */
  /** 16:9 pages of the designs and templates, the newest first */
  function sources(b) {
    const wide = (r) => { const s = RATIOS[ensureRatio(r)]; return s && Math.abs(s[0] / s[1] - 16 / 9) < 0.02; }, D = (S.data[b.id] || {}).designs || [];
    return [...D.filter((d) => !d.editTpl && !d.footage && wide(d.ratio)).flatMap((d) => d.pages.map((p, i) => ({ name: d.name + (d.pages.length > 1 ? ` · ${i + 1}` : ''), ratio: d.ratio, page: p }))),
      ...(b.templates || []).filter((t) => !layoutsOf(b).includes(t) && !t.live && wide(t.ratio)).flatMap((t) => [t, ...(t.versions || []).map((v) => ({ ...v, name: `${t.name} · ${v.name}`, ratio: v.ratio || t.ratio }))].filter((v) => wide(v.ratio)).map((v) => ({ name: v.name, ratio: v.ratio, page: { bg: v.bg || '#0b1220', layers: v.layers || [] } })))].filter((x) => x.page.layers.length).slice(0, 48);
  }
  /** The layout with its three changing parts outlined */
  function outlined(f) {
    const r = rolesOf(f.layers), n = { title: 'Title', bg: 'Background', box: 'Text box' }, pc = (v, t) => Math.max(0, Math.min(100, (v / t) * 100)), wide = Math.min(560, window.innerWidth - 72);
    return thumb({ bg: f.bg, layers: f.layers }, RATIO, wide, 400) + ['bg', 'box', 'title'].map((k) => { const l = f.layers.find((x) => x.id === r[k]); if (!l) return ''; const x = pc(l.x, SIZE[0]), y = pc(l.y, SIZE[1]); return `<i class="th-ol ${k}" style="left:${x}%;top:${y}%;width:${pc(l.x + l.w, SIZE[0]) - x}%;height:${pc(l.y + l.h, SIZE[1]) - y}%"><b>${n[k]}</b></i>`; }).join('');
  }
  async function saveLayout(btn) {
    const b = B(), f = W.form, name = f.name.trim().slice(0, 80); if (!name || missing(f.layers).length) return; busy(btn, true, 'Saving…');
    try {
      await persist.flush(); // a brand created a moment ago must exist on the server first
      if (f.id) { const t = b.templates.find((x) => x.id === f.id), r = await tplApi(b, '/' + encodeURIComponent(f.id), { method: 'PATCH', body: { name, layers: f.layers } }); Object.assign(t, r || { name, layers: f.layers }); pages.clear(); }
      else { const body = { id: 't' + uid(), name, category: CATEGORY, ratio: RATIO, bg: f.bg, layers: reIdPage({ layers: copy(f.layers) }).layers }, r = await tplApi(b, '', { method: 'POST', body }); b.templates = [...b.templates, r || body]; }
      save(); W.form = null; toast(`${name}: layout saved`); draw();
    } catch (e) { busy(btn, false); toast('Could not save the layout: ' + e.message); }
  }

  /* ---------- results ---------- */
  const optW = () => { const full = Math.min(1072, window.innerWidth - (window.innerWidth > 860 ? 80 : 32)); return window.innerWidth < 620 ? full : Math.floor((full - 44) / 2); };
  function drawOptions(id) {
    const row = open() && W.step === 'results' && W.el.querySelector(`[data-item="${id}"]`), it = mine() && mine().run.items.find((x) => x.id === id); if (!row || !it) return;
    const box = $('.th-opts', row), a = document.activeElement, at = a && box.contains(a) ? (a.dataset.thO ? `[data-th-o][value="${it.pick}"]` : `[data-th="${a.dataset.th}"][data-i="${a.dataset.i}"]`) : '', w = optW();
    const built = it.options.map((o) => page(B(), it.presenter, it.title, o.url));
    box.innerHTML = optionsHTML(it, { previews: built.map((p) => thumb(p.page, RATIO, w, w)), fits: built.map((p) => p.ok), gone: built[0].gone }, h);
    if (at) { const f = box.querySelector(at); if (f) f.focus({ preventScroll: true }); }
  }
  /** The chosen options that can be saved: their picture is done and their layout still exists */
  const usable = (m) => ready(m.run.items).filter((it) => layoutOf(B(), it.presenter));
  const fresh = (m) => usable(m).filter((it) => !(m.saved.get(it.id) || new Set()).has(keyOf(it)));
  function drawFoot() { const m = mine(); if (open() && m) $('.mf', W.el).innerHTML = footHTML({ fresh: fresh(m).length, total: usable(m).length }, h); }
  let shown = new Map();
  function changed(bid) {
    if (!open() || W.bid !== bid || W.step !== 'results') return; // the work goes on; opening the window draws it
    mine().run.items.forEach((it) => { const k = JSON.stringify(it); if (shown.get(it.id) !== k || !$(`[data-item="${it.id}"] .th-opt`, W.el)) { shown.set(it.id, k); drawOptions(it.id); } }); drawFoot();
  }
  function create() {
    const b = B(), model = W.model, bid = b.id, list = W.titles, who = W.presenters;
    const none = async () => { throw new Error('Upload a background, or ask an admin to add an image model'); };
    const run = createRun({ titles: list, presenter: who[0], onChange: () => changed(bid),
      scenes: model ? async (titles, avoid) => (await api('/ai/thumbnail-scenes', { method: 'POST', body: { titles, ...(avoid.length ? { avoid } : {}) } })).scenes : none,
      makePicture: (scene) => RT.aiImage.make({ prompt: `${scene} Photorealistic, cinematic light, the right side calm. No people, no text or letters in the image.`, w: SIZE[0], h: SIZE[1], provider: model, styled: false }) });
    run.items.forEach((it, i) => { it.presenter = who[i]; }); runs.set(bid, { run, saved: new Map(), rest: W.rest || [] }); shown = new Map(); W.step = 'results'; draw(); run.start();
  }
  async function saveAll() {
    flush(); const b = B(), m = mine(), list = fresh(m); if (!list.length) return; if (S.active !== W.bid) return toast(`Switch back to ${b.name} to save these thumbnails`);
    for (const it of list) await fontsOf(b, it);
    for (const it of [...list].reverse()) { // the newest design is first in the list: keep the order of the titles
      const p = reIdPage(copy(page(b, it.presenter, it.title, it.options[it.pick].url).page)), t = layoutOf(b, it.presenter);
      createDesign({ name: saveName(it.title), ratio: RATIO, mutate: (d) => { d.pages = [{ id: uid(), ...p }]; d.fromTpl = t.id; d.named = true; } });
      m.saved.set(it.id, (m.saved.get(it.id) || new Set()).add(keyOf(it)));
    }
    save(); rerender(); drawFoot(); toast(`${plural(list.length, 'thumbnail')} saved to Designs`);
  }
  async function downloadAll(btn) {
    flush(); const b = B(), list = usable(mine()), names = fileNames(list.map((it) => it.title)); if (!list.length) return; busy(btn, true, 'Preparing…');
    try {
      const out = [];
      for (const [i, it] of list.entries()) { await fontsOf(b, it); const c = await RT.renderPage(page(b, it.presenter, it.title, it.options[it.pick].url).page, ...SIZE, 1, false); out.push({ name: names[i], blob: await RT.toBlob(c, 'image/png') }); }
      if (out.length === 1) RT.download(out[0].blob, out[0].name);
      else RT.download(RT.zipStore(await Promise.all(out.map(async (f) => ({ name: f.name, data: new Uint8Array(await f.blob.arrayBuffer()) })))), 'thumbnails.zip');
    } catch (e) { toast('Could not prepare the download: ' + e.message); }
    drawFoot(); busy(btn, false);
  }
  function upload(id, i) {
    const f = document.createElement('input'); f.type = 'file'; f.accept = 'image/png,image/jpeg,image/webp'; const m = mine();
    f.onchange = () => { if (!f.files[0]) return; toast('Uploading…'); readImage(f.files[0], 2400, async (src) => { try { const a = await api('/media/assets', { method: 'POST', body: { dataUrl: src } }); m.run.setPicture(id, i, a.url); } catch (e) { toast('Could not upload the picture: ' + e.message); } }); };
    f.click();
  }

  /* ---------- events ---------- */
  const typing = new Map(); // item id → a title being typed, applied after a pause or before it is used
  function flush() { const m = mine(); [...typing].forEach(([id, x]) => { window.clearTimeout(x.at); const v = x.v.replace(/\s+/g, ' ').trim(); if (v.length > 2 && m) m.run.set(id, { title: v }); }); typing.clear(); }
  const formOf = (p, ratio, name) => { const layers = ratio === RATIO ? copy(p.layers) : rescale(fitPage(copy(p.layers), RATIOS[ratio], SIZE), SIZE[0] / RATIOS[ratio][0]), kept = layers.some((l) => l.role === 'thumb-bg'), ids = kept ? rolesOf(layers) : detectRoles(layers, SIZE); return { bg: p.bg, layers: withRoles(layers, ids), name: name != null ? name : presenterName(layers, ids.title) }; };
  const act = {
    layouts: () => { W.form = null; W.step = W.step !== 'layouts' ? 'layouts' : runs.has(W.bid) ? 'results' : 'titles'; draw(); },
    figma: () => { W.close(); ACT.figma(); },
    useSource: (el) => { const s = W.sources[+el.dataset.k]; W.form = formOf(s.page, s.ratio); draw(); },
    editLayout: (el) => { const t = layoutsOf(B()).find((x) => x.id === el.dataset.k); W.form = { ...formOf(t, RATIO, t.name), id: t.id }; draw(); },
    formBack: () => { W.form = null; draw(); }, saveLayout,
    create, again: (el) => mine().run.retry(el.dataset.id, +el.dataset.i), upload: (el) => upload(el.dataset.id, +el.dataset.i), save: saveAll, download: downloadAll,
    over: () => {
      const m = mine(), go = () => { m.run.stop(); runs.delete(W.bid); W.text = m.rest.join('\n'); last.set(W.bid, { ...last.get(W.bid), text: W.text }); W.step = 'titles'; draw(); }, n = fresh(m).length; if (!n) return go();
      modal(`<div class="mh"><h2>Start over?</h2></div><div class="mb"><p class="sm-t">${plural(n, 'thumbnail')} not saved yet will be lost.</p></div><div class="mf"><button type="button" class="btn secondary" data-close>Keep them</button><button type="button" class="btn danger" id="thOver">Start over</button></div>`, { onMount: (bg, close) => $('#thOver', bg).addEventListener('click', () => { close(); go(); }) });
    },
  };
  function wire(bg) {
    bg.addEventListener('click', (e) => { const x = e.target.closest('[data-th]'); if (x && !x.disabled && act[x.dataset.th]) act[x.dataset.th](x); });
    bg.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); W.close(); } });
    bg.addEventListener('focusout', (e) => { const id = e.target.dataset && e.target.dataset.thTitle, it = id && mine() && mine().run.items.find((x) => x.id === id); if (it) { flush(); e.target.value = it.title; } }); // an emptied title comes back
    bg.addEventListener('input', (e) => {
      const t = e.target;
      if (t.id === 'thText') { W.text = t.value; last.set(W.bid, { ...last.get(W.bid), text: W.text }); retitle(); drawRows(); } else if (t.id === 'thName') { W.form.name = t.value; $('[data-th="saveLayout"]', bg).disabled = !t.value.trim() || missing(W.form.layers).length > 0; } else if (t.dataset.thTitle) { const id = t.dataset.thTitle; window.clearTimeout((typing.get(id) || {}).at); typing.set(id, { v: t.value, at: window.setTimeout(flush, 250) }); }
    });
    bg.addEventListener('change', (e) => {
      const t = e.target, d = t.dataset;
      if (d.thRole) { W.form.layers = withRoles(W.form.layers, { ...rolesOf(W.form.layers), [d.thRole]: t.value || null }); draw(); } else if ('thModel' in d) W.model = t.value;
      else if (d.thO) mine().run.set(d.thO, { pick: +t.value });
      else if (d.thP) { last.set(W.bid, { ...last.get(W.bid), presenter: t.value }); if (W.step === 'titles') W.presenters[+d.thP.slice(1)] = t.value; else mine().run.set(d.thP, { presenter: t.value }); }
    });
  }
}
