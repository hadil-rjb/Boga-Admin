// Portfolio case studies: the Framer CMS "Portfolio" collection, field by field.
// Every field is stored under its exact Framer column name, so a Framer CSV export
// imports as is and "Export CSV" produces a file Framer can import back.
import { parseCsv } from "./import";

export type CaseStudy = { slug: string; title: string; status: "Live" | "Draft"; data: Record<string, string>; updatedAt?: string };
export type FieldType = "text" | "textarea" | "html" | "image" | "video" | "color" | "date" | "bool";
export type FieldSpec = { k: string; type: FieldType; group: string; label: string };

/** Column order of the Framer Portfolio collection export */
export const COLUMNS = [
  "Slug", "Project Title", "Cover", "Cover:alt", "Meta Description", "Tag 1", "Tag 2", "Tag 3", "Brand Name", "Brand Logo", "Brand Logo:alt",
  "Sectors", "Scope", "Year", "Formated text1", "Date", "Sub Title Image 7", "Sub Title Image 7:alt", "Sub Title Video 7 — MP4", "Sub Titles 1",
  "Sub Title Contents 1", "Title Image 1", "Title Image 1:alt", "Sub Title 2", "Formated text 2", "Sub Title 3", "Formatted text 3", "Sub Title Image 3",
  "Sub Title Image 3:alt", "SubTitle 4", "Formatted text 4", "Sub Title Image 4", "Sub Title Image 4:alt", "Sub Title 5", "Formatted text 5", "Sub Title Image 5",
  "Sub Title Image 5:alt", "Sub Title 6", "Formatted text 6", "Sub Title Image 6", "Sub Title Image 6:alt", "Formatted text 7", "Sub Title 8", "Sub Title Image 8",
  "Sub Title Image 8:alt", "Sub Title 9", "Formatted text 9", "Sub title image 9", "Sub title image 9:alt", "Tint", "Tint 2", "Sub Title 10", "Formatted text 10",
  "Sub title image 10", "Sub title image 10:alt", "Sub Title 13", "Featured",
];

const GENERAL = ["Project Title", "Meta Description", "Cover", "Cover:alt", "Date", "Year", "Featured"];
const BRAND = ["Brand Name", "Brand Logo", "Brand Logo:alt", "Sectors", "Scope", "Tag 1", "Tag 2", "Tag 3", "Tint", "Tint 2"];

export function fieldType(k: string): FieldType {
  if (k.endsWith(":alt")) return "text";
  if (/MP4/i.test(k)) return "video";
  if (/^format+ed text/i.test(k)) return "html";
  if (k === "Sub Title Contents 1" || k === "Meta Description") return "textarea";
  if (/^tint/i.test(k)) return "color";
  if (k === "Date") return "date";
  if (k === "Featured") return "bool";
  if (/image|logo|^cover$/i.test(k)) return "image";
  return "text";
}
const groupOf = (k: string) => {
  if (GENERAL.includes(k)) return "General";
  if (BRAND.includes(k)) return "Brand & tags";
  const n = k.match(/(\d+)(?::alt)?(?:\s*—.*)?$/)?.[1];
  return n ? `Section ${n}` : "Other";
};
const labelOf = (k: string) => k.replace(/^Formated/, "Formatted").replace(/text(\d)/, "text $1");

/** Editor layout: General, Brand & tags, then Section 1…13 (fields inside a group keep the Framer order) */
export function specs(extra: string[] = []): { group: string; fields: FieldSpec[] }[] {
  const keys = [...GENERAL, ...BRAND, ...COLUMNS.filter((k) => k !== "Slug" && !GENERAL.includes(k) && !BRAND.includes(k)), ...extra.filter((k) => k !== "Slug" && !COLUMNS.includes(k))];
  const groups = new Map<string, FieldSpec[]>();
  for (const k of keys) {
    const g = groupOf(k);
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g)!.push({ k, type: fieldType(k), group: g, label: labelOf(k) });
  }
  const rank = (g: string) => (g === "General" ? -2 : g === "Brand & tags" ? -1 : g === "Other" ? 999 : Number(g.split(" ")[1]));
  return [...groups.entries()].sort((a, b) => rank(a[0]) - rank(b[0])).map(([group, fields]) => ({ group, fields }));
}

/** Title shown for a section group: the value of its subtitle field ("Project Overview", "Outcome"…) */
export function sectionTitle(fields: FieldSpec[], data: Record<string, string>) {
  const f = fields.find((x) => /^sub ?titles? \d+$/i.test(x.k));
  return f ? data[f.k]?.trim() || "" : "";
}

export const dateOf = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : "");

// ───────── CSV ─────────

export type ImportRow = { slug: string; data: Record<string, string>; error?: string };
export function parsePortfolioCsv(text: string): { headers: string[]; rows: ImportRow[] } {
  const g = parseCsv(text).filter((r) => r.some((c) => c.trim()));
  if (!g.length) return { headers: [], rows: [] };
  const headers = g[0].map((h) => h.trim());
  const si = headers.findIndex((h) => h.toLowerCase() === "slug");
  const rows = g.slice(1).map((r) => {
    const data: Record<string, string> = {};
    headers.forEach((h, i) => { if (h && i !== si) data[h] = r[i] ?? ""; });
    const slug = (si >= 0 ? r[si] : "").trim();
    const error = !slug ? "Missing slug" : !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ? "Invalid slug" : !data["Project Title"]?.trim() ? "Missing project title" : undefined;
    return { slug, data, error };
  });
  return { headers, rows };
}

export function exportPortfolioCsv(list: CaseStudy[]) {
  const extra = [...new Set(list.flatMap((c) => Object.keys(c.data)))].filter((k) => !COLUMNS.includes(k));
  const cols = [...COLUMNS, ...extra];
  const q = (s: unknown) => '"' + String(s ?? "").replace(/"/g, '""') + '"';
  const lines = [cols.map(q).join(","), ...list.map((c) => cols.map((k) => q(k === "Slug" ? c.slug : c.data[k])).join(","))];
  const l = document.createElement("a");
  l.href = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
  l.download = "portfolio-export.csv"; l.click();
}
