/* ============================================================
   Layouts, the window (Studio → Start from → Layouts; "Use as layout" on a design, a template or a page). Designs selected in
   Studio give their layouts ("Make layouts", layout-detect.js); then fill the table, choose and save. What changes in a layout can be corrected. The markup functions are pure (tested); the
   rules are in layouts.js, the table's in layout-rows.js. One run per brand and layout is kept while the page is open.
   ============================================================ */
import { THUMBS, MAX_ROWS, candidates, fieldsOf, withFields, transfer, problems, lacking, layoutsIn, hasAi, boxesFor, buildPage, createRun, createSlots, freeSpots, renamed } from './layouts.js';
import { detectLayouts, fits } from './layout-detect.js';
import { parseCells, fillRows, cleanRows } from './layout-rows.js';
import { MODELS, modelsFor, brandLook, brandColors, pictureOf } from './ai-image.js';

const plain = (s) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const warn = (text, { ic }) => `<div class="note warn">${ic('alert', 16)}<span>${text}</span></div>`;

/* ---------- step 1: choose a layout ---------- */
export function pickHTML({ layouts }, h) {
  const { ic, esc } = h, go = `<button type="button" class="btn ${layouts.length ? 'secondary' : 'primary'}" data-th="select">${ic('slides', 16)}Select designs</button>`;
  const card = (x) => `<div class="ly-card"><button type="button" class="th-src" data-th="open" data-k="${esc(x.k)}">${x.preview}<b dir="auto">${esc(x.name)}</b><small>${x.fresh ? '<em>New</em> · ' : ''}${esc(x.size)}${x.versions > 1 ? ` · ${x.versions} versions` : ''}${x.busy ? ' · <em>In progress</em>' : ''}</small><small class="ly-fl">${esc(x.fields.join(', '))}</small></button><span class="ly-ca"><button type="button" class="btn ghost icon sm" data-th="edit" data-k="${esc(x.k)}" title="What changes in this layout" aria-label="What changes in ${esc(x.name)}">${ic('pencil', 16)}</button>${x.removable ? `<button type="button" class="btn ghost icon sm" data-th="remove" data-k="${esc(x.k)}" title="Remove this layout" aria-label="Remove ${esc(x.name)}">${ic('trash', 16)}</button>` : ''}</span></div>`;
  if (!layouts.length) return `<div class="ly-none">${ic('slides', 28)}<b>No layouts yet</b><p class="sm-t muted">Select designs you make again and again, then press <b>Make layouts</b>. Studio finds what changes in them.</p>${go}</div>`;
  return `<div class="th-grid">${layouts.map(card).join('')}</div><div class="ly-more2"><p class="sm-t muted">For another one, select designs in Studio, then press Make layouts.</p>${go}</div>`;
}
export function foundText(found) {
  const made = found.filter((x) => !x.into), into = found.filter((x) => x.into), had = into.filter((x) => !x.versions.length), n = made.reduce((s, x) => s + x.from.length, 0); if (!found.length) return 'No text found in these designs: a layout needs at least one';
  return [...(made.length ? [`${plural(made.length, 'layout')} found in ${plural(n, 'design')}`] : []), ...into.filter((x) => x.versions.length).map((x) => `${plural(x.versions.length, 'version')} added to “${x.name}”`), ...(had.length > 1 ? [`${plural(had.reduce((s, x) => s + x.from.length, 0), 'design')} fit layouts you already have`] : had.map((x) => `Already in “${x.name}”`))].join('. ');
}

/* ---------- step 2: what changes ---------- */
export function fieldsHTML(f, h) {
  const { esc } = h;
  const row = (c) => {
    const words = esc(String(c.words || 'Layer').slice(0, 80)), text = c.kind === 'text', id = esc(c.layer);
    return `<li data-l="${id}"><label class="ly-tick"><input type="checkbox" data-ly-on="${id}" ${c.on ? 'checked' : ''}>${c.swatch || ''}<span dir="auto">${words}</span></label>${!c.on ? '' : `<div class="ly-opts2"><input class="field" data-ly-name="${id}" maxlength="30" dir="auto" value="${esc(c.name)}" aria-label="Name of this field: ${words}">${text
      ? `<select class="field" data-ly-box="${id}" aria-label="Box that follows ${esc(c.name)}"><option value="">No box to resize</option>${f.boxes.map((b) => `<option value="${esc(b.id)}" ${b.id === c.box ? 'selected' : ''}>Resizes “${esc(b.name)}”</option>`).join('')}</select>`
      : `<select class="field" data-ly-kind="${id}" aria-label="Where ${esc(c.name)} comes from"><option value="ai"${c.kind === 'ai' ? ' selected' : ''}>Made by AI</option><option value="own"${c.kind === 'own' ? ' selected' : ''}>Uploaded for each design</option></select>`}</div>`}</li>`;
  };
  return `<div class="th-form"><div class="th-pv">${f.preview}</div><div class="th-fs">
    ${(f.editions || []).length > 1 ? `<label class="th-f"><span>Version to check</span><select class="field" id="lyEd">${f.editions.map((v) => `<option value="${esc(v.id)}" ${v.id === f.vkey ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label>` : ''}
    <label class="th-f"><span>Name</span><input class="field" id="lyName" maxlength="80" dir="auto" value="${esc(f.name)}"></label>
    <fieldset class="ly-what"><legend>What changes in each design?</legend><ul>${f.cands.map(row).join('')}</ul></fieldset>
    <div id="lyProbs">${probsHTML(f, h)}</div></div></div>`;
}
export function probsHTML(f, h) {
  const { esc } = h, all = [...(f.name.trim() ? [] : ['Give it a name']), ...f.probs];
  return all.map((p) => warn(esc(p), h)).join('') + (all.length ? '' : f.lacks.map((p) => `<div class="note"><span>${esc(p)}</span></div>`).join(''))
    + `<div class="th-acts"><button type="button" class="btn primary" data-th="saveForm" ${all.length ? 'disabled' : ''}>Save layout</button></div>`;
}

/* ---------- step 3: the table ---------- */
const cell = (r, i, f, k, { esc }) => `<td data-label="${esc(f)}"><textarea class="field" rows="1" dir="auto" data-ly-r="${i}" data-ly-f="${k}" maxlength="600" aria-label="${esc(f)}, row ${i + 1}">${esc(r.values[f] || '')}</textarea></td>`;
export function rowsHTML({ fields, versions, rows, axis = 'Version' }, from, h) {
  const { ic, esc } = h;
  return rows.slice(from).map((r, n) => { const i = from + n; return `<tr>${fields.map((f, k) => cell(r, i, f, k, h)).join('')}${versions.length > 1 ? `<td data-label="${esc(axis)}"><select class="field" data-ly-v="${i}" aria-label="${esc(axis)}, row ${i + 1}">${versions.map((v) => `<option value="${esc(v.id)}" ${v.id === r.version ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></td>` : ''}<td class="ly-x"><button type="button" class="btn ghost icon sm" data-th="delRow" data-i="${i}" aria-label="Remove row ${i + 1}">${ic('x', 15)}</button></td></tr>`; }).join('');
}
export function tableHTML(st, h) {
  return `<p class="sm-t muted">One row makes one design. Type, or paste rows from Excel or Google Sheets. An empty cell hides that text. <button type="button" class="ly-link" data-th="edit" data-k="${h.esc(st.lid || '')}">What changes in this layout?</button></p>
    <div class="ly-tw"><table class="ly-t"><thead><tr>${st.fields.map((f) => `<th scope="col">${h.esc(f)}</th>`).join('')}${st.versions.length > 1 ? `<th scope="col">${h.esc(st.axis || 'Version')}</th>` : ''}<th class="ly-x"><span class="ly-sr">Remove</span></th></tr></thead><tbody id="lyRows">${rowsHTML(st, 0, h)}</tbody></table></div><div id="lyFoot"></div>`;
}
export function tableFootHTML({ count, over, max, ai, models, model, left }, h) {
  const has = models && models.length, wait = ai && !models;
  return (over ? warn(`Only the first ${max} are used now. The other ${over} stay here for the next time.`, h) : '')
    + (ai && has && left != null && left < count * 2 ? warn(`${plural(left, 'image')} left this hour. Every design gets one picture before any gets a second.`, h) : '')
    + (ai && models && !has ? `<div class="note">${h.ic('image', 16)}<span>No image model yet (Settings → AI images). You can go on with your own pictures.</span></div>` : '')
    + `<div class="th-acts">${ai && has && models.length > 1 ? `<label class="th-model"><span>Images by</span><select class="field" id="lyModel">${models.map((p) => `<option value="${p}" ${p === model ? 'selected' : ''}>${MODELS[p][0]} · ${MODELS[p][1]}</option>`).join('')}</select></label>` : ''}<span class="grow"></span><button type="button" class="btn primary" data-th="create" ${count && !wait ? '' : 'disabled'}>${count ? `Create ${plural(count, 'design')}` : 'Create designs'}</button></div>`;
}

/* ---------- step 4: results ---------- */
/** ai(item): its version has a picture made by AI */
export const ready = (items, ai) => items.filter((it) => it.options[it.pick].state === 'done' && (!ai(it) || it.options[it.pick].url));
/** Designs across on a wide screen (with AI a design takes two places) */
export const columnsFor = (r, ai) => (ai ? (r > 1.3 ? 1 : 2) : r > 1.3 ? 2 : r > 0.7 ? 3 : 4);
export function optionsHTML(it, { previews, long, gone, ai }, { ic, esc }) {
  const copy = (i, name) => `<button type="button" class="btn ghost sm" data-th="copy" data-id="${esc(it.id)}" data-i="${i}" aria-label="Copy image${name}">${ic('copy', 15)}Copy image</button>`;
  const tell = gone ? `<p class="th-long" role="alert">${ic('alert', 15)}This layout was deleted. Choose another version.</p>` : long.map((f) => `<p class="th-long" role="alert">${ic('alert', 15)}Shorten the ${esc(f)}: it is too long for this layout.</p>`).join('');
  if (!ai) return `<div class="th-opt"><span class="th-pv" data-ly-pv="0">${previews[0]}</span>${gone ? '' : `<div class="th-oa">${copy(0, '')}</div>`}</div>${tell}`;
  return it.options.map((o, i) => {
    const L = 'AB'[i], wait = o.state === 'wait' || o.state === 'busy', none = !o.url;
    return `<div class="th-opt${it.pick === i ? ' on' : ''}${none ? ' none' : ''}"><label><input type="radio" name="o-${esc(it.id)}" data-th-o="${esc(it.id)}" value="${i}" ${it.pick === i ? 'checked' : ''} aria-label="Option ${L}"><span class="th-pv" data-ly-pv="${i}">${previews[i]}${wait ? '<i class="th-sh"></i>' : ''}<em>${it.pick === i ? ic('check', 13) : ''}${L}</em></span></label>
      ${wait ? `<p class="th-st" role="status"><i class="spin"></i>${o.state === 'busy' ? 'Making the picture…' : 'Waiting…'}</p>` : o.error ? `<p class="th-st bad" role="alert">${esc(o.error)}</p>` : ''}
      <div class="th-oa">${none || gone ? '' : copy(i, ' ' + L)}<button type="button" class="btn ghost sm" data-th="again" data-id="${esc(it.id)}" data-i="${i}" ${wait ? 'disabled' : ''}>${ic('refresh', 15)}${o.state === 'error' ? 'Try again' : 'New picture'}</button><button type="button" class="btn ghost sm" data-th="upload" data-id="${esc(it.id)}" data-i="${i}" aria-label="Upload a picture for option ${L}">${ic('upload', 15)}Upload</button></div></div>`;
  }).join('') + tell;
}
function versionPick(it, versions, axis, { esc }) {
  if (versions.length < 2) return '';
  if (versions.length > 4) return `<select class="field th-sel" data-th-v="${esc(it.id)}" aria-label="${esc(axis)}">${versions.map((v) => `<option value="${esc(v.id)}" ${v.id === it.version ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select>`;
  return `<div class="th-seg" role="radiogroup" aria-label="${esc(axis)}">${versions.map((v) => `<label><input type="radio" name="v-${esc(it.id)}" data-th-v="${esc(it.id)}" value="${esc(v.id)}" ${v.id === it.version ? 'checked' : ''}><span dir="auto">${esc(v.name)}</span></label>`).join('')}</div>`;
}
export function editHTML(it, { texts, own, versions, axis = 'Version' }, h) {
  const { ic, esc } = h, box = (f) => `<textarea class="field" rows="1" dir="auto" maxlength="600" data-th-t="${esc(it.id)}" data-f="${esc(f)}" aria-label="${esc(f)}">${esc(it.values[f] || '')}</textarea>`, more = texts.slice(1);
  return `<div class="th-ih">${texts.length ? box(texts[0]) : ''}${versionPick(it, versions, axis, h)}</div>`
    + (more.length ? `<details class="ly-more"><summary>Edit the other ${more.length === 1 ? 'text' : 'texts'}</summary>${more.map((f) => `<label class="th-f"><span>${esc(f)}</span>${box(f)}</label>`).join('')}</details>` : '')
    + (own.length ? `<div class="th-oa">${own.map((f) => `<button type="button" class="btn ghost sm" data-th="own" data-id="${esc(it.id)}" data-f="${esc(f)}">${ic('upload', 15)}Upload ${esc(f)}</button>`).join('')}</div>` : '');
}
export const footHTML = ({ fresh, total }, { ic }) => `<button type="button" class="btn ghost" data-th="over">Start over</button><span class="grow"></span><button type="button" class="btn secondary" data-th="download" ${total ? '' : 'disabled'}>${ic('download', 16)}Download PNG</button><button type="button" class="btn primary" data-th="save" ${fresh ? '' : 'disabled'}>${fresh ? `Save ${fresh} to Designs` : total ? 'Saved' : 'Save to Designs'}</button>`;

export const saveName = (title) => plain(title).slice(0, 120);
/** One .png per design: no character a system refuses, never twice the same */
export function fileNames(titles) {
  const seen = new Map();
  return titles.map((t) => { const b = plain(t).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').slice(0, 80).replace(/^[.\s]+|[.\s]+$/g, '') || 'design', k = b.toLowerCase(), n = (seen.get(k) || 0) + 1; seen.set(k, n); return `${b}${n > 1 ? ' ' + n : ''}.png`; });
}

/* ============================================================ */
export function installLayouts(ctx) {
  const { S, ACT, RT, ED, ic, esc, api, brand, toast, modal, busy, canEdit, rerender, createDesign, reIdPage, ensureRatio, RATIOS, thumb, textHeight, syncTree, readImage, tplApi, tplDraft, persist, uid, save, curP, scope } = ctx;
  const { document, window } = scope, h = { ic, esc }, $ = (q, r = document) => r.querySelector(q), copy = (x) => JSON.parse(JSON.stringify(x));
  const runs = new Map(), drafts = new Map(), slots = createSlots(); // brand + layout → { run, saved, rest, ai } ; its table
  const W = { el: null, close: null, step: 'pick', bid: null, lid: null, form: null, fresh: new Set(), models: null, model: null };
  const pages = new Map(), typing = new Map(); // what a preview shows → the built page ; texts being typed, applied after a pause or before they are used
  const open = () => W.el && W.el.isConnected, B = () => S.brands.find((b) => b.id === W.bid) || brand(), key = (lid = W.lid) => W.bid + '|' + lid, mine = () => runs.get(key());
  const layout = (b = B(), lid = W.lid) => layoutsIn(b).find((l) => l.id === lid), sizeOf = (r) => RATIOS[ensureRatio(r)] || [1080, 1080], sizeText = (r) => sizeOf(r).join(' × ');

  /* ---------- pages ---------- */
  const revs = new WeakMap();
  /** A version's content as a short key, once per save (a save replaces its layers) */
  const rev = (v) => { if (!v) return 0; if (!revs.has(v.layers)) { const x = JSON.stringify([v.bg, v.layers]); let n = 5381; for (let i = 0; i < x.length; i++) n = ((n * 33) ^ x.charCodeAt(i)) >>> 0; revs.set(v.layers, n); } return revs.get(v.layers); };
  let ruler = null;
  /** The width of a text's last line, as the browser breaks it */
  function lastLine(t) {
    if (!ruler || !ruler.isConnected) { ruler = document.createElement('div'); ruler.setAttribute('aria-hidden', 'true'); document.body.append(ruler); }
    ruler.style.cssText = `position:absolute;left:-10000px;top:0;visibility:hidden;width:${t.w}px;font:${t.it ? 'italic ' : ''}${t.weight || 400} ${t.size}px/${t.lh || 1.2} '${t.font}',sans-serif;letter-spacing:${t.ls || 0}px;direction:${t.dir || 'ltr'};white-space:pre-wrap;word-break:break-word;${t.up ? 'text-transform:uppercase;' : ''}`; ruler.textContent = t.text;
    const r = document.createRange(); r.selectNodeContents(ruler); const L = [...r.getClientRects()].filter((x) => x.width > 0); if (!L.length) return 0; const y = Math.max(...L.map((x) => x.top)), line = L.filter((x) => y - x.top < t.size / 2); return Math.max(...line.map((x) => x.right)) - Math.min(...line.map((x) => x.left));
  }
  const versionOf = (l, it) => l && l.versions.find((v) => v.id === it.version);
  function pageOf(l, it, i) {
    const v = versionOf(l, it); if (!v) return { page: { bg: '#0b1220', layers: [] }, long: [], gone: true, ratio: (l && l.ratio) || '1:1' };
    const F = fieldsOf(v.layers), ai = F.find((f) => f.kind === 'ai'), url = it.options[i].url, blank = Object.fromEntries(F.filter((f) => f.kind === 'text').map((f) => [f.name, ''])), k = JSON.stringify([v.id, rev(v), it.values, it.own, url]); if (pages.has(k)) return pages.get(k);
    const r = { ...buildPage(v, { values: { ...blank, ...it.values }, pictures: { ...it.own, ...(ai && url ? { [ai.name]: url } : {}) } }, textHeight, sizeOf(v.ratio), syncTree, { arabicFont: (B().fonts || {}).arabic || 'Cairo', lastLine }), ratio: v.ratio };
    if (pages.size > 160) pages.clear(); pages.set(k, r); return r;
  }
  /** The item's version has a picture made by AI (another version may not) */
  const wantsAi = (l, it) => { const v = versionOf(l, it); return !!v && fieldsOf(v.layers).some((f) => f.kind === 'ai'); };
  const keyOf = (l, it) => JSON.stringify([it.version, rev(versionOf(l, it)), it.values, it.own, it.options[it.pick].url]);
  // a font that arrives changes the measures: build again
  try { document.fonts.addEventListener('loadingdone', () => { pages.clear(); if (open() && W.step === 'results') mine().run.items.forEach((it) => drawOptions(it.id)); }); } catch (e) { /* no font events */ }
  async function fontsOf(l, it, i = it.pick) { if (!document.fonts) return; await Promise.all(pageOf(l, it, i).page.layers.filter((t) => t.type === 'text' && !t.hidden && t.font).map((t) => document.fonts.load(`${t.weight || 400} ${t.size || 40}px '${t.font}'`, String(t.text || 'A')).catch(() => {}))); }

  /* ---------- the window ---------- */
  function show(step, p = {}) {
    if (!canEdit()) return; const b = brand(), from = document.activeElement; if (open()) W.close();
    Object.assign(W, { bid: b.id, lid: null, form: null, fresh: new Set(), ...p, step });
    W.close = modal(`<div class="mh"><button type="button" class="btn ghost icon sm" data-th="back" id="lyBack" aria-label="All layouts" title="All layouts">${ic('chevL', 18)}</button><h2 id="thH"></h2><button type="button" class="btn ghost icon sm" data-close aria-label="Close">${ic('x')}</button></div><div class="mb th"></div><div class="mf th-foot" hidden></div>`, { onMount: (bg) => { W.el = bg; const m = $('.modal', bg); m.classList.add('xl'); m.setAttribute('aria-labelledby', 'thH'); m.tabIndex = -1; wire(bg); }, onClose: () => { flush(); W.el = null; if (from && from.isConnected && from.focus) from.focus({ preventScroll: true }); } });
    draw();
  }
  async function models() { try { W.models = await RT.aiImage.ready(true); } catch (e) { W.models = W.models || []; toast(e.message); } if (!W.models.includes(W.model)) W.model = modelsFor(W.models, false, null).cur; if (open() && W.step === 'fill') drawFill(); }
  function draw() {
    if (!open()) return; const mb = $('.mb', W.el), b = B(), all = layoutsIn(b), l = layout(b); if ((W.step === 'fill' || W.step === 'results') && !l) W.step = 'pick';
    $('#thH', W.el).textContent = W.step === 'form' ? 'What changes?' : W.step === 'pick' ? 'Layouts' : l.name; $('#lyBack', W.el).hidden = W.step === 'pick'; $('.mf', W.el).hidden = W.step !== 'results';
    if (W.step === 'pick') {
      const pv = (p, r) => thumb(p, r, 220, 190), names = (x) => [...x.fields.filter((f) => f.kind === 'text').map((f) => f.name), ...(x.versions.length > 1 ? [x.axis] : []), ...x.fields.filter((f) => f.kind !== 'text').map((f) => f.name)];
      mb.innerHTML = pickHTML({ layouts: all.map((x) => ({ k: x.id, name: x.name, size: sizeText(x.ratio), fields: names(x), versions: x.versions.length, busy: runs.has(key(x.id)), fresh: W.fresh.has(x.id), removable: x.id !== 'thumbs', preview: pv(x.versions[0], ensureRatio(x.ratio)) })) }, h);
    } else if (W.step === 'form') drawForm();
    else if (W.step === 'fill') { mb.innerHTML = tableHTML(table(l), h); drawFill(); if (hasAi(l)) models(); } else {
      const n = columnsFor(aspect(l.ratio), mine().ai), facts = { texts: l.fields.filter((f) => f.kind === 'text').map((f) => f.name), own: l.fields.filter((f) => f.kind === 'own').map((f) => f.name), versions: l.versions, axis: l.axis };
      mb.innerHTML = `<div class="ly-res ly-c${n}">${mine().run.items.map((it) => { const e = editHTML(it, facts, h), o = `<div class="th-opts${mine().ai ? '' : ' one'}" ${mine().ai ? 'role="radiogroup" aria-label="Options"' : ''}></div>`; return `<article class="th-item" data-item="${esc(it.id)}">${mine().ai ? e + o : o + e}</article>`; }).join('')}</div>`;
      mine().run.items.forEach((it) => drawOptions(it.id)); drawFoot();
    }
    mb.scrollTop = 0; ($('#lyName', mb) || $('#lyRows textarea', mb) || $('.modal', W.el)).focus({ preventScroll: true }); // Escape and Tab start inside the window
  }
  const aspect = (r) => { const s = sizeOf(r); return s[0] / s[1]; };

  /* ---------- what changes ---------- */
  /** The pages of these designs, with the versions of each */
  function pagesOf(designs, all) {
    const out = [], seen = new Set(); designs.flatMap((d) => [d, ...all.filter((x) => x.vOf === d.id)]).forEach((d) => { if (seen.has(d.id) || d.footage || d.motion) return; seen.add(d.id); d.pages.forEach((p, i) => { if (!p.live && p.layers.length) out.push({ name: d.name + (d.pages.length > 1 ? ` · ${i + 1}` : ''), ratio: ensureRatio(d.ratio), page: p, family: d.pages.length > 1 ? '' : d.vOf || d.id }); }); }); return out;
  }
  /** A template's other versions, to see what a colour changes and what the words do */
  const alsoOf = (t) => (t.versions || []).filter((v) => !v.live).map((v) => ({ name: v.name, ratio: ensureRatio(v.ratio || t.ratio), page: { bg: v.bg, layers: v.layers || [] } }));
  /** Asks before layouts already there are made again */
  const askAgain = (old) => new Promise((ok) => {
    let yes = false; const names = old.map((l) => `“${esc(l.name)}”`).join(' and ');
    modal(`<div class="mh"><h2>Make ${old.length > 1 ? 'these layouts' : 'this layout'} again?</h2></div><div class="mb"><p class="sm-t">Some of these designs are in ${names} already, and Studio now finds something better. Making ${old.length > 1 ? 'them' : 'it'} again replaces ${old.length > 1 ? 'them' : 'it'}: names and choices you changed there, and rows not saved yet, are lost. Designs already saved stay.</p></div><div class="mf"><button type="button" class="btn secondary" data-close>Keep ${old.length > 1 ? 'them' : 'it'}</button><button type="button" class="btn primary" id="lyAgain">Make again</button></div>`, { onMount: (bg, close) => { const g = $('#lyAgain', bg); bg.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); }); g.addEventListener('click', () => { yes = true; close(); }); g.focus(); }, onClose: () => ok(yes) });
  });
  /** Finds the layouts of these designs, saves them, then opens the only one, or shows them all */
  async function detect(list) {
    const b = B(), bid = b.id, had = layoutsIn(b), taken = (b.templates || []).map((t) => t.name), ids = [], bare = (L) => L.map(({ fld, fk, fbox, fvn, ...l }) => l);
    let found = detectLayouts(list, { size: sizeOf, layouts: had, taken }), replaced = []; if (!found.length) return toast(foundText(found));
    // layouts Studio made from such designs: are they what it would make now, with all of them together?
    const ours = had.filter((l) => l.id !== 'thumbs' && (b.templates.find((t) => t.id === l.id) || {}).category === 'Layouts' && !tplDraft(l.id) && list.some((d) => fits(d, l, sizeOf)));
    if (ours.length) {
      const all = [...list, ...ours.flatMap((l) => l.versions.map((v) => ({ name: v.raw, ratio: v.ratio, page: { bg: v.bg, layers: bare(v.layers) } })))], again = detectLayouts(all, { size: sizeOf, layouts: had.filter((l) => !ours.includes(l)), taken: taken.filter((n) => !ours.some((l) => l.name === n)) });
      const sig = (fields, names) => [...fields.map((f) => f.name).sort(), '|', ...names].join(), now = again.filter((f) => !f.into), same = now.length === ours.length && ours.every((l) => now.some((f) => sig(fieldsOf(f.versions[0].layers), []) === sig(l.fields, []) && l.versions.every((v) => f.versions.some((x) => x.name === v.raw)) ));
      if (!same && await askAgain(ours)) { list = all; found = again; replaced = ours; } if (!open() || W.bid !== bid) return;
    }
    const fresh = (v, name) => { const L = reIdPage({ layers: copy(v.layers) }).layers; if (name) { const x = L.find((l) => l.fld); if (x) x.fvn = name; } return L; };
    try {
      await persist.flush(); // a brand created a moment ago must exist on the server first
      for (const f of found) {
        const [v0, ...more] = f.versions, as = (v) => ({ id: 'v' + uid(), name: v.name, ratio: v.ratio, bg: v.bg, layers: fresh(v) }), src = f.from.length === 1 && list[f.from[0]].tid;
        if (f.into === 'thumbs') for (const v of f.versions) { const body = { id: 't' + uid(), name: v.name, category: THUMBS, ratio: v.ratio, bg: v.bg, layers: fresh(v) }; b.templates = [...b.templates, (await tplApi(b, '', { method: 'POST', body })) || body]; }
        else if (f.into) { if (f.versions.length && tplDraft(f.into)) throw new Error(`“${f.name}”: ${DRAFT}`); for (const v of f.versions) { const r = await tplApi(b, `/${encodeURIComponent(f.into)}/versions`, { method: 'POST', body: as(v) }), t = b.templates.find((x) => x.id === f.into); t.versions = (r && r.versions) || t.versions; } }
        else if (src) { if (tplDraft(src)) throw new Error(`“${f.name}”: ${DRAFT}`); const t = b.templates.find((x) => x.id === src), body = { layers: v0.layers, ...((t.versions || []).length ? { versions: t.versions.map((v) => (v.live ? v : { ...v, layers: transfer(v0.layers, v.layers || []) })) } : {}) }; Object.assign(t, (await tplApi(b, '/' + encodeURIComponent(src), { method: 'PATCH', body })) || body); ids.push(src); }
        else { const body = { id: 't' + uid(), name: f.name, category: 'Layouts', ratio: f.ratio, bg: v0.bg, layers: fresh(v0, more.length ? v0.name : ''), ...(more.length ? { versions: more.map(as) } : {}) }; b.templates = [(await tplApi(b, '', { method: 'POST', body })) || body, ...b.templates]; ids.push(body.id); }
        if (f.into) ids.push(f.into);
      }
      for (const l of replaced) { await tplApi(b, '/' + encodeURIComponent(l.id), { method: 'DELETE' }); b.templates = b.templates.filter((t) => t.id !== l.id); const m = runs.get(bid + '|' + l.id); if (m) m.run.stop(); runs.delete(bid + '|' + l.id); drafts.delete(bid + '|' + l.id); }
      toast(foundText(found));
    } catch (e) { toast('Could not save the layouts: ' + e.message); }
    save(); if (!open() || W.bid !== bid) return; W.fresh = new Set(ids.filter((x) => !found.some((f) => f.into === x && !f.versions.length))); if (ids.length === 1) { W.lid = ids[0]; W.step = runs.has(key()) ? 'results' : 'fill'; } else W.step = 'pick'; draw();
  }
  const swatch = (l) => (l && l.type !== 'text' ? `<i class="ly-sw" style="background:${esc(String(l.fill || ''))}"></i>` : '');
  /** A form: { name, ratio, bg, layers, cands, tid, vid?, editions, vkey } */
  function makeForm(p) {
    const layers = copy(p.layers), size = sizeOf(p.ratio), cands = candidates(layers, size).map((c) => { const l = layers.find((x) => x.id === c.layer); return { ...c, words: c.kind === 'text' ? plain(l.text) : l.name || 'Picture', swatch: swatch(l) }; });
    return { ...p, from: p.layers, layers, cands, boxes: boxesFor(layers).map((l) => ({ id: l.id, name: String(l.name || 'Box').slice(0, 30) })), probs: [], lacks: [] };
  }
  const extra = (l, names) => { const has = new Set(l.versions.flatMap((v) => fieldsOf(v.layers).map((x) => x.name))); return [...names].filter((n) => !has.has(n)).map((n) => `Only this version has ${n}. Use the same name as in the others to share a column`); };
  const DRAFT = 'it has edits not saved to the template yet. Open it, then save or discard them first';
  function check() {
    const f = W.form, on = f.cands.filter((c) => c.on); f.probs = problems(on); f.lacks = []; if (f.probs.length) return; const names = new Set(on.map((c) => c.name.trim()));
    if (f.editions.length > 1 && (f.vid || f.lid === 'thumbs')) f.lacks = extra({ versions: f.editions.filter((v) => v.id !== f.vkey) }, names);
    else if (!f.vid) f.lacks = others(f).flatMap((v) => { const has = new Set(fieldsOf(v.layers).map((x) => x.name)); return [...names].filter((n) => !has.has(n)).map((n) => `${v.name} has no ${n}: it is left out there`); });
  }
  /** The other versions of the template being changed, marked like it: their own marks stay when they name the same fields */
  function others(f) {
    const t = B().templates.find((x) => x.id === f.tid), marked = withFields(f.layers, f.cands.filter((c) => c.on)), sig = (L) => fieldsOf(L).map((x) => `${x.name}/${x.kind}`).sort().join('|');
    return ((t && t.versions) || []).filter((v) => !v.live).map((v) => ({ ...v, layers: sig(v.layers) === sig(marked) ? v.layers : transfer(marked, v.layers || []) }));
  }
  function drawForm(at) {
    const f = W.form, size = sizeOf(f.ratio), pc = (v, t) => Math.max(0, Math.min(100, (v / t) * 100)), wide = Math.min(480, window.innerWidth - 72); check();
    f.preview = thumb({ bg: f.bg, layers: f.layers }, ensureRatio(f.ratio), wide, 520) + f.cands.filter((c) => c.on).map((c) => { const l = f.layers.find((x) => x.id === c.layer), x = pc(l.x, size[0]), y = pc(l.y, size[1]); return `<i class="th-ol ${c.kind === 'text' ? 'title' : 'bg'}" data-ol="${esc(c.layer)}" style="left:${x}%;top:${y}%;width:${pc(l.x + l.w, size[0]) - x}%;height:${pc(l.y + l.h, size[1]) - y}%"><b>${esc(c.name)}</b></i>`; }).join('');
    $('.mb', W.el).innerHTML = fieldsHTML(f, h); if (at) { const x = $(at, W.el); if (x) x.focus({ preventScroll: true }); }
  }
  async function saveForm(btn) {
    const b = B(), f = W.form, name = f.name.trim().slice(0, 80), on = f.cands.filter((c) => c.on); if (!name || problems(on).length) return; busy(btn, true, 'Saving…');
    const layers = withFields(f.layers, on), t = b.templates.find((x) => x.id === f.tid), lid = f.lid;
    try {
      if (!t) throw new Error('this template was deleted'); if (tplDraft(f.tid)) throw new Error(DRAFT); await persist.flush();
      const body = f.vid ? { versions: t.versions.map((v) => (v.id === f.vid ? { ...v, name, layers } : v)) } : { name, layers, ...((t.versions || []).length ? { versions: (() => { const o = new Map(others(f).map((v) => [v.id, v])); return t.versions.map((v) => o.get(v.id) || v); })() } : {}) };
      Object.assign(t, (await tplApi(b, '/' + encodeURIComponent(t.id), { method: 'PATCH', body })) || body);
      // a renamed field keeps what was typed in the table and in the designs being made
      const was = new Map(fieldsOf(f.from).map((x) => [x.layer, x.name])), names = new Map(on.filter((c) => was.has(c.layer) && was.get(c.layer) !== c.name.trim()).map((c) => [was.get(c.layer), c.name.trim()])), k = key(lid);
      if (names.size) { if (drafts.has(k)) drafts.get(k).rows.forEach((r) => { r.values = renamed(r.values, names); }); if (runs.has(k)) runs.get(k).run.rename(names); }
      save(); W.form = null; toast(`${name}: layout saved`); W.lid = lid; W.step = runs.has(key()) ? 'results' : 'fill'; draw();
    } catch (e) { busy(btn, false); toast('Could not save the layout: ' + e.message); }
  }

  /* ---------- the table ---------- */
  function table(l) {
    let d = drafts.get(key()); if (!d) drafts.set(key(), (d = { rows: [] }));
    const ids = new Set(l.versions.map((v) => v.id)); d.rows.forEach((r) => { if (!ids.has(r.version)) r.version = l.versions[0].id; });
    const max = MAX_ROWS[hasAi(l) ? 'ai' : 'text'], filled = (r) => Object.values(r.values).some((v) => String(v).trim()); while (d.rows.length < 3 || filled(d.rows[d.rows.length - 1])) d.rows.push({ values: {}, version: (d.rows[d.rows.length - 1] || { version: l.versions[0].id }).version });
    return { lid: l.id, fields: l.fields.filter((f) => f.kind === 'text').map((f) => f.name), versions: l.versions, axis: l.axis, rows: d.rows, max };
  }
  function drawFill() { const l = layout(), t = l && table(l), foot = $('#lyFoot', W.el); if (!t || !foot) return; const c = cleanRows(t.rows.map((r) => pickFields(r, t.fields)), t.max), ai = hasAi(l); foot.innerHTML = tableFootHTML({ count: c.rows.length, over: c.over, max: t.max, ai, models: W.models, model: W.model, left: ai ? RT.aiImage.left() : null }, h); const n = W.el.querySelectorAll('#lyRows tr').length; if (n < t.rows.length) $('#lyRows', W.el).insertAdjacentHTML('beforeend', rowsHTML(t, n, h)); }
  /** A row in the order of the layout's texts, every one given: an empty cell hides its text */
  const pickFields = (r, fields) => ({ version: r.version, values: Object.fromEntries(fields.map((f) => [f, r.values[f] || ''])) });
  function paste(e) {
    const t = e.target; if (!('lyF' in (t.dataset || {}))) return; const text = e.clipboardData && e.clipboardData.getData('text/plain'); if (!text || !/[\t\n]/.test(text.trim())) return; // one value: an ordinary paste
    e.preventDefault(); const l = layout(), T = table(l), at = +t.dataset.lyR, from = +t.dataset.lyF, rows = fillRows(parseCells(text), T.fields.slice(from), l.versions, l.axis);
    rows.forEach((r, i) => { const old = T.rows[at + i]; T.rows[at + i] = { values: { ...(old ? old.values : {}), ...r.values }, version: r.version || (old || T.rows[at - 1] || T.rows[0]).version }; }); draw(); const x = $(`[data-ly-r="${at + rows.length - 1}"][data-ly-f="${from}"]`, W.el); if (x) x.focus();
  }

  /* ---------- results ---------- */
  function widths(l, ai) { const full = Math.min(1072, window.innerWidth - (window.innerWidth > 860 ? 80 : 32)), r = aspect(l.ratio), n = window.innerWidth < 620 ? 1 : window.innerWidth < 960 ? Math.min(2, columnsFor(r, ai)) : columnsFor(r, ai), cellW = (full - 28 * (n - 1)) / n; return Math.floor(!ai || (window.innerWidth < 620 && r > 1.3) ? cellW : (cellW - 20) / 2); }
  function drawOptions(id) {
    const m = mine(), l = layout(), row = open() && W.step === 'results' && W.el.querySelector(`[data-item="${id}"]`), it = m && m.run.items.find((x) => x.id === id); if (!row || !it || !l) return;
    const box = $('.th-opts', row), a = document.activeElement, at = a && box.contains(a) ? (a.dataset.thO ? `[data-th-o][value="${it.pick}"]` : `[data-th="${a.dataset.th}"][data-i="${a.dataset.i}"]`) : '', w = widths(l, m.ai), built = it.options.map((o, i) => pageOf(l, it, i));
    box.innerHTML = optionsHTML(it, { previews: built.map((p) => thumb(p.page, ensureRatio(p.ratio), w, 560)), long: built[it.pick].long, gone: built[0].gone, ai: m.ai && (built[0].gone || wantsAi(l, it)) }, h);
    if (at) { const f = box.querySelector(at); if (f) f.focus({ preventScroll: true }); }
  }
  /** What can be saved: finished, with a version that still exists */
  const usable = (m) => { const l = layout(); return ready(m.run.items, (it) => wantsAi(l, it)).filter((it) => versionOf(l, it)); };
  const fresh = (m) => { const l = layout(); return usable(m).filter((it) => !(m.saved.get(it.id) || new Set()).has(keyOf(l, it))); };
  function drawFoot() { const m = mine(); if (open() && m) $('.mf', W.el).innerHTML = footHTML({ fresh: fresh(m).length, total: usable(m).length }, h); }
  const shown = new Map();
  function changed(k) {
    if (!open() || key() !== k || W.step !== 'results') return; // the work goes on; opening the window draws it
    mine().run.items.forEach((it) => { const s = JSON.stringify(it); if (shown.get(it.id) !== s || !$(`[data-item="${it.id}"] .th-opt`, W.el)) { shown.set(it.id, s); drawOptions(it.id); } }); drawFoot();
  }
  /** A picture small enough to show the AI; none when the browser may not read it */
  async function small(url) { try { const i = new window.Image(); i.crossOrigin = 'anonymous'; i.src = url; await i.decode(); const k = Math.min(1, 768 / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(i.naturalWidth * k)); c.height = Math.max(1, Math.round(i.naturalHeight * k)); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); const d = c.toDataURL('image/jpeg', 0.8); return d.length < 600000 ? d : null; } catch (e) { return null; } }
  function create() {
    const b = B(), l = layout(b), t = table(l), k = key(), lid = l.id, c = cleanRows(t.rows.map((r) => pickFields(r, t.fields)), t.max), ai = hasAi(l), model = W.model; if (!c.rows.length) return;
    const about = [b.industry, b.tagline || b.about].filter(Boolean).join(': ').replace(/\s+/g, ' ').slice(0, 200), place = (v) => { const f = fieldsOf(v.layers).find((x) => x.kind === 'ai'), p = f && v.layers.find((x) => x.id === f.layer), s = sizeOf(v.ratio); return p && p.w * p.h < s[0] * s[1] * 0.85 ? { w: p.w, h: p.h } : { w: s[0], h: s[1], spots: freeSpots(v, s) }; }, p0 = ai && place(l.versions.find((v) => fieldsOf(v.layers).some((f) => f.kind === 'ai'))), r0 = ai && p0.w / p0.h;
    // the layout's own backgrounds show the style to follow (one per version, three at most); without them, the brand's words do
    const own = [...new Set(ai ? l.versions.map((v) => { const f = fieldsOf(v.layers).find((x) => x.kind === 'ai'); return f && pictureOf(v.layers.find((x) => x.id === f.layer)); }).filter(Boolean) : [])].slice(0, 3); let refs = null, style = '';
    const look = brandLook(b), palette = brandColors(b);
    const run = createRun({ rows: c.rows.map((r) => ({ ...r, ai: wantsAi(l, r) })), options: ai ? 2 : 1, ai, slots, onChange: () => changed(k),
      scenes: model ? async (texts, avoid) => {
        if (!refs) refs = (await Promise.all(own.map(small))).filter(Boolean);
        const r = await api('/ai/scenes', { method: 'POST', body: { texts, ...(avoid.length ? { avoid } : {}), ...(about ? { about } : {}), ...(look ? { look } : {}), ...(palette.length ? { palette } : {}), ...(refs.length ? { refs } : {}), shape: r0 > 1.2 ? 'wide' : r0 < 0.85 ? 'tall' : 'square', ...((p0.spots || []).length ? { spots: p0.spots } : {}) } }); if (r.style) style = r.style; return r.scenes;
      } : async () => { throw new Error('Upload a picture, or ask an admin to add an image model'); },
      makePicture: (scene, it) => { const x = place(versionOf(layout(b, lid), it) || l.versions[0]); return RT.aiImage.make({ prompt: `${scene} ${style ? `${style.replace(/[.\s]+$/, '')}. ` : ''}Photorealistic, highly detailed, sharp focus on the main subject. No people, no text, letters or numbers in the image.`, w: x.w, h: x.h, provider: model, styled: false }); } });
    runs.set(k, { run, ai, saved: new Map(), rest: c.rest || [] }); W.step = 'results'; run.start(); draw();
  }
  const titleOf = (it) => Object.values(it.values).find((v) => plain(v)) || '';
  async function saveAll(btn) {
    flush(); const b = B(), l = layout(), m = mine(), list = fresh(m); if (!list.length) return; if (S.active !== W.bid) return toast(`Switch back to ${b.name} to save these designs`);
    busy(btn, true, 'Saving…'); await Promise.all(list.map((it) => fontsOf(l, it)));
    for (const it of [...list].reverse()) { // the newest design is first in the list: keep the order of the rows
      const v = versionOf(l, it), p = reIdPage(copy(pageOf(l, it, it.pick).page)); p.layers.forEach((x) => { ['fld', 'fk', 'fbox', 'fvn', 'comp', 'main', 'cv', 'sid', 'ovr'].forEach((k2) => delete x[k2]); }); // a design of its own: a component updated later must not bring the layout's words back
      createDesign({ name: saveName(titleOf(it)) || l.name, ratio: ensureRatio(v.ratio), mutate: (d) => { d.pages = [{ id: uid(), ...p }]; d.fromTpl = v.tid; d.named = true; } });
      m.saved.set(it.id, (m.saved.get(it.id) || new Set()).add(keyOf(l, it)));
    }
    save(); rerender(); drawFoot(); toast(`${plural(list.length, 'design')} saved to Designs`);
  }
  async function pngOf(l, it, i) { await fontsOf(l, it, i); const p = pageOf(l, it, i); return RT.toBlob(await RT.renderPage(p.page, ...sizeOf(p.ratio), 1, false), 'image/png'); }
  const itemOf = (id) => mine() && mine().run.items.find((x) => x.id === id);
  /** The whole design as an image in the clipboard. The browser wants to be asked during the click: the image follows */
  function copyImage(id, i, btn) {
    flush(); const l = layout(), it = itemOf(id); if (!it) return; if (!window.ClipboardItem || !navigator.clipboard || !navigator.clipboard.write) return toast('This browser can’t copy images: download it instead');
    if (btn) busy(btn, true, 'Copying…'); const done = (t) => { if (btn && btn.isConnected) busy(btn, false); toast(t); };
    navigator.clipboard.write([new window.ClipboardItem({ 'image/png': pngOf(l, it, i) })]).then(() => done('Image copied'), (e) => done(e && e.name === 'NotAllowedError' ? 'The browser didn’t allow copying: click the page, then try again' : 'Could not copy the image: download it instead'));
  }
  async function downloadOne(id, i) { flush(); const l = layout(), it = itemOf(id); if (!it) return; try { RT.download(await pngOf(l, it, i), fileNames([titleOf(it) || l.name])[0]); } catch (e) { toast('Could not prepare the download: ' + e.message); } }
  /** Right click on a design: copy or download that very one */
  function menuAt(e) {
    const pv = e.target.closest && e.target.closest('[data-ly-pv]'), row = pv && pv.closest('[data-item]'), it = row && itemOf(row.dataset.item), i = pv && +pv.dataset.lyPv; if (!it || (mine().ai && wantsAi(layout(), it) && !it.options[i].url)) return;
    e.preventDefault(); document.querySelectorAll('#ctx').forEach((x) => x.remove()); const c = document.createElement('div'), off = (ev) => { if (ev.type === 'keydown' ? ev.key === 'Escape' : !c.contains(ev.target)) { if (ev.type === 'keydown') { ev.preventDefault(); ev.stopPropagation(); } gone(); } }, gone = () => { c.remove(); document.removeEventListener('pointerdown', off, true); document.removeEventListener('keydown', off, true); };
    c.className = 'ctx'; c.id = 'ctx'; c.dataset.owner = 'layouts'; c.setAttribute('role', 'menu'); c.innerHTML = [['copy', 'copy', 'Copy image'], ['down', 'download', 'Download PNG']].map(([k, icon, t]) => `<button role="menuitem" data-k="${k}"><span class="ci">${ic(icon, 16)}${t}</span></button>`).join('');
    document.body.append(c); c.style.left = Math.max(8, Math.min(e.clientX, window.innerWidth - c.offsetWidth - 8)) + 'px'; c.style.top = Math.max(8, Math.min(e.clientY, window.innerHeight - c.offsetHeight - 8)) + 'px'; c.querySelector('button').focus();
    c.addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (!b) return; gone(); if (b.dataset.k === 'copy') copyImage(it.id, i); else downloadOne(it.id, i); }); document.addEventListener('pointerdown', off, true); document.addEventListener('keydown', off, true);
  }
  async function downloadAll(btn) {
    flush(); const l = layout(), list = usable(mine()), names = fileNames(list.map(titleOf)); if (!list.length) return; busy(btn, true, 'Preparing…');
    try {
      const out = []; for (const [i, it] of list.entries()) out.push({ name: names[i], blob: await pngOf(l, it, it.pick) });
      if (out.length === 1) RT.download(out[0].blob, out[0].name);
      else RT.download(RT.zipStore(await Promise.all(out.map(async (f) => ({ name: f.name, data: new Uint8Array(await f.blob.arrayBuffer()) })))), fileNames([l.name])[0].replace(/png$/, 'zip'));
    } catch (e) { toast('Could not prepare the download: ' + e.message); }
    busy(btn, false); drawFoot();
  }
  function upload(put) {
    const f = document.createElement('input'); f.type = 'file'; f.accept = 'image/png,image/jpeg,image/webp';
    f.onchange = () => { if (!f.files[0]) return; toast('Uploading…'); readImage(f.files[0], 2400, async (src) => { try { put((await api('/media/assets', { method: 'POST', body: { dataUrl: src } })).url); } catch (e) { toast('Could not upload the picture: ' + e.message); } }); };
    f.click();
  }

  /* ---------- events ---------- */
  function flush() { [...typing.values()].forEach((x) => { window.clearTimeout(x.at); x.run.set(x.id, { values: { [x.f]: x.v.trim() } }); }); typing.clear(); }
  const act = {
    back: () => { flush(); W.form = null; W.step = 'pick'; draw(); }, 
    open: (el) => { W.lid = el.dataset.k; W.step = runs.has(key()) ? 'results' : 'fill'; draw(); },
    edit: (el) => edit(el.dataset.k),
    select: () => { W.close(); ACT.selDesigns(); }, remove: (el) => removeLayout(el.dataset.k),
    saveForm, create, save: saveAll, download: downloadAll, copy: (el) => copyImage(el.dataset.id, +el.dataset.i, el), again: (el) => { flush(); mine().run.retry(el.dataset.id, +el.dataset.i); },
    upload: (el) => { const r = mine().run; upload((url) => r.setPicture(el.dataset.id, +el.dataset.i, url)); }, own: (el) => { const r = mine().run; upload((url) => r.setOwn(el.dataset.id, el.dataset.f, url)); },
    delRow: (el) => { const i = +el.dataset.i; drafts.get(key()).rows.splice(i, 1); draw(); const x = $(`[data-ly-r="${i}"]`, W.el); if (x) x.focus(); },
    over: () => {
      const m = mine(), go = () => { m.run.stop(); runs.delete(key()); drafts.set(key(), { rows: m.rest }); W.step = 'fill'; draw(); }, n = fresh(m).length; if (!n) return go();
      modal(`<div class="mh"><h2>Start over?</h2></div><div class="mb"><p class="sm-t">${plural(n, 'design')} not saved yet will be lost.</p></div><div class="mf"><button type="button" class="btn secondary" data-close>Keep them</button><button type="button" class="btn danger" id="thOver">Start over</button></div>`, { onMount: (bg, close) => { const g = $('#thOver', bg); g.addEventListener('click', () => { close(); go(); }); g.focus(); bg.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); }); } });
    },
  };
  function edit(lid, vkey) { const l = layout(B(), lid); if (!l) return; const v = l.versions.find((x) => x.id === vkey) || l.versions[0]; W.form = { ...makeForm({ ...v, name: v.vid || lid === 'thumbs' ? v.raw : l.name }), editions: l.versions, vkey: v.id, lid }; W.step = 'form'; draw(); }
  /** A layout found by Studio goes; a template of the person's own only stops being a layout */
  function removeLayout(lid) {
    const b = B(), t = b.templates.find((x) => x.id === lid); if (!t) return; const ours = t.category === 'Layouts';
    modal(`<div class="mh"><h2>Remove “${esc(t.name)}”?</h2></div><div class="mb"><p class="sm-t">${ours ? 'The layout and its versions are deleted. This can’t be undone.' : 'The template stays in your brand kit, it only stops being a layout.'} Designs made with it stay.</p></div><div class="mf"><button type="button" class="btn secondary" data-close>Keep it</button><button type="button" class="btn danger" id="lyRm">Remove</button></div>`, { onMount: (bg, close) => { const g = $('#lyRm', bg); bg.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); }); g.focus(); g.addEventListener('click', async () => {
      busy(g, true, 'Removing…');
      try {
        if (tplDraft(lid)) throw new Error(DRAFT);
        if (ours) { await tplApi(b, '/' + encodeURIComponent(lid), { method: 'DELETE' }); b.templates = b.templates.filter((x) => x !== t); } else { const body = { layers: withFields(t.layers, []), ...((t.versions || []).length ? { versions: t.versions.map((v) => ({ ...v, layers: withFields(v.layers || [], []) })) } : {}) }; Object.assign(t, (await tplApi(b, '/' + encodeURIComponent(lid), { method: 'PATCH', body })) || body); }
        const m = runs.get(key(lid)); if (m) m.run.stop(); runs.delete(key(lid)); drafts.delete(key(lid)); save(); close(); toast('Layout removed'); draw();
      } catch (e) { busy(g, false); toast('Could not remove it: ' + e.message); }
    }); } });
  }
  function wire(bg) {
    const cand = (id) => W.form.cands.find((c) => c.layer === id), light = (id) => bg.querySelectorAll('.th-ol').forEach((o) => o.classList.toggle('hot', o.dataset.ol === id)), overRow = (e) => { const li = e.target.closest && e.target.closest('.ly-what li'); light(li ? li.dataset.l : ''); };
    bg.addEventListener('click', (e) => { const x = e.target.closest('[data-th]'); if (x && !x.disabled && act[x.dataset.th]) act[x.dataset.th](x); });
    bg.addEventListener('pointerover', overRow); bg.addEventListener('focusin', overRow); bg.addEventListener('paste', paste); bg.addEventListener('contextmenu', menuAt);
    bg.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); W.close(); return; }
      if (e.key === 'Tab') { const f = [...bg.querySelectorAll('button,input,select,textarea,summary')].filter((x) => !x.disabled && x.offsetParent), end = e.shiftKey ? f[0] : f[f.length - 1]; if (f.length && (document.activeElement === end || (e.shiftKey && document.activeElement === $('.modal', bg)))) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); } return; } const d = e.target.dataset || {}; if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      if ('lyF' in d) { e.preventDefault(); const n = $(`[data-ly-r="${+d.lyR + 1}"][data-ly-f="${d.lyF}"]`, bg); if (n) n.focus(); } else if (d.thT) { e.preventDefault(); flush(); }
    });
    bg.addEventListener('input', (e) => {
      const t = e.target, d = t.dataset;
      if ('lyF' in d) { const T = table(layout()); T.rows[+d.lyR].values[T.fields[+d.lyF]] = t.value; drawFill(); } else if (d.thT) { const k = d.thT + '|' + d.f; window.clearTimeout((typing.get(k) || {}).at); typing.set(k, { id: d.thT, f: d.f, v: t.value, run: mine().run, at: window.setTimeout(flush, 250) }); }
      else if (t.id === 'lyName' || d.lyName) { if (d.lyName) { cand(d.lyName).name = t.value; const o = [...bg.querySelectorAll('.th-ol')].find((x) => x.dataset.ol === d.lyName); if (o) o.firstChild.textContent = t.value; } else W.form.name = t.value; check(); $('#lyProbs', bg).innerHTML = probsHTML(W.form, h); }
    });
    bg.addEventListener('change', (e) => {
      const t = e.target, d = t.dataset;
      if (d.lyOn) { cand(d.lyOn).on = t.checked; drawForm(`[data-ly-on="${d.lyOn}"]`); } else if (d.lyKind) { cand(d.lyKind).kind = t.value; drawForm(`[data-ly-kind="${d.lyKind}"]`); } else if (d.lyBox) cand(d.lyBox).box = t.value || null;
      else if (t.id === 'lyEd') edit(W.form.lid, t.value); else if (t.id === 'lyModel') W.model = t.value;
      else if (d.lyV) { drafts.get(key()).rows[+d.lyV].version = t.value; } else if (d.thO) mine().run.set(d.thO, { pick: +t.value }); else if (d.thV) { flush(); mine().run.set(d.thV, { version: t.value }); }
    });
  }

  ACT.layouts = () => show('pick');
  /** Designs selected in Studio → "Make layouts". bid: their brand */
  ACT.makeLayouts = (designs, bid) => { const list = pagesOf(designs, (S.data[bid] || {}).designs || []); if (!list.length) return toast('Videos and live data can’t be layouts yet'); show('pick', { bid }); detect(list); };
  /** "Use as layout": a design (its first page), the page open in the editor, or a brand template. Its layout is found, then its table opens */
  ACT.asLayout = (a) => {
    const { kind, id } = a.dataset, b = brand(); if (!canEdit()) return; let p;
    if (kind === 'template') { const l = layoutsIn(b).find((x) => x.versions.some((v) => v.tid === id)), t = b.templates.find((x) => x.id === id); if (l) { W.bid = b.id; return show(runs.has(key(l.id)) ? 'results' : 'fill', { lid: l.id }); } if (t && t.live) return toast('A live data template can’t be a layout'); p = t && { name: t.name, ratio: ensureRatio(t.ratio), page: { bg: t.bg || '#0b1220', layers: t.layers || [] }, tid: id, also: alsoOf(t) }; }
    else { const d = kind === 'page' ? ED.d : S.designs.find((x) => x.id === id), pg = d && (kind === 'page' ? curP() : d.pages[0]); if (d && (d.motion || d.footage)) return toast('A video can’t be a layout yet'); if (pg && pg.live) return toast('A live data page can’t be a layout'); p = pg && { name: d.name, ratio: ensureRatio(d.ratio), page: pg }; }
    if (p) { show('pick'); detect([p]); }
  };
}
