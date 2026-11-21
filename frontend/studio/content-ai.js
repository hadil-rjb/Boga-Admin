/* ============================================================
   Studio Content AI: pure helpers for the AI rail (no DOM). Builds the POST /ai/social-content body from the content
   and the brand, validates what comes back (it is untrusted text) and works out what Use / Insert / Fix would write,
   so the UI never overwrites a field without a visible, undoable step. Unit-tested (content-ai.test.js).
   ============================================================ */
import { carouselSlides, SLIDE_TYPES } from './content-model.js';

const str = (v) => (v == null ? '' : String(v));

/** Field label (rail and menu) -> content path; the server names fields hook/body/cta/caption/slides */
export const AI_FIELDS = { hook: 'copy.hook', body: 'copy.body', cta: 'copy.cta', caption: 'copy.caption' };
export const AI_FIELD_LABEL = { hook: 'Hook', body: 'Body', cta: 'Call to action', caption: 'Caption', slides: 'Slides' };
/** Field ✦ menu: label and what it sends (`style` set means action 'improve') */
export const FIELD_STYLES = [['suggest', 'Suggest'], ['improve', 'Improve'], ['shorter', 'Shorter'], ['punchier', 'Punchier'], ['voice', 'Match brand voice']];
/** Only body and caption take Insert (append on a new line) */
export const canInsert = (field) => field === 'body' || field === 'caption';

/** The request body. `field`/`text`/`style` are only for 'improve'; slides are the ones the page shows (links resolved) */
export function aiRequest(action, content, brand = {}, extra = {}) {
  const c = content || {}, b = brand || {};
  const body = {
    action,
    brand: str(b.name), voice: str(b.voice), dos: str(b.dos), donts: str(b.donts),
    lang: str(b.lang) || 'English', audience: str(b.audience), cta: str(b.cta), hashtags: str(b.hashtags),
    networks: ((c.brief || {}).pf || []).slice(),
    brief: { ...(c.brief || {}) },
    copy: { ...(c.copy || {}) },
    slides: carouselSlides(c).map((s) => ({ type: s.type, title: str(s.title), body: str(s.body) })),
  };
  if (extra.field) body.field = extra.field;
  if (extra.text != null) body.text = str(extra.text);
  if (extra.style) body.style = extra.style;
  return body;
}

/** The field menu choice as a request: Suggest asks for options for that field, the rest improve the typed text */
export function fieldRequest(field, mode, content, brand) {
  const path = AI_FIELDS[field]; if (!path) return null;
  const text = path.split('.').reduce((x, k) => (x == null ? x : x[k]), content) || '';
  if (mode === 'suggest') return aiRequest(field === 'hook' ? 'hooks' : field, content, brand);
  return aiRequest('improve', content, brand, { field, text, style: mode });
}

/** Suggestion strings from a response, cleaned (strings only, trimmed, no blanks) */
export function cleanSuggestions(r) {
  return ((r && r.suggestions) || []).map((s) => str(s).trim()).filter(Boolean);
}

/** Slides from a response: known types only (else 'point'), never linked (AI text is not mirrored from hook/CTA) */
export function cleanSlides(r) {
  return ((r && r.slides) || []).filter((s) => s && typeof s === 'object').map((s) => ({
    type: SLIDE_TYPES.includes(s.type) ? s.type : 'point', title: str(s.title).trim(), body: str(s.body).trim(), linked: false,
  })).filter((s) => s.title || s.body);
}

/** Issues from a response; `fixable` when the field is a text field and a fix is given (slides: shown without Fix) */
export function cleanIssues(r) {
  return ((r && r.issues) || []).filter((i) => i && typeof i === 'object' && str(i.problem).trim()).map((i) => {
    const field = str(i.field), fix = str(i.fix).trim();
    return { field, problem: str(i.problem).trim(), fix, fixable: !!AI_FIELDS[field] && !!fix };
  });
}

/** The text a field gets from Use (replace) or Insert (append on a new line); `prev` stays for Undo */
export function applyText(current, text, mode) {
  const cur = str(current), t = str(text);
  if (mode === 'insert') return cur.trim() ? cur.replace(/\s+$/, '') + '\n' + t : t;
  return t;
}

/** A user-facing message for a failed call; a missing key points to Settings → AI */
export function aiError(e) {
  const m = (e && e.message) || 'The AI could not answer';
  return /api key|settings → ai/i.test(m) ? 'No AI key yet. Add a key in Settings → AI assistant to use suggestions.' : m;
}
