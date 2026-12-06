"use client";
import { useEffect, useRef, useState } from "react";
import Icon from "./Icon";
import { Cta, IconBtn, PillBtn } from "./ui";
import { useFeedback } from "./feedback";
import { api } from "@/lib/api";
import { plural } from "@/lib/seo";
import { parsePortfolioCsv, type CaseStudy, type ImportRow } from "@/lib/portfolio";

/** Import a Framer "Portfolio" CSV export: one row per case study, columns kept by name */
export default function ImportPortfolioDialog({ existing, onClose, onDone }: { existing: CaseStudy[]; onClose: () => void; onDone: () => Promise<void> }) {
  const { toast } = useFeedback();
  const fi = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [mode, setMode] = useState<"skip" | "update">("update");
  const [busy, setBusy] = useState(false);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [busy, onClose]);

  const pick = async (f?: File | null) => {
    if (!f) return;
    if (!/\.csv$/i.test(f.name)) return toast("Choose the .csv file exported from Framer");
    const { rows } = parsePortfolioCsv(await f.text());
    if (!rows.length) return toast("No rows found in this file");
    setName(f.name); setRows(rows);
  };
  const slugs = new Set(existing.map((c) => c.slug));
  const valid = (rows || []).filter((r) => !r.error);
  const isNew = valid.filter((r) => !slugs.has(r.slug)).length, dup = valid.length - isNew;
  const sending = mode === "update" ? valid : valid.filter((r) => !slugs.has(r.slug));

  const go = async () => {
    setBusy(true);
    try {
      const r = await api<{ created: number; updated: number; skipped: number }>("/case-studies/import", { method: "POST", body: { mode, rows: sending.map((x) => ({ slug: x.slug, data: x.data })) } });
      await onDone();
      toast(`Imported: ${r.created} created, ${r.updated} updated${r.skipped ? `, ${r.skipped} skipped` : ""}`);
      onClose();
    } catch (e: any) { toast(e.message); }
    setBusy(false);
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={() => !busy && onClose()}>
      <div onClick={(e) => e.stopPropagation()} className="flex max-h-[85vh] w-[min(620px,100%)] flex-col overflow-hidden rounded-16 border border-border bg-surface shadow-[0_24px_60px_rgba(0,0,0,.3)]">
        <div className="flex items-center gap-2 border-b border-border px-5 py-3.5">
          <p className="flex-1 font-medium">Import case studies</p>
          <IconBtn onClick={onClose} disabled={busy} aria-label="Close"><Icon k="x" /></IconBtn>
        </div>
        <div className="flex flex-col gap-4 overflow-y-auto p-5">
          <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files[0]); }} onClick={() => fi.current?.click()}
            className="flex cursor-pointer flex-col items-center gap-1 rounded-12 border-[1.5px] border-dashed border-border bg-pill p-6 text-center text-xs text-text-2 hover:border-text-3">
            <Icon k="upload" size={22} /><b className="text-sm font-medium text-text-1">{name || "Choose the Framer CSV"}</b>
            {name ? "Click to pick another file" : "Framer → CMS → Portfolio → Export CSV. Drag & drop or click."}
          </div>
          <input ref={fi} type="file" accept=".csv,text/csv" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
          {rows && (
            <>
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="rounded-full bg-positive-bg px-2.5 py-1 font-medium text-positive">{plural(isNew, "new case study", "new case studies")}</span>
                {dup > 0 && <span className="rounded-full bg-accent/[.08] px-2.5 py-1 font-medium text-accent">{dup} already here</span>}
                {rows.length - valid.length > 0 && <span className="rounded-full bg-negative-bg px-2.5 py-1 font-medium text-negative">{rows.length - valid.length} invalid</span>}
              </div>
              {dup > 0 && (
                <div className="flex flex-col gap-1.5 text-sm">
                  {(["update", "skip"] as const).map((m) => (
                    <label key={m} className="flex cursor-pointer items-center gap-2"><input type="radio" className="accent-accent" checked={mode === m} onChange={() => setMode(m)} />{m === "update" ? "Overwrite existing case studies with the file" : "Keep existing case studies, add only new ones"}</label>
                  ))}
                </div>
              )}
              <ul className="divide-y divide-border-soft rounded-12 border border-border">
                {rows.map((r, i) => (
                  <li key={i} className="flex items-center gap-3 px-3 py-2">
                    {r.data.Cover ? <img src={r.data.Cover} alt="" className="size-9 shrink-0 rounded-8 bg-pill object-cover" /> : <span className="size-9 shrink-0 rounded-8 bg-pill" />}
                    <div className="min-w-0 flex-1"><div className="truncate text-sm text-text-1">{r.data["Project Title"] || "(no title)"}</div><div className="truncate text-[11px] text-text-3">/{r.slug}</div></div>
                    <span className={`shrink-0 text-[11px] font-medium ${r.error ? "text-negative" : slugs.has(r.slug) ? (mode === "update" ? "text-accent" : "text-text-3") : "text-positive"}`}>{r.error || (slugs.has(r.slug) ? (mode === "update" ? "Update" : "Skip") : "New")}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-border px-5 py-3.5">
          <PillBtn onClick={onClose} disabled={busy}>Cancel</PillBtn>
          <Cta onClick={go} disabled={busy || !sending.length}>{busy ? "Importing…" : `Import ${sending.length || ""}`.trim()}</Cta>
        </div>
      </div>
    </div>
  );
}
