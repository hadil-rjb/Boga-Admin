/* ============================================================
   Studio AI images on the canvas: a small prompt beside the selection, as in Figma. "Make image" fills the selected shape
   or the page's background, "Edit image" changes a picture. The Agent uses the same functions (RT.aiImage). Pure parts
   first (tested in ai-image.test.js), then installAiImage(ctx). Pictures are made by POST /ai/images in the brand's look.
   ============================================================ */
import { backgroundOf } from './brand-elements.js';
import { brandPictures, pickRefs, visualKey } from './brand-visuals.js';
import { hexColors, postPrompt } from '../lib/image-gen';

export const PICTURE = /url\((['"]?)(data:image\/[^'")]+|(?:https?:|\/)[^'")\s]+)\1\)/;
export const pictureOf = (l) => (l && !l.icon && l.type !== 'text' && l.type !== 'path' ? (PICTURE.exec(String(l.fill || '')) || [])[2] || null : null);
const isPage = (l) => !l || l.aiBg || (l.locked && l.name === 'Background');

/** Layers with `img` as the page's background: over what already covers the page, under the content. Replaces the last one. */
export function placeBackground(layers, img, size) {
  const [W, H] = size, L = layers.filter((l) => !l.aiBg), under = new Set(backgroundOf(L, size).map((l) => l.id));
  const covers = (l) => !l.pid && ['rect', 'image'].includes(l.type) && !l.rot && !l.mask && l.x <= 1 && l.y <= 1 && l.x + l.w >= W - 1 && l.y + l.h >= H - 1 && !L.some((x) => x.pid === l.id);
  let i = 0; while (i < L.length && (L[i].bgOf || under.has(L[i].id) || covers(L[i]))) i++;
  return [...L.slice(0, i), { ...img, x: 0, y: 0, w: W, h: H, r: 0, name: 'AI background', locked: true, aiBg: true }, ...L.slice(i)];
}
/** What the prompt works on: { kind: 'layer' | 'page', id, w, h, picture } ; null for a layer that can't hold a picture (text, vector, icon, group) */
export function targetOf(sel, layers, [W, H]) {
  if (isPage(sel)) { const bg = layers.find((l) => l.aiBg); return { kind: 'page', id: bg ? bg.id : null, w: W, h: H, picture: pictureOf(bg) }; }
  if (sel.icon || !['rect', 'ellipse', 'image', 'frame'].includes(sel.type)) return null;
  return { kind: 'layer', id: sel.id, w: sel.w, h: sel.h, picture: pictureOf(sel) };
}
/** The shape asked of the model: the layer's, within 1:3 – 3:1 (the picture is then cropped by the layer) */
export const ratioFor = (w, h) => { const r = Math.min(3, Math.max(0.334, w / h || 1)); return `${Math.round(r * 1000) / 1000}:1`; };
/** The picture in a shape: the shape keeps its size, corners and place. A rectangle becomes an image layer (crop, fit, adjust) */
export function fillWith(l, url) { l.fill = `url(${url}) center/cover no-repeat`; if (l.type === 'rect') { l.type = 'image'; if (/^(Shape|Rectangle|Rounded)$/.test(l.name || '')) l.name = 'AI image'; } return l; }

/** A cut-out as a layer, in its own shape, as large as the room allows */
export function cutLayer(pic, room, Im, name = 'Element') { const k = Math.min(room.w / (pic.w || 1), room.h / (pic.h || 1)), w = Math.round(pic.w * k), h = Math.round(pic.h * k); return Im(Math.round(room.x + (room.w - w) / 2), Math.round(room.y + (room.h - h) / 2), w, h, `url(${pic.url}) center/contain no-repeat`, { name, r: 0, cut: pic.url }); }
/** A picture without a background (until another picture takes its place): its shadow follows the object (engine.js lstyle) */
export const isCut = (l) => !!(l && l.cut && String(l.fill || '').includes(l.cut));
/**
 * Where the object of a picture is on the page, once its background is gone: same place, same size, whole. pic: { source:
 * { width, height }, box } (box: shares of the source). null when the frame must stay: a crop made by hand, a tile, a mask.
 */
export function cutPlace(l, { source, box }) {
  const f = String(l.fill || '').replace(/url\([^)]*\)/, ''), contain = /contain/.test(f), stretch = /100%\s+100%/.test(f);
  if (l.clip || l.mask || (!contain && !stretch && !/cover/.test(f))) return null;
  const k = (contain ? Math.min : Math.max)(l.w / source.width, l.h / source.height), W = stretch ? l.w : source.width * k, H = stretch ? l.h : source.height * k, w = box.w * W, h = box.h * H;
  const dx = ((box.x + box.w / 2) - 0.5) * W * (l.fx === true ? -1 : 1), dy = ((box.y + box.h / 2) - 0.5) * H * (l.fy === true ? -1 : 1), t = ((l.rot || 0) * Math.PI) / 180;
  return { x: Math.round(l.x + l.w / 2 + dx * Math.cos(t) - dy * Math.sin(t) - w / 2), y: Math.round(l.y + l.h / 2 + dx * Math.sin(t) + dy * Math.cos(t) - h / 2), w: Math.round(w), h: Math.round(h) };
}

const NOT_A_PICTURE = /headline|\bfonts?\b|logo|footer|\btexts?\b|\bletter|disclaimer|\burl\b|wordmark|caption|screenshot|\bicons?\b|canvas|cropped|\bonly for\b|\.com|\.ae|^no\b/i;
/** The brand's style as an image model can use it: its picture notes and mood, without what must not be drawn (fonts, logos, footers, lists of objects) */
export function brandLook(b) {
  const ds = b && b.designSystem, name = String((b && b.name) || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const fonts = [...((ds && ds.type) || []).map((t) => t && t.font), ...Object.values((b && b.fonts) || {})].filter(Boolean).map((f) => String(f).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const noFont = (s) => (fonts.length ? s.replace(new RegExp(`,?\\s*(with|in|and)?\\s*\\b(${fonts.join('|')})\\b( everywhere)?`, 'gi'), '') : s);
  const clean = (t) => String(t || '').replace(/\([^)]*\)/g, '').split(/[.;:]\s+|\.$/).map((s) => noFont(s).replace(new RegExp(name ? `\\b${name}\\b( designs are)?` : '^$', 'gi'), '').replace(/,? and [\w-]+ portraits?[^,.;]*/i, '').replace(/\b(social )?(media )?(posts?|ads?|designs?)\b/gi, 'images').replace(/\s+/g, ' ').replace(/\s+,/g, ',').trim()).filter((s) => s.length > 8 && !NOT_A_PICTURE.test(s));
  return ds ? [...clean(ds.imagery), ...clean(ds.summary)].join('. ').slice(0, 420) : '';
}
/** Its colours, the background and accents first */
export function brandColors(b) {
  const roles = ((b && b.designSystem && b.designSystem.colors && b.designSystem.colors.roles) || []), by = (r) => roles.filter((x) => x.role === r).map((x) => x.hex);
  return hexColors([...by('background').slice(0, 2), ...by('accent').slice(0, 2), ...((b && b.colors) || [])]).slice(0, 4);
}

export const MODELS = { flux: ['FLUX Schnell', 'Fast'], cloudflare: ['Cloudflare FLUX', 'Free'], gemini: ['Google Gemini', 'Paid'], openai: ['OpenAI', 'Paid'] };
const CAN_EDIT = ['gemini', 'openai'];
/** The models for a task, and the one chosen: the person's, else the first (free ones come first) */
export function modelsFor(ready, edit, want) { const list = ready.filter((p) => !edit || CAN_EDIT.includes(p)); return { list, cur: list.includes(want) ? want : list[0] || null }; }

export function installAiImage(ctx) {
  const { S, ACT, ED, ic, esc, api, user, brand, toast, canEdit, dim, curP, curL, Im, mutate, save, onSel, scope, dimsOf, readOnly = () => false } = ctx;
  const { document, window, setTimeout } = scope, $ = (q, r = document) => r.querySelector(q);

  /* ---------- making a picture (the prompt and the Agent) ---------- */
  let opts = null, optsAt = 0;
  async function ready(force) { if (!opts || force || Date.now() - optsAt > 60000) { opts = await api('/ai/images/options'); optsAt = Date.now(); } return opts.providers.filter((p) => p.ready).map((p) => p.id); }
  /** The picture as the server takes it: 1536 px at most */
  async function dataOf(src) {
    const i = new window.Image(); i.crossOrigin = 'anonymous'; i.src = src;
    try { await i.decode(); const k = Math.min(1, 1536 / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); return c.toDataURL('image/png').length < 8e6 ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.92); } catch (e) { throw new Error('This picture can’t be edited here. Upload it to the design first'); }
  }
  const learning = new Map(), failed = new Map(); // by brand
  /** The style of the brand's earlier visuals and which they are: learned once, again when its pictures change; null when it has none or the AI can't tell */
  async function visualStyle() {
    const b = brand(); if (!b) return null; const ids = brandPictures(b, S.designs || [], dimsOf), key = ids.length ? visualKey(ids) : '', was = b.visualStyle || null;
    if (!key) return null; if (was && was.key === key) return was; if (readOnly() || Date.now() - (failed.get(b.id + key) || 0) < 600_000) return was;
    if (!learning.has(b.id)) learning.set(b.id, api('/ai/visual-style', { method: 'POST', body: { ids, ...(b.industry ? { about: String(b.industry).slice(0, 200) } : {}) } })
      .then((r) => { b.visualStyle = { key, element: r.element, scene: r.scene, pictures: r.pictures.map((p) => ({ id: ids[p.n - 1], kind: p.kind, what: p.what })) }; save(); return b.visualStyle; })
      .catch(() => { failed.set(b.id + key, Date.now()); return was; }).finally(() => learning.delete(b.id)));
    return learning.get(b.id);
  }
  /** → { url, w, h, model }, stored with the studio's images. cutout: one object without a background, trimmed to it */
  async function make({ prompt, w, h, provider, styled = true, source, cutout }) {
    const like = styled && !source ? pickRefs(await visualStyle(), prompt, !!cutout) : { ids: [], look: '' }, refs = like.ids.length ? { refs: like.ids } : {};
    if (cutout) { const r = await api('/ai/images', { method: 'POST', body: { provider, use: 'social', style: false, cutout: true, prompt, ...refs, ...(like.look ? { look: like.look } : {}) } }); if (opts && r.left != null) opts.left = r.left; if (!r.cut) throw new Error('The server is an older version that can’t remove backgrounds: restart the backend'); const a = await api('/media/assets', { method: 'POST', body: { dataUrl: r.image } }); return { url: a.url, w: r.width, h: r.height, model: r.model, cut: true }; }
    const b = brand(), words = /\b(text|word|letter|sign|logo|title|number)/i.test(prompt), look = styled ? like.look || brandLook(b) : '';
    const r = await api('/ai/images', { method: 'POST', body: { provider, use: 'social', style: !!styled, ...(source ? { prompt, image: await dataOf(source) } : { prompt: words ? prompt : `${prompt.replace(/[.\s]+$/, '')}. No text or letters in the image.`, ratio: ratioFor(w, h), ...(styled ? { palette: brandColors(b), ...refs, ...(look ? { look } : {}) } : {}) }) } });
    if (opts && r.left != null) opts.left = r.left;
    const a = await api('/media/assets', { method: 'POST', body: { dataUrl: r.image } });
    return { url: a.url, w: r.width, h: r.height, model: r.model };
  }
  const layerAnywhere = (id) => { for (const pg of ED.d.pages) { const l = pg.layers.find((x) => x.id === id); if (l) return l; } return null; };
  /** Puts a picture on its target, as one Undo step. Returns the layer's id */
  function put(d, t, pic) {
    if (ED.d !== d) throw new Error('This design was closed before the image was ready');
    const pg = d.pages[t.page]; let id = t.id;
    if (pic.cut) { // an element: a new layer in its own shape, or in place of the last one
      const was = t.cut && layerAnywhere(id), room = was ? { x: was.x + was.w / 2 - Math.max(was.w, was.h) / 2, y: was.y + was.h / 2 - Math.max(was.w, was.h) / 2, w: Math.max(was.w, was.h), h: Math.max(was.w, was.h) } : t.kind === 'page' ? { x: t.w * 0.2, y: t.h * 0.2, w: t.w * 0.6, h: t.h * 0.6 } : null;
      if (was) { const n = cutLayer(pic, room, Im); mutate(() => Object.assign(was, { x: n.x, y: n.y, w: n.w, h: n.h, fill: n.fill, cut: n.cut })); return id; }
      if (room) { if (!pg) throw new Error('This page was deleted before the image was ready'); const n = cutLayer(pic, room, Im); ED.sel = n.id; mutate(() => pg.layers.push(n)); return n.id; }
      const l = layerAnywhere(id); if (!l) throw new Error('This layer was deleted before the image was ready'); mutate(() => { fillWith(l, pic.url); l.fill = `url(${pic.url}) center/contain no-repeat`; l.cut = pic.url; }); return id;
    }
    if (t.kind === 'page' && !t.picture) { if (!pg) throw new Error('This page was deleted before the image was ready'); mutate(() => { pg.layers = placeBackground(pg.layers, Im(0, 0, t.w, t.h, `url(${pic.url}) center/cover no-repeat`), [t.w, t.h]); id = pg.layers.find((l) => l.aiBg).id; }); return id; }
    const l = layerAnywhere(id); if (!l) throw new Error('This layer was deleted before the image was ready');
    mutate(() => fillWith(l, pic.url)); return id;
  }

  /** A picture layer loses its background: the object stays where it was, as one Undo step. The frame's look (border, corners, colours over it) goes with it */
  async function cutBackground(d, l, halt = () => {}) {
    const src = pictureOf(l); if (!src) throw new Error('This layer has no picture'); if (isCut(l)) throw new Error('This picture has no background already');
    const keep = !cutPlace(l, { source: { width: 1, height: 1 }, box: { x: 0, y: 0, w: 1, h: 1 } });
    let r; try { r = await api('/ai/images/cutout', { method: 'POST', body: { image: await dataOf(src), trim: !keep } }); } catch (e) { throw /^Cannot POST/.test(e.message) ? new Error('The server is an older version that can’t remove backgrounds: restart the backend') : e; }
    const a = await api('/media/assets', { method: 'POST', body: { dataUrl: r.image } }); halt();
    if (ED.d !== d) throw new Error('This design was closed before the picture was ready'); const x = layerAnywhere(l.id); if (!x || pictureOf(x) !== src) throw new Error('This picture was changed or deleted meanwhile');
    mutate(() => {
      const at = cutPlace(x, r), old = x.fill; if (at && !keep) Object.assign(x, at, { type: 'image', r: 0, fill: `url(${a.url}) center/contain no-repeat` }); else x.fill = old.replace(PICTURE, () => `url(${a.url})`);
      x.cut = a.url; for (const k of ['rs', 'stroke', 'sw', 'sa', 'sd', 'sts', 'ovs', 'bbl']) delete x[k];
    });
    return x;
  }
  ACT.edCutBg = async () => {
    const l = curL(), d = ED.d; if (!l || !canEdit() || !pictureOf(l)) return; if (B.busy) return toast('A picture is already being made');
    shut(); Object.assign(B, { t: { kind: 'layer', id: l.id, page: ED.pi }, d, busy: 1 }); wait();
    try { await cutBackground(d, l); save(); toast('Background removed'); } catch (e) { toast(e.message); }
    B.busy = 0; wait(); if (ED.d === d) ctx.redraw();
  };

  /* ---------- the prompt on the canvas ---------- */
  const KEY = 'uxb.imgModel', saved = () => { try { return window.localStorage.getItem(KEY); } catch (e) { return null; } };
  const B = { open: false, t: null, edit: false, styled: true, cut: false, n: 1, model: saved(), busy: 0, pics: [], on: '', err: '', models: null, d: null, text: '' };
  const box = () => { let b = $('#aib'); const ed = $('.ed'); if (!b && ed) { ed.insertAdjacentHTML('beforeend', `<div class="aib" id="aib" role="dialog" aria-label="Make an image with AI" hidden><button type="button" class="aib-q" data-ai="close" aria-label="Close">${ic('x', 15)}</button><textarea rows="2" maxlength="2000" dir="auto"></textarea><div class="aib-r"></div><div class="aib-x"></div></div>`); b = $('#aib'); wire(b); } return b; };
  const retarget = () => { const [W, H] = dim(), t = targetOf(curL(), curP().layers, [W, H]); return t && { ...t, page: ED.pi }; };

  function draw() {
    const b = box(); if (!b) return; b.hidden = !B.open; if (!B.open) return wait();
    const { list, cur } = modelsFor(B.models || [], B.edit, B.model), page = B.t.kind === 'page', c = brandColors(brand());
    $('textarea', b).placeholder = B.edit ? 'Describe your edit' : B.cut ? 'Describe one object' : page ? 'Describe the background image' : 'Describe your image';
    $('textarea', b).disabled = !!B.busy;
    $('.aib-r', b).innerHTML = `${B.t.picture ? `<button type="button" class="aib-m on" data-ai="mode" title="${B.edit ? 'Make a new image instead' : 'Change this picture instead'}">${ic('image', 16)}${B.edit ? 'Edit image' : 'Make image'}${ic('chevD', 13)}</button>` : `<span class="aib-m on">${ic('image', 16)}${B.cut ? 'Make element' : page ? 'Make background' : 'Make image'}</span>`}`
      + (B.edit ? '' : `<button type="button" class="aib-m ${B.styled ? 'on' : ''}" data-ai="style" aria-pressed="${B.styled}" title="${B.styled ? `Like ${esc(brand().name)}’s earlier visuals, in its style and colors` : 'Without the brand style'}"><span class="aib-c">${c.slice(0, 3).map((x) => `<i style="background:${x}"></i>`).join('')}</span>Brand</button><button type="button" class="aib-m ${B.cut ? 'on' : ''}" data-ai="cut" aria-pressed="${B.cut}" title="${B.cut ? 'One object, without a background' : 'Make one object without a background'}">${ic('shapes', 15)}No background</button>`)
      + `<span class="grow"></span>${list.length ? `<select data-ai="model" aria-label="Model">${list.map((p) => `<option value="${p}" ${p === cur ? 'selected' : ''}>${MODELS[p][0]} · ${MODELS[p][1]}</option>`).join('')}</select><select data-ai="n" aria-label="How many">${[1, 2, 4].map((n) => `<option value="${n}" ${n === B.n ? 'selected' : ''}>x${n}</option>`).join('')}</select>` : ''}`
      + `<button type="button" class="aib-go" data-ai="go" aria-label="${B.edit ? 'Edit' : 'Make'} the image" ${B.busy || !cur || B.text.trim().length < 3 ? 'disabled' : ''}>${B.busy ? '<span class="spin"></span>' : ic('arrowUp', 17)}</button>`;
    const idea = !B.text.trim() && !B.edit && postPrompt(curP().layers.filter((l) => l.type === 'text' && !l.hidden).map((l) => ({ text: String(l.text || '').replace(/<[^>]+>/g, ' '), size: +l.size || 0 })));
    const none = B.models && !list.length && (B.edit && B.models.length ? `Editing a picture needs Google Gemini or OpenAI. <button type="button" data-ai="mode">Make a new image instead</button>` : user.role === 'admin' ? `No image model yet. <button type="button" data-ai="set">Add one in Settings</button>` : 'No image model yet. Ask an admin to add one in Settings → AI images.');
    $('.aib-x', b).innerHTML = (none ? `<p>${none}</p>` : '') + (idea && !none ? `<button type="button" class="aib-i" data-ai="idea">${ic('studio', 14)}Use this post’s text</button>` : '') + (B.err ? `<p class="bad" role="alert">${esc(B.err)}</p>` : '')
      + (B.pics.length > 1 || (B.busy && B.n > 1) ? `<div class="aib-p" role="group" aria-label="Variations">${B.pics.map((p, i) => `<button type="button" data-ai="pic" data-i="${i}" class="${p.url === B.on ? 'on' : ''}" aria-label="Image ${i + 1}" aria-pressed="${p.url === B.on}"><img src="${esc(p.url)}" alt=""></button>`).join('')}${'<i class="skel"></i>'.repeat(B.busy)}</div>` : '');
    place(); wait();
  }
  /** Beside the selection, inside the stage */
  function place() {
    const b = $('#aib'), st = $('#edScroll'); if (!b || b.hidden || !st) return;
    const v = st.getBoundingClientRect(), s = $('#sel'), a = (B.t.kind === 'layer' && s && !s.hidden ? s : $('#poster')).getBoundingClientRect(), w = b.offsetWidth, h = b.offsetHeight, m = 10;
    const x = a.right + 14 + w < v.right ? a.right + 14 : Math.min(a.right - w / 3, v.right - w - m), y = a.right + 14 + w < v.right ? a.top : a.bottom + 14 + h < v.bottom ? a.bottom + 14 : a.top + 14;
    b.style.left = Math.max(v.left + m, Math.min(x, v.right - w - m)) + 'px'; b.style.top = Math.max(v.top + m, Math.min(y, v.bottom - h - m)) + 'px';
  }
  /** A shimmer on the layer (or the page) while its picture is made */
  function wait() {
    const sc = $('#scaler'); let w = $('#aiw'); if (!sc) return;
    const on = B.busy && B.d === ED.d && B.t.page === ED.pi, l = on && B.t.kind === 'layer' ? layerAnywhere(B.t.id) : null;
    if (!on || (B.t.kind === 'layer' && !l)) { if (w) w.remove(); return; }
    if (!w) { w = document.createElement('div'); w.id = 'aiw'; w.className = 'aiw'; sc.append(w); }
    const r = l || { x: 0, y: 0, w: B.t.w, h: B.t.h, rot: 0 }; w.style.cssText = `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px;transform:rotate(${r.rot || 0}deg);border-radius:${l && l.type === 'ellipse' ? '50%' : (+r.r || 0) + 'px'}`;
  }
  function open(wantEdit) {
    if (!canEdit() || !ED.d) return; const t = retarget(); if (!t) return toast('Select a shape or a picture, or nothing to make the background');
    if (B.busy) return toast('An image is already being made');
    Object.assign(B, { open: true, t, d: ED.d, edit: !!(t.picture && wantEdit !== false), pics: [], on: '', err: '', text: '' }); const b = box(); $('textarea', b).value = ''; draw(); $('textarea', b).focus(); const f = $('#ftb'); if (f) f.style.visibility = 'hidden';
    // with free models only, a picture is replaced rather than edited
    ready().then((m) => { B.models = m; if (B.edit && wantEdit == null && !modelsFor(m, true).cur) B.edit = false; if (B.open) draw(); }).catch((e) => { B.err = e.message; if (B.open) draw(); });
  }
  function shut() { B.open = false; const f = $('#ftb'); if (f) f.style.visibility = ''; draw(); }
  async function go() {
    const { cur } = modelsFor(B.models || [], B.edit, B.model), text = B.text.trim(); if (B.busy || !cur || text.length < 3) return;
    const d = ED.d, t = { ...B.t }, source = B.edit ? t.picture : null, n = B.n; Object.assign(B, { busy: n, pics: [], on: '', err: '' }); draw();
    await Promise.all(Array.from({ length: n }, async () => {
      try { const p = await make({ prompt: text, w: t.w, h: t.h, provider: cur, styled: B.styled, source, cutout: B.cut && !B.edit }); B.pics.push(p); if (!B.on) { B.on = p.url; t.id = put(d, t, p); t.picture = p.url; if (p.cut) { if (t.kind === 'page') t.cut = true; t.kind = 'layer'; } } } catch (e) { B.err = e.message; }
      B.busy--; if (ED.d === d) draw();
    }));
    if (ED.d !== d) { shut(); return; }
    Object.assign(B.t, { id: t.id, picture: t.picture, ...(t.cut ? { cut: true, kind: 'layer' } : {}) }); save(); draw(); // the next words make another one, or change this one
  }
  const act = {
    close: () => shut(), mode: () => { B.edit = !B.edit; draw(); }, style: () => { B.styled = !B.styled; draw(); }, cut: () => { B.cut = !B.cut; draw(); }, go, set: () => { shut(); S.set.sec = 'images'; window.location.hash = '#/settings'; },
    idea: () => { const b = box(); B.text = postPrompt(curP().layers.filter((l) => l.type === 'text' && !l.hidden).map((l) => ({ text: String(l.text || '').replace(/<[^>]+>/g, ' '), size: +l.size || 0 }))); $('textarea', b).value = B.text; draw(); $('textarea', b).focus(); },
    pic: (el) => { const p = B.pics[+el.dataset.i]; if (!p || p.url === B.on) return; try { put(B.d, B.t, p); B.on = p.url; B.t.picture = p.url; save(); } catch (e) { B.err = e.message; } draw(); },
  };
  function wire(b) {
    b.addEventListener('click', (e) => { const x = e.target.closest('[data-ai]'); if (x && x.tagName !== 'SELECT' && act[x.dataset.ai]) act[x.dataset.ai](x); });
    b.addEventListener('change', (e) => { const k = e.target.dataset.ai; if (k === 'n') B.n = +e.target.value; if (k === 'model') { B.model = e.target.value; try { window.localStorage.setItem(KEY, B.model); } catch (x) { /* private mode */ } } });
    b.addEventListener('input', (e) => { if (e.target.tagName !== 'TEXTAREA') return; const was = B.text.trim().length > 2; B.text = e.target.value; if (was !== B.text.trim().length > 2 || !B.text) draw(); });
    b.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') shut(); else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.target.tagName === 'TEXTAREA') { e.preventDefault(); go(); } });
  }
  /** The floating toolbar's button, and the prompt that follows the selection */
  onSel(() => {
    const f = $('#ftb'), l = curL(), t = l && !l.locked && ED.d ? targetOf(l, curP().layers, dim()) : null, has = f && $('[data-act=edAiImg]', f);
    if (f && !f.hidden && t) { const label = t.picture ? 'Edit image' : 'Make image'; if (!has) f.insertAdjacentHTML('afterbegin', `<button data-act="edAiImg" class="aib-t" title="Describe it, the AI makes it">${ic('studio', 16)}<span></span></button><i class="v"></i>`); const s = $('.aib-t span', f); if (s.textContent !== label) s.textContent = label;
      const can = t.picture && !isCut(l), cb = $('[data-act=edCutBg]', f); if (can && !cb) $('[data-act=edAiImg]', f).insertAdjacentHTML('afterend', `<button data-act="edCutBg" class="aib-t" title="Keep the object, take its background away">${ic('cutout', 16)}<span>Remove background</span></button>`); else if (!can && cb) cb.remove(); }
    if (f) f.style.visibility = B.open ? 'hidden' : ''; // the prompt takes its place
    if (!B.open) return; if (B.d !== ED.d) return shut();
    if (!B.busy) { const n = retarget(); if (!n) return shut(); if (n.id !== B.t.id || n.kind !== B.t.kind || n.page !== B.t.page) { if (!(n.kind === 'page' && B.t.kind === 'page' && n.page === B.t.page)) Object.assign(B, { pics: [], on: '', err: '', edit: !!n.picture && !!modelsFor(B.models || [], true).cur }); } B.t = n; draw(); } else { place(); wait(); }
  });
  ACT.edAiImg = () => (B.open ? shut() : open());
  ACT.edAiImage = () => { ED.sel = null; ctx.redraw(); open(); }; // Uploads: the page's background

  /* ---------- for the Agent ---------- */
  async function agent(a, halt) {
    const models = await ready(true), edit = a.edit === true, want = a.model === 'gemini' || a.model === 'openai' ? a.model : null, free = models.find((p) => !CAN_EDIT.includes(p)), provider = want ? (models.includes(want) ? want : null) : edit ? null : free;
    if (!models.length) throw new Error('No image model is set up (Settings → AI images). Finish without a picture and say so');
    if (!provider) throw new Error(want ? `${MODELS[want][0]} is not set up` : `${edit ? 'Editing a picture' : 'Making a picture here'} needs a paid model (${models.filter((p) => CAN_EDIT.includes(p)).map((p) => MODELS[p][0]).join(' or ') || 'Google Gemini or OpenAI, not set up'}): ask the user first`);
    const d = ED.d, [W, H] = dim(), page = a.page == null ? ED.pi : Math.round(+a.page) - 1, pg = d.pages[page]; if (!pg) throw new Error('No such slide');
    const num = (v, f) => (Number.isFinite(+v) && v != null ? +v : f), place = edit ? 'layer' : a.place; let t;
    if (place === 'layer') { const l = pg.layers.find((x) => x.id === a.id); t = l && targetOf(l, pg.layers, [W, H]); if (!t) throw new Error('This layer can’t hold a picture: use a shape or an image layer, or place "new"'); if (edit && !t.picture) throw new Error('This layer has no picture to edit'); }
    else if (place === 'background') t = targetOf(null, pg.layers, [W, H]);
    else t = { kind: 'new', w: Math.max(40, num(a.w, W * 0.7)), h: Math.max(40, num(a.h, W * 0.7)) };
    const cut = a.cutout === true && !edit, pic = await make({ prompt: String(a.prompt || '').slice(0, 2000), w: t.w, h: t.h, provider, source: edit ? t.picture : null, cutout: cut }); halt();
    if (cut) { const l = cutLayer(pic, t.kind === 'new' ? { x: num(a.x, Math.round((W - t.w) / 2)), y: num(a.y, Math.round((H - t.h) / 2)), w: t.w, h: t.h } : { x: W * 0.15, y: H * 0.15, w: W * 0.7, h: H * 0.6 }, Im); mutate(() => pg.layers.push(l)); return `Element without a background added as layer ${l.id} (${l.w} × ${l.h}), on top. Move and scale it in proportion, put it under or over the text with arrange_layers, add a soft shadow. Look at it with view_slide.`; }
    if (t.kind === 'new') { const l = Im(num(a.x, Math.round((W - t.w) / 2)), num(a.y, Math.round((H - t.h) / 2)), t.w, t.h, `url(${pic.url}) center/cover no-repeat`, { name: 'AI image' }); mutate(() => pg.layers.push(l)); return `Picture added as layer ${l.id}, on top: move it under the text with arrange_layers if needed. Look at it with view_slide.`; }
    return `Picture ${edit ? 'edited' : 'placed'} in layer ${put(d, { ...t, page }, pic)}${t.kind === 'page' ? ' (locked background, under everything)' : ''}. Look at it with view_slide.`;
  }
  async function agentCut(a, halt) {
    const d = ED.d, page = a.page == null ? ED.pi : Math.round(+a.page) - 1, pg = d.pages[page], l = pg && pg.layers.find((x) => x.id === a.id); if (!l) throw new Error('No such layer on this slide');
    if (l.locked || l.aiBg) throw new Error('This is the page’s background: make an element with generate_image, cutout true, instead');
    const x = await cutBackground(d, l, halt); return `Background removed: layer ${x.id} is the object alone, at ${x.x}, ${x.y} (${x.w} × ${x.h}), without its frame or border. Resize it in proportion; a shadow now follows its shape. Look at it with view_slide.`;
  }
  return { agent, agentCut, visualStyle, make, ready, left: () => (opts ? opts.left : null) }; // make, ready, left: the Thumbnails window (layouts-ui.js)
}
