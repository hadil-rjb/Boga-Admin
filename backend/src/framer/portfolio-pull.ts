// "Get from Framer" for the Portfolio collection: a Framer CMS item → case study data keyed by
// Framer field name (the same names as the Framer CSV export), and what differs from the admin's copy.
import { safeHtml, type Fld, type Item } from "./pull";

const decode = (s: string) => s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const plain = (s: string) => decode(String(s ?? "").replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();

/** Column a Framer field is stored under: its name, or a known column that extends it ("Sub Title Video 7" → "Sub Title Video 7 — MP4") */
export function columnFor(name: string, known: Iterable<string>) {
  const k = [...known];
  return k.includes(name) ? name : k.find((c) => c.startsWith(name + " —") || c.startsWith(name + " -")) ?? name;
}

/** One Framer item → case study data. Unsupported field types (references, arrays) are left out. */
export function itemToCaseStudy(it: Item, fields: Fld[], known: Iterable<string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of fields) {
    const e = it.fieldData[f.id];
    const col = columnFor(f.name, known);
    const v = e?.value;
    switch (f.type) {
      case "string": case "color": case "link": case "number": out[col] = v == null ? "" : String(v); break;
      case "formattedText": out[col] = safeHtml(v ?? ""); break;
      case "boolean": out[col] = v ? "true" : "false"; break;
      case "date": out[col] = v ? String(v) : ""; break;
      case "enum": out[col] = (f.cases ?? []).find((c) => c.id === v || c.name === v)?.name ?? ""; break;
      case "image": out[col] = v?.url ?? ""; out[`${col}:alt`] = v?.altText ? String(v.altText).trim() : ""; break;
      case "file": out[col] = v?.url ?? (typeof v === "string" ? v : ""); break;
      default: break;
    }
  }
  return out;
}

const same = (k: string, a = "", b = "") => {
  if (/^(<|$)/.test(a.trim()) && /^(<|$)/.test(b.trim()) && (a.includes("<") || b.includes("<"))) return plain(a) === plain(b);
  if (/^https?:\/\//.test(a) || /^https?:\/\//.test(b)) return a.split("?")[0] === b.split("?")[0];
  if (k === "Date") return a.slice(0, 10) === b.slice(0, 10);
  return a.replace(/\s+/g, " ").trim() === b.replace(/\s+/g, " ").trim();
};
/** Fields Framer would change (a field the admin has but Framer is empty on counts too) */
export function diffData(cur: Record<string, string>, inc: Record<string, string>): string[] {
  return Object.keys(inc).filter((k) => !same(k, cur[k] ?? "", inc[k] ?? ""));
}

/** The Portfolio collection among the project's collections: by saved id, else by name */
export function pickPortfolio(cols: { id: string; name: string }[], saved?: string) {
  return cols.find((c) => c.id === saved) ?? cols.find((c) => /portfolio/i.test(c.name)) ?? cols.find((c) => /case.?stud|work|project/i.test(c.name));
}
