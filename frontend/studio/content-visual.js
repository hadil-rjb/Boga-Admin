/* ============================================================
   Send to Studio, the visual (pure, content-ui.js wires it): an element cut out (a tree, a gold bar) on the
   brand's own background, a full picture, drawn shapes, or words alone. Elements and pictures can be made from the content
   before the design starts; those chosen are put on the canvas. Without a choice the Studio Agent makes one while it designs.
   ============================================================ */
import { MODELS } from './ai-image.js';

export const VISUALS = [
  { k: 'element', label: 'Element', icon: 'shapes', line: 'An object made by AI, without a background, on your brand’s own' },
  { k: 'picture', label: 'Full picture', icon: 'image', line: 'A whole scene made by AI, behind the words' },
  { k: 'graphic', label: 'Shapes', icon: 'chart', line: 'Drawn with shapes, icons or a chart, no picture' },
  { k: 'text', label: 'Words only', icon: 'type', line: 'A typographic post, the headline is the visual' },
];
/** What a picture must show, in the content's words */
export function visualTopic(c) {
  const b = (c && c.brief) || {}, cp = (c && c.copy) || {}, seen = new Set();
  return [c && c.title, cp.hook, b.message, b.idea].map((v) => String(v || '').replace(/\s+/g, ' ').trim().replace(/[.\s]+$/, ''))
    .filter((v) => v && !/^untitled/i.test(v) && !seen.has(v.toLowerCase()) && seen.add(v.toLowerCase())).join('. ').slice(0, 300);
}
export const shapeFor = ([w, h]) => (w / h > 1.2 ? 'wide' : w / h < 0.85 ? 'tall' : 'square');

/** Elements on a page, whole: the first one large, the others small around it, the place of the words left free (below, or on the left when wide) */
export function placeElements(pics, [W, H]) {
  const wide = W / H > 1.2, fit = (p, cx, cy, w, h) => { const k = Math.min(w / (p.w || 1), h / (p.h || 1)), x = p.w * k, y = p.h * k; return { w: Math.round(x), h: Math.round(y), x: Math.round(Math.max(0, Math.min(W - x, cx - x / 2))), y: Math.round(Math.max(0, cy - y / 2)) }; };
  return pics.map((p, i) => (!i ? (wide ? fit(p, W * 0.73, H * 0.5, W * 0.46, H * 0.8) : fit(p, W * 0.5, H * 0.4, W * 0.8, H * 0.54)) : fit(p, wide ? W * (i % 2 ? 0.58 : 0.9) : W * (i % 2 ? 0.17 : 0.83), H * (wide ? 0.8 : 0.58), W * (wide ? 0.14 : 0.26), H * (wide ? 0.3 : 0.2))));
}

/** st: { visual, models (null: not known yet), model, pics: [{ url }], picked: [index], busy, err, inspo, backs: [{ id, name, preview }], back: id or '' } */
export function visualHTML(st, { ic, esc }) {
  const v = VISUALS.find((x) => x.k === st.visual) || VISUALS[0], made = v.k === 'element' || v.k === 'picture', many = v.k === 'element', none = st.models && !st.models.length, choice = st.models && st.models.length > 1, on = (i) => st.picked.includes(i);
  const seg = `<div class="seg ctcv-seg" role="radiogroup" aria-label="Visual">${VISUALS.map((x) => `<label class="${x.k === v.k ? 'on' : ''}"><input type="radio" name="cvKind" data-cv-kind="${x.k}" ${x.k === v.k ? 'checked' : ''}><span>${ic(x.icon, 15)}${x.label}</span></label>`).join('')}</div><small class="xs-t muted">${v.line}</small>`;
  const back = v.k !== 'picture' && st.backs.length ? `<div class="ctcv-bk"><span class="xs-t">Background</span><div class="ctcv-bks" role="radiogroup" aria-label="Brand background">${[{ id: '', name: 'Auto' }, ...st.backs].map((b) => `<label class="${b.id === st.back ? 'on' : ''}" title="${esc(b.id ? b.name : 'The Agent picks the one that fits')}"><input type="radio" name="cvBack" data-cv-back="${esc(b.id)}" ${b.id === st.back ? 'checked' : ''} aria-label="${esc(b.name)}">${b.id ? b.preview : `<b>${ic('wand', 15)}Auto</b>`}</label>`).join('')}</div></div>` : '';
  if (!made) return seg + back;
  if (none) return `${seg}<p class="xs-t ct-ai-warn">${ic('alert', 14)}<span>No image model yet: add one in Settings → AI images, or choose Shapes or Words only.</span></p>`;
  const ref = st.inspo ? `, following your ${st.inspo > 1 ? `${st.inspo} inspiration pictures` : 'inspiration picture'}` : '', sel = (st.backs.find((b) => b.id === st.back) || {}).preview || '';
  const tiles = st.pics.length || st.busy ? `<div class="ctcv-pics${many ? ' cut' : ''}" role="${many ? 'group' : 'radiogroup'}" aria-label="${many ? 'Elements' : 'Pictures'}">${st.pics.map((p, i) => `<label class="${on(i) ? 'on' : ''}"><input type="${many ? 'checkbox' : 'radio'}" ${many ? '' : 'name="cvPic" '}data-cv-pic value="${i}" ${on(i) ? 'checked' : ''} aria-label="${many ? 'Element' : 'Picture'} ${i + 1}">${many ? `<span class="ctcv-under">${sel}</span>` : ''}<img src="${esc(p.url)}" alt=""><i>${ic('check', 13)}</i></label>`).join('')}${'<span class="skel"></span>'.repeat(st.busy)}</div>` : '';
  const what = many ? 'elements' : 'pictures';
  return `${seg}${back}${tiles}<div class="ctcv-row"><button type="button" class="btn secondary sm" data-cv="make" ${st.busy || !st.models ? 'disabled' : ''}>${st.busy ? `<i class="spin"></i>Making ${what}…` : `${ic('wand', 15)}${st.pics.length ? 'Two more' : `Generate ${what}`}`}</button>${choice ? `<select class="field sm" data-cv-model aria-label="Image model">${st.models.map((p) => `<option value="${p}" ${p === st.model ? 'selected' : ''}>${MODELS[p][0]} · ${MODELS[p][1]}</option>`).join('')}</select>` : ''}</div>
    ${st.err ? `<p class="xs-t ct-ai-warn" role="alert">${ic('alert', 14)}<span>${esc(st.err)}</span></p>` : ''}<small class="xs-t muted">${st.pics.length ? (many ? 'Keep one or more: they go on the post, you can move each one after.' : 'The one you choose goes on the post.') : `See two ${what} first, or design now and the Agent makes one${ref}.`}</small>`;
}
