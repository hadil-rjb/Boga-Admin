/* ============================================================
   Studio AI images: the generator window (React, components/ImageGen.tsx, hosted by components/social/StudioImages.tsx)
   opened from the editor's Uploads panel, and Settings → AI images. installImages(ctx) adds both.
   The window is asked for with a "studio:image" event; the chosen image comes back through `apply`.
   Keys are saved by the API (encrypted) and never come back: the view only has hasKey and the last 4 characters.
   ============================================================ */
import { backgroundOf } from './brand-elements.js';
import { checkKeySaved, hexColors, postPrompt } from '../lib/image-gen';

/** Layers with `img` as the page's background: over what already covers the page, under the content. Replaces the last one. */
export function placeBackground(layers, img, size) {
  const [W, H] = size, L = layers.filter((l) => !l.aiBg), under = new Set(backgroundOf(L, size).map((l) => l.id));
  const covers = (l) => !l.pid && ['rect', 'image'].includes(l.type) && !l.rot && !l.mask && l.x <= 1 && l.y <= 1 && l.x + l.w >= W - 1 && l.y + l.h >= H - 1 && !L.some((x) => x.pid === l.id);
  let i = 0; while (i < L.length && (L[i].bgOf || under.has(L[i].id) || covers(L[i]))) i++;
  return [...L.slice(0, i), { ...img, x: 0, y: 0, w: W, h: H, r: 0, name: 'AI background', locked: true, aiBg: true }, ...L.slice(i)];
}
/** Centered, at most 70% of the page either way */
export function fitInside([w, h], [W, H]) {
  const k = Math.min((W * 0.7) / w, (H * 0.7) / h), nw = Math.round(w * k), nh = Math.round(h * k);
  return { x: Math.round((W - nw) / 2), y: Math.round((H - nh) / 2), w: nw, h: nh };
}

const PROV = {
  flux: { n: 'FLUX Schnell', sub: 'Default', view: 'hf', key: 'hfKey', model: 'hfModel', clear: 'hf', ph: 'hf_…', c: '#111827', l: 'F', help: 'Runs on Hugging Face. Create a fine-grained token at huggingface.co/settings/tokens with the “Inference Providers” permission. Images use Hugging Face credits: free accounts have to buy some first.' },
  cloudflare: { n: 'Cloudflare FLUX', sub: 'Free', view: 'cloudflareImage', key: 'cloudflareImageKey', clear: 'cloudflareImage', ph: 'Paste your Workers AI API token', c: '#f6821f', l: 'C', help: 'Free: about 10,000 “neurons” a day, enough for dozens of images. In the Cloudflare dashboard, open Workers AI → Use REST API, create a Workers AI API token and copy both values. Images are 1024 px squares, cropped to your shape. On Cloudflare’s free plan it stops at the daily limit; on a paid Workers plan, extra images are billed.' },
  gemini: { n: 'Google Gemini', sub: 'Paid', view: 'geminiImage', key: 'geminiImageKey', model: 'geminiImageModel', clear: 'geminiImage', ph: 'Paste your Gemini API key', c: '#1a73e8', l: 'G', help: 'Create a key at aistudio.google.com/api-keys, in a project with billing on: Google has no free tier for images. Each image is billed to your Google account, and only when someone picks Gemini.' },
  openai: { n: 'OpenAI', sub: 'Premium', view: 'openaiImage', key: 'openaiImageKey', model: 'openaiImageModel', clear: 'openaiImage', ph: 'sk-…', c: '#0f766e', l: 'O', help: 'Create a key at platform.openai.com/api-keys. Each image is billed to your OpenAI account, and only when someone picks OpenAI.' },
};

export function installImages(ctx) {
  const { S, SP, SETS, ACT, AIS, ED, ic, esc, api, user, brand, toast, modal, busy, canEdit, dim, curP, Im, addLayer, mutate, rerender, ui, scope } = ctx;
  const { document, window } = scope, $ = (q, r = document) => r.querySelector(q);

  /* ---------- the window ---------- */
  ACT.edAiImage = () => {
    if (!canEdit() || !ED.d) return;
    const d = ED.d, [w, h] = dim(), b = brand();
    const texts = curP().layers.filter((l) => l.type === 'text' && !l.hidden).map((l) => ({ text: String(l.text || '').replace(/<[^>]+>/g, ' '), size: +l.size || 0 }));
    window.dispatchEvent(new CustomEvent('studio:image', { detail: {
      id: d.id, name: d.name || 'Untitled design', brand: b.name, ratio: `${w}:${h}`, palette: hexColors(b.colors || []), prompt: postPrompt(texts), admin: user.role === 'admin',
      openSettings: () => { S.set.sec = 'images'; window.location.hash = '#/settings'; },
      apply: (how, url, iw, ih) => {
        if (ED.d !== d) throw new Error('This design was closed. Open it again to add the image');
        const fill = `url(${url}) center/cover`;
        if (how === 'bg') { mutate(() => { curP().layers = placeBackground(curP().layers, Im(0, 0, w, h, fill), [w, h]); ED.sel = null; }); toast('Background set. It is locked: unlock it in Layers to move it'); }
        else { const p = fitInside([iw, ih], [w, h]); addLayer(Im(p.x, p.y, p.w, p.h, fill, { name: 'AI image', r: 24 })); toast('Image added to the design'); }
      },
    } }));
  };

  /* ---------- Settings → AI images (the same settings as Blog Admin → Settings → AI images) ---------- */
  SETS.splice(SETS.findIndex(([k]) => k === 'ai') + 1, 0, ['images', 'AI images', 'image']);
  const st = { p: 'flux', models: {}, asked: {} };
  const shown = () => S.set.sec === 'images' && /^#\/settings/.test(window.location.hash);
  const repaint = () => { if (shown()) { const typed = ['#igKey', '#igAcc'].map((q) => [q, $(q) && $(q).value]); rerender(); typed.forEach(([q, v]) => { if (v && $(q)) $(q).value = v; }); } };
  let loading = null;
  const load = () => { loading = loading || api('/ai/settings').then((v) => { AIS.view = v; st.err = ''; }).catch((e) => { st.err = e.message; }).finally(() => { loading = null; repaint(); }); };
  const loadModels = (p) => { if (st.asked[p]) return; st.asked[p] = true; api('/ai/image-models?provider=' + p).then((r) => { st.models[p] = r.models || []; repaint(); }).catch((e) => toast(e.message)); };
  const DESC = 'Make images for your designs and article covers with AI. Keys are checked, stored encrypted on the server and never shown again. These settings are shared with Blog Admin.';
  SP.images = () => {
    const v = AIS.view;
    if (!v) {
      if (st.err) return ui.phead('AI images', DESC) + `<div class="note warn">${ic('alert', 16)}<span>${esc(st.err)}</span></div>` + ui.acts(`<button class="btn secondary" data-act="igReload">Try again</button>`, 1);
      load(); return ui.phead('AI images', DESC) + '<div class="ai-sk"><div class="skel" style="height:66px"></div><div class="skel" style="height:66px"></div><div class="skel" style="height:44px;grid-column:1/-1"></div></div>';
    }
    const of = (k) => v[PROV[k].view] || { hasKey: false }, p = st.p, P = PROV[p], cur = of(p), owner = user.role === 'admin';
    if (owner && cur.hasKey && P.model) loadModels(p);
    const ids = (st.models[p] || []).map((m) => m.id); if (cur.model && !ids.includes(cur.model)) ids.unshift(cur.model);
    const card = (k) => `<button class="prov pick ${p === k ? 'active' : ''}" data-act="igProv" data-k="${k}" aria-pressed="${p === k}"><span class="pcirc" style="background:${PROV[k].c}">${PROV[k].l}</span><div class="grow"><b>${PROV[k].n}</b><span>${PROV[k].sub} · ${of(k).hasKey ? '<em>Ready</em>' : 'No key'}</span></div></button>`;
    return ui.phead('AI images', DESC, ui.sbadge(Object.keys(PROV).some((k) => of(k).hasKey), 'Ready', 'Not configured')) + (owner ? '' : `<div class="note">${ic('lock', 16)}<span>Only the workspace owner can change keys and models.</span></div>`) +
      `<div class="provgrid ig4">${Object.keys(PROV).map(card).join('')}</div>` +
      (owner ? ui.fgrid((p === 'cloudflare' ? ui.fld('Cloudflare Account ID', `<input class="inp" id="igAcc" autocomplete="off" spellcheck="false" aria-label="Cloudflare Account ID" placeholder="32 letters and digits" value="${esc(cur.account || '')}">`, { full: 1 }) : '') +
        ui.fld(`${P.n} key`, `<div class="inrow"><input class="inp" id="igKey" type="password" autocomplete="off" spellcheck="false" aria-label="${P.n} key" placeholder="${cur.hasKey ? 'Paste a new key to replace the saved one' : P.ph}"><button class="btn secondary" data-act="igSave">${cur.hasKey ? 'Replace key' : 'Save key'}</button>${cur.hasKey ? '<button class="btn secondary" data-act="igTest">Test</button><button class="btn ghost" data-act="igRemove" style="color:var(--neg)">Remove</button>' : ''}</div><p class="hint" id="igMsg">${cur.hasKey ? `Key saved ••••${esc(cur.last4)}. ` : ''}${P.help}</p>`, { full: 1 }) +
        (P.model ? ui.fld(`${P.n} model`, `<select class="field" id="igModel" ${cur.hasKey ? '' : 'disabled'}>${ids.map((id) => `<option ${id === cur.model ? 'selected' : ''}>${esc(id)}</option>`).join('')}</select>`, { full: 1, hint: p === 'flux' ? 'FLUX.1-schnell is the default. Check another model’s licence before commercial use.' : 'Image models your key can use.' }) : '')) : '') +
      `<div class="ai-uses"><b>Where it’s used</b><ul><li>${ic('upload', 15)}<span><b>Studio → Uploads → Generate with AI</b>: images in your brand’s colors, at the design’s size.</span></li><li>${ic('doc', 15)}<span><b>Blog Admin → an article’s cover image</b>: covers that match your previous ones.</span></li></ul></div>`;
  };
  const put = async (body) => { AIS.view = await api('/ai/settings', { method: 'PUT', body }); };
  Object.assign(ACT, {
    igReload: () => { st.err = ''; rerender(); },
    igProv: (a) => { st.p = a.dataset.k; rerender(); },
    igSave: async (a) => {
      const P = PROV[st.p], i = $('#igKey'), key = i.value.trim(), msg = $('#igMsg'), ac = $('#igAcc'), acc = ac && ac.value.trim(), cur = AIS.view[P.view] || {}, moved = ac && cur.hasKey && acc !== cur.account;
      if (ac && !acc) { ac.focus(); return toast('Paste your Account ID first'); }
      if (!key && !moved) { i.focus(); return toast('Paste the key first'); }
      busy(a, true, 'Checking…');
      try { await put({ ...(key ? { [P.key]: key } : {}), ...(ac ? { cloudflareAccountId: acc } : {}) }); checkKeySaved(AIS.view, P.view); delete st.asked[st.p]; i.value = ''; rerender(); toast(`${P.n} key checked and saved`); }
      catch (e) { busy(a, false); if (msg) { msg.textContent = e.message; msg.style.color = 'var(--neg)'; } }
    },
    igTest: async (a) => { busy(a, true, 'Testing…'); try { await api('/ai/images/test', { method: 'POST', body: { provider: st.p } }); toast(`${PROV[st.p].n} accepted the key`); } catch (e) { toast(e.message); } busy(a, false); },
    igRemove: () => {
      const p = st.p, P = PROV[p];
      modal(`<div class="mh"><h2>Remove the ${P.n} key?</h2><button class="btn ghost icon sm" data-close aria-label="Close">${ic('x')}</button></div><div class="mb"><p class="sm-t">Nobody can generate images with ${P.n} in Social Media or Blog Admin until a new key is saved.${p === 'flux' ? ' AI music in the video editor uses this token too.' : ''}</p></div><div class="mf"><button class="btn secondary" data-close>Cancel</button><button class="btn danger" id="igRmGo">Remove key</button></div>`, {
        onMount: (bg, close) => $('#igRmGo', bg).addEventListener('click', async (e) => { busy(e.currentTarget, true, 'Removing…'); try { await put({ clearKeys: [P.clear] }); delete st.asked[p]; delete st.models[p]; close(); rerender(); toast('Key removed'); } catch (x) { close(); toast(x.message); } }),
      });
    },
  });
  document.addEventListener('change', async (e) => {
    if (e.target.id !== 'igModel') return;
    try { await put({ [PROV[st.p].model]: e.target.value }); toast('Model saved'); } catch (x) { toast(x.message); rerender(); }
  });
}
