"use client";
import { useEffect, useRef, useState } from "react";
import Select from "./Select";
import Icon from "./Icon";
import { Cta, IconBtn, PillBtn, btn } from "./ui";
import { useFeedback } from "./feedback";
import { api } from "@/lib/api";
import { slugify } from "@/lib/seo";
import { dateOf, sectionTitle, specs, type CaseStudy, type FieldSpec } from "@/lib/portfolio";

const inp = "w-full rounded-10 border border-transparent bg-pill px-3 py-2.5 text-sm text-text-1 outline-0 focus:border-accent disabled:cursor-not-allowed disabled:opacity-60";
const tbBtn = btn("secondary", "sm", "min-w-8");
const prose = "[&_a]:text-accent [&_a]:underline [&_ol]:mb-3 [&_ol]:list-decimal [&_ol]:pl-[22px] [&_p]:mb-3 [&_ul]:mb-3 [&_ul]:list-disc [&_ul]:pl-[22px] [&_h2]:text-lg [&_h3]:text-base [&_h2]:font-semibold [&_h3]:font-semibold";

const Fr = ({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) => (
  <div className="grid grid-cols-1 gap-1 border-b border-border-soft py-3.5 min-[700px]:grid-cols-[150px_1fr] min-[700px]:gap-3">
    <label className="break-words text-sm min-[700px]:pt-2.5">{label}</label>
    <div className="min-w-0">{children}{hint && <p className="mt-1.5 text-xs text-text-3">{hint}</p>}</div>
  </div>
);

/** Small rich-text field (Framer "Formatted text"): bold, italic, lists, link, HTML source */
function RichField({ value, onChange, disabled }: { value: string; onChange: (v: string) => void; disabled: boolean }) {
  const el = useRef<HTMLDivElement>(null);
  const [src, setSrc] = useState(false);
  useEffect(() => { if (el.current && !src) el.current.innerHTML = value; /* eslint-disable-next-line */ }, [src]);
  const cmd = (c: string, v?: string) => { el.current?.focus(); document.execCommand(c, false, v); onChange(el.current!.innerHTML); };
  return (
    <div>
      {!disabled && (
        <div className="mb-2 flex flex-wrap gap-1">
          <button type="button" disabled={src} className={tbBtn} onMouseDown={(e) => { e.preventDefault(); cmd("bold"); }}><b>B</b></button>
          <button type="button" disabled={src} className={tbBtn} onMouseDown={(e) => { e.preventDefault(); cmd("italic"); }}><i>I</i></button>
          <button type="button" disabled={src} className={tbBtn} onMouseDown={(e) => { e.preventDefault(); cmd("insertUnorderedList"); }}>• List</button>
          <button type="button" disabled={src} className={tbBtn} onMouseDown={(e) => { e.preventDefault(); cmd("insertOrderedList"); }}>1. List</button>
          <button type="button" disabled={src} className={tbBtn} onMouseDown={(e) => { e.preventDefault(); const u = prompt("Link URL (empty removes the link)", "https://"); if (u === null) return; u.trim() && u !== "https://" ? cmd("createLink", u.trim()) : cmd("unlink"); }}>Link</button>
          <button type="button" className={tbBtn} onClick={() => setSrc(!src)}>&lt;/&gt;</button>
        </div>
      )}
      {src ? <textarea rows={10} className={`${inp} font-mono text-xs`} value={value} onChange={(e) => onChange(e.target.value)} />
        : <div ref={el} contentEditable={!disabled} suppressContentEditableWarning onInput={(e) => onChange(e.currentTarget.innerHTML)} className={`min-h-32 rounded-10 bg-pill p-3 text-sm leading-[1.6] outline-0 focus:ring-1 focus:ring-accent ${prose}`} />}
    </div>
  );
}

function ImageField({ value, onChange, can, toast }: { value: string; onChange: (v: string) => void; can: boolean; toast: (m: string) => void }) {
  const fi = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState(false);
  const upload = (f?: File) => {
    if (!f || !f.type.startsWith("image/")) return toast("Please choose an image file");
    const r = new FileReader();
    r.onload = () => {
      const i = new Image();
      i.onload = () => { const k = Math.min(1, 1800 / i.width), c = document.createElement("canvas"); c.width = i.width * k; c.height = i.height * k; c.getContext("2d")!.drawImage(i, 0, 0, c.width, c.height); onChange(c.toDataURL("image/webp", 0.85)); setErr(false); };
      i.src = r.result as string;
    };
    r.readAsDataURL(f);
  };
  return (
    <div>
      <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); can && upload(e.dataTransfer.files[0]); }} onClick={() => !value && can && fi.current?.click()}
        className={`relative flex aspect-video max-w-[360px] items-center justify-center overflow-hidden rounded-12 bg-pill ${value ? "border border-border" : "cursor-pointer border-[1.5px] border-dashed border-border"}`}>
        {value && !err && <img src={value} alt="" onError={() => setErr(true)} onLoad={() => setErr(false)} className="size-full bg-bg object-contain" />}
        {value && err && <div className="p-4 text-center text-xs text-negative">Image could not be loaded</div>}
        {!value && <div className="flex flex-col items-center gap-1 p-5 text-center text-xs text-text-2"><Icon k="upload" size={22} /><b className="text-sm font-medium text-text-1">Upload image</b>Drag & drop or click</div>}
      </div>
      {value && can && <div className="my-2 flex gap-2"><PillBtn onClick={() => fi.current?.click()}><Icon k="upload" />Replace</PillBtn><PillBtn onClick={() => onChange("")}>Remove</PillBtn></div>}
      <input ref={fi} type="file" accept="image/*" hidden onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
      <input className={`${inp} mt-2`} placeholder="Or paste an image URL" value={value.startsWith("data:") ? "" : value} onChange={(e) => { onChange(e.target.value); setErr(false); }} />
    </div>
  );
}

export default function CaseStudyDrawer({ item, all, can, onClose, onSaved }: { item: CaseStudy | null; all: CaseStudy[]; can: boolean; onClose: () => void; onSaved: () => Promise<void> }) {
  const { toast, ask } = useFeedback();
  const [E, setE] = useState<CaseStudy>(() => (item ? JSON.parse(JSON.stringify(item)) : { slug: "", title: "", status: "Draft", data: { Featured: "false" } }));
  const [autoSlug, setAutoSlug] = useState(!item);
  const [open, setOpen] = useState<Record<string, boolean>>({ General: true, "Brand & tags": true });
  const [busy, setBusy] = useState(false);
  const groups = specs(Object.keys(E.data));
  const setF = (k: string, v: string) => setE((e) => ({ ...e, data: { ...e.data, [k]: v }, ...(k === "Project Title" && autoSlug ? { slug: slugify(v) } : {}) }));
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);

  const save = async () => {
    if (!can) return;
    if (!E.data["Project Title"]?.trim() || !E.slug) return toast("Project title and slug are required");
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(E.slug)) return toast("Slug: lowercase letters, numbers and hyphens only");
    if (all.some((c) => c.slug === E.slug && c.slug !== item?.slug)) return toast("This slug is already used");
    setBusy(true);
    try {
      const body = { slug: E.slug, status: E.status, data: E.data };
      if (item) await api("/case-studies/" + encodeURIComponent(item.slug), { method: "PATCH", body }); else await api("/case-studies", { method: "POST", body });
      await onSaved(); toast("Case study saved"); onClose();
    } catch (e: any) { toast(e.message); }
    setBusy(false);
  };
  const del = async () => {
    if (!item || !(await ask({ t: "Delete case study?", p: `“${E.data["Project Title"] || E.slug}” will be permanently removed.`, ok: "Delete", danger: true }))) return;
    try { await api("/case-studies/" + encodeURIComponent(item.slug), { method: "DELETE" }); await onSaved(); toast("Case study deleted"); onClose(); } catch (e: any) { toast(e.message); }
  };

  const field = (f: FieldSpec) => {
    const v = E.data[f.k] ?? "";
    switch (f.type) {
      case "html": return <RichField value={v} onChange={(x) => setF(f.k, x)} disabled={!can} />;
      case "textarea": return <textarea rows={f.k === "Meta Description" ? 3 : 7} className={inp} value={v} onChange={(e) => setF(f.k, e.target.value)} />;
      case "image": return <ImageField value={v} onChange={(x) => setF(f.k, x)} can={can} toast={toast} />;
      case "video": return <><input className={inp} placeholder="https://…/video.mp4" value={v} onChange={(e) => setF(f.k, e.target.value)} />{v && <video src={v} muted controls className="mt-2 max-h-48 max-w-[360px] rounded-10 bg-black" />}</>;
      case "color": return <div className="flex items-center gap-2"><span className="size-10 shrink-0 rounded-10 border border-border" style={{ background: v || "transparent" }} /><input className={inp} placeholder="rgb(27, 85, 236)" value={v} onChange={(e) => setF(f.k, e.target.value)} /></div>;
      case "date": return <input type="date" className={`${inp} max-w-[220px]`} value={dateOf(v)} onChange={(e) => setF(f.k, e.target.value ? e.target.value + "T00:00:00.000Z" : "")} />;
      case "bool": return <label className="inline-flex cursor-pointer items-center gap-2 pt-2 text-sm"><input type="checkbox" className="size-4 accent-accent" checked={v === "true"} onChange={(e) => setF(f.k, e.target.checked ? "true" : "false")} />Show as featured</label>;
      default: return <input className={inp} value={v} onChange={(e) => setF(f.k, e.target.value)} />;
    }
  };
  const meta = E.data["Meta Description"] || "";

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/40" onClick={onClose} />
      <aside className="fixed inset-y-0 right-0 z-50 flex w-[min(760px,100%)] flex-col border-l border-border bg-surface shadow-[-20px_0_40px_rgba(0,0,0,.25)]">
        <div className="flex items-center gap-2 border-b border-border px-4 py-3 min-[700px]:px-5">
          <IconBtn onClick={onClose} aria-label="Close"><Icon k="x" /></IconBtn>
          <p className="flex-1 truncate font-medium">{can ? (item ? "Edit case study" : "New case study") : "View case study"}</p>
          {can && item && <PillBtn onClick={del}><Icon k="trash" size={18} /><span className="max-[640px]:hidden">Delete</span></PillBtn>}
          {can && <Cta onClick={save} disabled={busy}>{busy ? "Saving…" : "Save"}</Cta>}
        </div>
        <fieldset disabled={!can} className="min-w-0 flex-1 overflow-y-auto px-4 pb-10 min-[700px]:px-5">
          <Fr label="Status"><Select className="w-full" value={E.status} onChange={(v) => setE({ ...E, status: v as CaseStudy["status"] })}>{["Live", "Draft"].map((s) => <option key={s}>{s}</option>)}</Select></Fr>
          <Fr label="Slug" hint={`/${E.slug || "slug"}`}><input className={inp} value={E.slug} onChange={(e) => { setAutoSlug(false); setE({ ...E, slug: e.target.value }); }} /></Fr>
          {groups.map(({ group, fields }) => {
            const isOpen = open[group] ?? false, title = group.startsWith("Section") ? sectionTitle(fields, E.data) : "";
            const filled = fields.filter((f) => (E.data[f.k] ?? "").trim() && f.type !== "bool").length;
            return (
              <section key={group} className="border-b border-border-soft">
                <button type="button" onClick={() => setOpen({ ...open, [group]: !isOpen })} className="flex w-full cursor-pointer items-center gap-2 py-3.5 text-left">
                  <Icon k="chevD" size={16} className={`text-text-2 transition-transform ${isOpen ? "" : "-rotate-90"}`} />
                  <span className="text-sm font-semibold text-text-1">{group}</span>
                  {title && <span className="truncate text-sm text-text-2">· {title}</span>}
                  <span className="ml-auto shrink-0 text-[11px] text-text-3">{filled}/{fields.filter((f) => f.type !== "bool").length} filled</span>
                </button>
                {isOpen && <div className="pb-2">{fields.map((f) => <Fr key={f.k} label={f.label} hint={f.k === "Meta Description" ? `${meta.length}/160 characters` : f.type === "image" ? "Framer needs a hosted URL: uploads stay in this admin until you host them." : undefined}>{field(f)}</Fr>)}</div>}
              </section>
            );
          })}
        </fieldset>
      </aside>
    </>
  );
}
