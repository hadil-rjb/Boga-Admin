/* ============================================================
   A brand's earlier visuals (pure): which pictures of its templates to look at, and which ones a new picture should follow.
   Claude sorts them and puts their style in words once (POST /ai/visual-style); the answer is kept on the brand
   (brand.visualStyle) until its pictures change. ai-image.js uses it for every picture made in the brand's style.
   ============================================================ */
const MEDIA = /\/media\/([0-9a-f]{24})\./, idOf = (s) => (MEDIA.exec(String(s || '')) || [])[1];
const MAX = 48, AI_NAME = /^(AI image|AI background|Element( \d+)?|Visual)$/;

/** The ids of the pictures that may be visuals: whole, visible, not an effect laid over the page (blend modes), not a logo. From its templates, else its designs */
export function brandPictures(b, designs = [], dims = () => [1080, 1350]) {
  const logos = new Set([...((b && b.logos) || [])].map((l) => idOf(l.src)).filter(Boolean));
  const from = (pages, own) => {
    const out = new Set();
    for (const { layers, ratio } of pages) { const [W, H] = dims(ratio); for (const l of layers || []) { const id = l.type === 'image' && !l.icon && idOf(l.fill); if (id && !logos.has(id) && !l.hidden && (l.op ?? 1) >= 0.75 && (!l.blend || l.blend === 'normal') && (l.w * l.h) / (W * H) >= 0.04 && !(own && AI_NAME.test(l.name || ''))) out.add(id); } }
    return [...out].slice(0, MAX);
  };
  const ts = from(((b && b.templates) || []).flatMap((t) => [t, ...(t.versions || []).map((v) => ({ ...v, ratio: v.ratio || t.ratio }))]));
  return ts.length ? ts : from((designs || []).flatMap((d) => (d.pages || []).map((p) => ({ layers: p.layers, ratio: d.ratio }))), true);
}
/** Changes when the pictures do, whatever their order */
export const visualKey = (ids) => { let h = 5381; for (const c of [...ids].sort().join('')) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return ids.length + '-' + h.toString(36); };

const words = (s) => new Set((String(s || '').toLowerCase().match(/[a-z]{4,}/g) || []).map((w) => w.replace(/(es|s)$/, '')));
/** What goes with a request: the closest earlier visuals of the same kind (same words first, then the most typical), and the style in words */
export function pickRefs(v, prompt, element, n = 3) {
  if (!v) return { ids: [], look: '' }; const want = words(prompt), kind = element ? 'element' : 'scene';
  const list = (v.pictures || []).filter((p) => p.kind === kind).map((p, i) => ({ p, i, s: [...words(p.what)].filter((w) => want.has(w)).length }));
  return { ids: list.sort((a, b) => b.s - a.s || a.i - b.i).slice(0, n).map((x) => x.p.id), look: v[kind] || '' };
}
/** What the Agent is told */
export const forAgentVisuals = (v) => (v && (v.pictures || []).length ? { elementStyle: v.element, sceneStyle: v.scene, made: v.pictures.map((p) => p.what) } : undefined);
