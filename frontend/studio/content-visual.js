/* ============================================================
   Send to Studio, the visual (pure, content-ui.js wires it): a picture made by AI, drawn shapes, or words alone. With a
   picture, two can be made from the content before the design starts; the one chosen is put on the canvas. Without a choice
   the Studio Agent makes one while it designs.
   ============================================================ */
import { MODELS } from './ai-image.js';

export const VISUALS = [
  { k: 'picture', label: 'AI picture', icon: 'image', line: 'A scene or an object made for this post' },
  { k: 'graphic', label: 'Shapes', icon: 'shapes', line: 'Drawn with shapes, icons or a chart, no picture' },
  { k: 'text', label: 'Words only', icon: 'type', line: 'A typographic post, the headline is the visual' },
];
/** What a picture must show, in the content's words */
export function visualTopic(c) {
  const b = (c && c.brief) || {}, cp = (c && c.copy) || {}, seen = new Set();
  return [c && c.title, cp.hook, b.message, b.idea].map((v) => String(v || '').replace(/\s+/g, ' ').trim().replace(/[.\s]+$/, ''))
    .filter((v) => v && !/^untitled/i.test(v) && !seen.has(v.toLowerCase()) && seen.add(v.toLowerCase())).join('. ').slice(0, 300);
}
export const shapeFor = ([w, h]) => (w / h > 1.2 ? 'wide' : w / h < 0.85 ? 'tall' : 'square');

/** st: { visual, models (null: not known yet), model, pics: [{ url }], pick, busy, err, inspo } */
export function visualHTML(st, { ic, esc }) {
  const v = VISUALS.find((x) => x.k === st.visual) || VISUALS[0], none = st.models && !st.models.length, many = st.models && st.models.length > 1;
  const seg = `<div class="seg ctcv-seg" role="radiogroup" aria-label="Visual">${VISUALS.map((x) => `<label class="${x.k === v.k ? 'on' : ''}"><input type="radio" name="cvKind" data-cv-kind="${x.k}" ${x.k === v.k ? 'checked' : ''}><span>${ic(x.icon, 15)}${x.label}</span></label>`).join('')}</div>`;
  if (v.k !== 'picture') return `${seg}<small class="xs-t muted">${v.line}</small>`;
  if (none) return `${seg}<p class="xs-t ct-ai-warn">${ic('alert', 14)}<span>No image model yet: add one in Settings → AI images, or choose Shapes or Words only.</span></p>`;
  const ref = st.inspo ? `, following your ${st.inspo > 1 ? `${st.inspo} inspiration pictures` : 'inspiration picture'}` : '';
  const tiles = st.pics.length || st.busy ? `<div class="ctcv-pics" role="radiogroup" aria-label="Pictures">${st.pics.map((p, i) => `<label class="${i === st.pick ? 'on' : ''}"><input type="radio" name="cvPic" data-cv-pic value="${i}" ${i === st.pick ? 'checked' : ''} aria-label="Picture ${i + 1}"><img src="${esc(p.url)}" alt=""><i>${ic('check', 13)}</i></label>`).join('')}${'<span class="skel"></span>'.repeat(st.busy)}</div>` : '';
  return `${seg}${tiles}<div class="ctcv-row"><button type="button" class="btn secondary sm" data-cv="make" ${st.busy || !st.models ? 'disabled' : ''}>${st.busy ? '<i class="spin"></i>Making pictures…' : `${ic('wand', 15)}${st.pics.length ? 'Two more' : 'Generate visuals'}`}</button>${many ? `<select class="field sm" data-cv-model aria-label="Image model">${st.models.map((p) => `<option value="${p}" ${p === st.model ? 'selected' : ''}>${MODELS[p][0]} · ${MODELS[p][1]}</option>`).join('')}</select>` : ''}</div>
    ${st.err ? `<p class="xs-t ct-ai-warn" role="alert">${ic('alert', 14)}<span>${esc(st.err)}</span></p>` : ''}<small class="xs-t muted">${st.pics.length ? 'The one you choose goes on the post.' : `See two pictures first, or design now and the Agent makes one${ref}.`}</small>`;
}
