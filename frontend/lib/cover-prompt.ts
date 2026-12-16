import { COVER_ICONS } from "./cover-icons";
import { COVER_LOGOS } from "./cover-logos";
import { logoSpot, MAX_ICONS, MAX_LOGOS, type CoverDesign, type CoverLogo, type Layout } from "./cover-design";

/**
 * Reads a cover prompt back (written by the AI, see formatCover in backend/src/ai/cover-ideas.ts, then edited by hand):
 * what the image model draws, and what the app draws on top. A text without our headings is a picture without words.
 */
export type CoverPlan = { image: string; ratio: string | null; design: CoverDesign; unknown: string[] };
const HEADS: [string, RegExp][] = [["visual", /^visuals?$|^visuel$/], ["setting", /^(background|setting|fond)( and light| et lumi[eè]re)?$/], ["composition", /^composition$/], ["text", /^texte?$/], ["logos", /^logos?$/], ["icons", /^ic[oô]n(e)?s?$/], ["format", /^format$/]];
const none = (v?: string) => !v?.trim() || /^(none|no|empty|aucune?|-)\.?$/i.test(v.trim());
const PLACE: [RegExp, number][] = [[/far left|extr[eê]me gauche/, 0.2], [/far right|extr[eê]me droite/, 0.8], [/left|gauche/, 0.3], [/right|droite/, 0.7], [/cent|middle|milieu/, 0.5]];
const key = (s: string) => s.toLowerCase().replace(/\(.*?\)/g, "").replace(/[^a-z0-9]/g, "");
const ALIAS: Record<string, string> = { chatgpt: "gpt", openai: "gpt", twitter: "x", claudeai: "claude", googlegemini: "gemini", amex: "americanexpress", btc: "bitcoin", eth: "ethereum" };
const BY_NAME = new Map<string, string>([...Object.keys(COVER_LOGOS).map((id) => [id, id] as const), ...Object.entries(COVER_LOGOS).map(([id, n]) => [key(n), id] as const), ...Object.entries(ALIAS)]);

export function readPrompt(text: string): CoverPlan {
  const parts: Record<string, string[]> = { visual: [] }; let at = "visual", structured = false;
  for (const line of text.replace(/\r/g, "").split("\n")) {
    const h = line.trim().replace(/^[#*\s]+|[*:\s]+$/g, "").toLowerCase(), found = HEADS.find(([, re]) => re.test(h));
    if (found) { at = found[0]; structured = true; parts[at] ??= []; } else parts[at].push(line);
  }
  const body = (k: string) => (parts[k] ?? []).join("\n").trim(), fields = (k: string) => (parts[k] ?? []).map((l) => /^\s*(?:[-*\d.)]+\s+)?([^:]{1,40}?)\s*:\s*(.*?)\s*$/.exec(l)).filter((m): m is RegExpExecArray => !!m).map((m) => [m[1].toLowerCase(), m[2], m[1]] as const);
  const t = fields("text"), get = (re: RegExp) => { const v = t.find(([k]) => re.test(k))?.[1]; return none(v) ? "" : v!.replace(/^["“«]\s*|\s*["”»]$/g, ""); };
  const pos = (t.find(([k]) => /^position/.test(k))?.[1] ?? "").toLowerCase();
  const layout: Layout = /both|each side|deux c[oô]t/.test(pos) ? "split" : /lower|bottom|statement|bas/.test(pos) ? "statement" : /^\W*(top|haut|above|cent)/.test(pos) ? "top" : "left";

  const unknown: string[] = [], rows: { id: string; place: string }[] = []; let style = "", height = "", size = "", colors = "";
  for (const [k, v, name] of fields("logos")) {
    if (/^style/.test(k)) style = v.toLowerCase(); else if (/^(height|hauteur)/.test(k)) height = v.toLowerCase(); else if (/^(size|taille)/.test(k)) size = v.toLowerCase(); else if (/^colou?rs?|^couleurs?/.test(k)) colors = v.toLowerCase();
    else { const id = BY_NAME.get(key(name)); if (!id) unknown.push(name.trim()); else if (!rows.some((r) => r.id === id) && rows.length < MAX_LOGOS) rows.push({ id, place: v.toLowerCase() }); }
  }
  const badge = /badge|small|petit/.test(style), logoStyle = badge ? "badge" as const : "hero" as const, y = /top|haut/.test(height) ? 0.3 : /bottom|bas/.test(height) ? (badge ? 0.8 : 0.68) : badge ? 0.55 : undefined;
  // a row named left to right keeps the app's own spacing; any other order or place is followed
  const n = rows.length, x = rows.map((r) => PLACE.find(([re]) => re.test(r.place))?.[1]), order = [...rows.keys()].sort((a, b) => (x[a] ?? 0.5) - (x[b] ?? 0.5)), free = x.some((v) => v == null) || new Set(x).size < n;
  const logos = rows.map((r, i): CoverLogo => { const spot = logoSpot(free ? i : order.indexOf(i), n, logoStyle); return { id: r.id, x: n === 1 ? x[0] ?? 0.5 : spot.x, y: y ?? spot.y }; });
  const ratio = /(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)/.exec(body("format"));
  return {
    image: structured ? ["visual", "setting", "composition"].map(body).filter((b) => !none(b)).join(" ").replace(/\s+/g, " ") : text.replace(/^\s*Aspect ratio\s*:.*$/gim, "").trim(),
    ratio: ratio ? `${ratio[1]}:${ratio[2]}` : null, unknown,
    design: {
      headline: get(/^(title|titre)/), sub: get(/^(small|second|petite|sous)/), big: get(/^(big|grand|gros)/), layout,
      icons: body("icons").toLowerCase().split(/[,\s]+/).filter((i) => Object.hasOwn(COVER_ICONS, i)).slice(0, MAX_ICONS),
      logos, logoStyle, logoSize: /large|big|grand/.test(size) ? 1.2 : /small|petit/.test(size) ? 0.7 : 1, logoWhite: /white|blanc/.test(colors),
    },
  };
}
