"use client";
import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import CoverCanvas from "./CoverCanvas";
import Icon from "./Icon";
import { Cta, PillBtn } from "./ui";
import { api } from "@/lib/api";
import { drawCover, shown, type CoverDesign } from "@/lib/cover-design";
import { COVER_LOGOS } from "@/lib/cover-logos";
import { readPrompt } from "@/lib/cover-prompt";
import { drawStage, STAGES } from "@/lib/cover-stage";
import { createSession, downloadPng, ratioOf, type ImageOut, type ImageReq, type Job, type Provider, type Slot } from "@/lib/image-gen";

type Options = { providers: { id: Provider; ready: boolean }[]; blog: { ratio: string } };
const BILLED: Partial<Record<Provider, string>> = { gemini: "Google Gemini", openai: "OpenAI" };
const validRatio = (r: string | null) => { const v = r ? ratioOf(r) : 0; return v >= 0.334 && v <= 3 ? r! : null; };

/**
 * The article's cover in two steps. "Generate prompt": the AI reads the article and writes the whole cover in words
 * (picture, background, composition, text, logos, places). "Generate image": two covers that follow it. The prompt is the
 * only thing to edit: its words and logos are drawn by the app and change at once, its picture with the next image.
 */
export default function CoverMaker({ slug, prompt, admin, inputClass, onPrompt, askPrompt, savePrompt, onUse }: {
  slug: string; prompt: string; admin: boolean; inputClass: string; onPrompt: (text: string) => void;
  askPrompt: (avoid: string[]) => Promise<{ coverPrompt: string; alt: string }>; onUse: (c: { url: string; prompt: string; alt: string }) => void;
  /** Keeps the prompt in the article, alone, at each generation. False: a new article, kept with it on its first save */
  savePrompt: (text: string) => Promise<boolean>;
}) {
  const [session] = useState(() => createSession((r: ImageReq) => api<ImageOut>("/ai/images", { method: "POST", body: { ...r, use: "blog", ...(slug ? { slug } : {}) } })));
  const s = useSyncExternalStore(session.subscribe, session.get, session.get);
  const [busy, setBusy] = useState<"" | "prompt" | "image" | "use">(""), [err, setErr] = useState(""), [noKey, setNoKey] = useState(false), [paid, setPaid] = useState<Provider | null>(null), [usedUp, setUsedUp] = useState(false);
  const [text, setText] = useState(true), [moved, setMoved] = useState<Record<string, { x: number; y: number }>>({});
  const [kept, setKept] = useState<{ text: string; note: string; bad?: boolean } | null>(null);
  const stages = useRef(0), alts = useRef(new Map<string, string>()), seen = useRef<string[]>([]), made = useRef(""); // made: the prompt the covers on screen came from
  const plan = useMemo(() => readPrompt(prompt), [prompt]), empty = plan.image.length < 3;
  const cur = s.slots.find((x) => x.id === s.picked) ?? s.slots[0], loading = s.slots.some((x) => x.state === "loading");
  const mine = (x: Slot) => x.from === made.current || x.id === cur?.id;
  /** The covers of the last prompt follow what is being edited; older ones keep the prompt they were made from */
  const designOf = (x: Slot): CoverDesign => {
    const live = mine(x), d = live ? plan.design : readPrompt(x.from ?? "").design;
    return { ...d, logos: d.logos?.map((l) => (live && moved[l.id] ? { ...l, ...moved[l.id] } : l)), ...(x.out?.model === "stage" && d.logoStyle === "badge" ? { logoStyle: "hero" as const, logos: d.logos?.map(({ id, x: lx }) => ({ id, x: lx })) } : {}) };
  };
  const design = cur ? designOf(cur) : plan.design, cover = shown(design, text);

  /** In the background: a failed save never stops a generation, it is only said */
  const keep = (t: string) => { void savePrompt(t).then((ok) => setKept({ text: t, note: ok ? "Prompt saved" : "The prompt will be saved with the new article" }), (e: any) => setKept({ text: t, note: `The prompt was not saved: ${e.message}`, bad: true })); };
  const writePrompt = async () => {
    setBusy("prompt"); setErr("");
    try { const r = await askPrompt(seen.current.slice(-5)); alts.current.set(r.coverPrompt, r.alt); seen.current.push(r.coverPrompt.slice(0, 900)); setMoved({}); onPrompt(r.coverPrompt); keep(r.coverPrompt); } catch (e: any) { setErr(e.message); }
    setBusy("");
  };
  const stage = (podium: boolean, ratio: string): ImageOut => { const k = stages.current++ % STAGES.length, c = document.createElement("canvas"); drawStage(c, k, podium, 1600, Math.max(1, ratioOf(ratio))); return { image: c.toDataURL("image/webp", 0.94), width: c.width, height: c.height, model: "stage" }; };
  const makeImages = async () => {
    keep(prompt); setBusy("image"); setErr(""); setNoKey(false); setUsedUp(false);
    try {
      const opt = await api<Options>("/ai/images/options"), ready = opt.providers.filter((p) => p.ready).map((p) => p.id), provider = ready[0];
      setPaid(ready.find((p) => BILLED[p]) ?? null); setNoKey(!provider);
      const ratio = validRatio(plan.ratio) ?? opt.blog.ratio, d = plan.design, onStage = !!d.logos?.length && d.logoStyle === "hero";
      const job: Job = { req: { prompt: plan.image.slice(0, 3000), provider: provider ?? "cloudflare", ratio, style: true }, from: prompt };
      // logos that are the subject stand on a stage drawn here, where they fit exactly; the AI makes another one to compare
      const jobs: Job[] = [...(onStage ? [{ ...job, out: stage(true, ratio) }] : []), ...(provider ? (onStage ? [job] : [job, job]) : [])];
      if (jobs.length) { made.current = prompt; void session.batch(jobs).then(() => fill(ratio)); }
    } catch (e: any) { setErr(e.message); }
    setBusy("");
  };
  /** No free image left today: the covers are finished on a background drawn here rather than left empty */
  const fill = (ratio: string) => {
    const none = session.get().slots.filter((x) => x.state === "error" && /used up/i.test(x.error ?? "")); if (!none.length) return;
    setUsedUp(true); none.forEach((x) => session.replace(x.id, stage(!!readPrompt(x.from ?? "").design.logos?.length, ratio)));
  };
  const pick = (x: Slot) => { if (x.from && x.from !== made.current) { made.current = x.from; setMoved({}); onPrompt(x.from); } session.pick(x.id); };
  /** What is seen is what is used */
  const final = async (): Promise<ImageOut> => { const o = cur!.out!; if (!cover) return o; const c = document.createElement("canvas"); await drawCover(c, o.image, cover); return { ...o, image: c.toDataURL("image/webp", 0.92), width: c.width, height: c.height }; };
  /** The alt text says what is on the cover: the AI's while its prompt is unchanged, else from what is really there */
  const altOf = () => {
    const written = alts.current.get(prompt); if (written && text && cur!.out!.model !== "stage") return written;
    const names = (design.logos ?? []).map((l) => COVER_LOGOS[l.id]).filter(Boolean), head = text ? design.headline.trim() : "";
    const what = cur!.out!.model === "stage" ? (names.length ? "Black stage with red neon light" : "Black background with red neon light") : plan.image.split(/(?<=[.!?])\s/)[0].replace(/[.!?]$/, "").slice(0, 110);
    return `${what}${names.length ? `, with the ${names.join(", ")} logo${names.length > 1 ? "s" : ""}` : ""}${head ? `, titled “${head}”` : ""}`;
  };
  const use = async () => { setBusy("use"); setErr(""); try { const o = await final(), r = await api("/media/cover", { method: "POST", body: { dataUrl: o.image, model: o.model } }); onUse({ url: r.url, prompt, alt: altOf() }); } catch (e: any) { setErr(e.message); } setBusy(""); };

  return <div className="flex flex-col gap-3">
    <PillBtn className="w-full" disabled={!!busy} onClick={writePrompt}><Icon k="penLine" />{busy === "prompt" ? "Reading the article…" : prompt.trim() ? "Generate another prompt" : "Generate prompt"}</PillBtn>
    <textarea rows={prompt ? 28 : 4} style={{ ["fieldSizing" as string]: "content" }} placeholder="The prompt appears here: visual, background, composition, text, logos. You can also write your own." className={`${inputClass} leading-relaxed ${busy === "prompt" ? "animate-pulse" : ""}`} aria-label="Cover prompt" aria-busy={busy === "prompt"} readOnly={busy === "prompt"} maxLength={3000} value={prompt} onChange={(e) => onPrompt(e.target.value)} />
    {kept?.text === prompt && <p className={`flex items-center gap-1 text-xs ${kept.bad ? "text-negative" : "text-text-2"}`} role="status">{!kept.bad && <Icon k="check" size={14} />}{kept.note}</p>}
    {plan.unknown.length > 0 && <p className="text-xs text-negative" role="status">No logo available for {plan.unknown.join(", ")}. It won’t be on the cover.</p>}
    {prompt && <Cta className="w-full" disabled={!!busy || loading || empty} onClick={makeImages}><Icon k="sparkles" />{busy === "image" || loading ? "Making the image…" : s.slots.length ? "Generate image again" : "Generate image"}</Cta>}
    {cur && <>
      <div className="relative overflow-hidden rounded-12 bg-pill">
        {cur.out ? (cover ? <CoverCanvas className="block h-auto w-full" src={cur.out.image} design={cover} alt="Generated cover" onMove={(i, x, y) => setMoved((m) => ({ ...m, [design.logos![i].id]: { x, y } }))} /> : <img className="block w-full" src={cur.out.image} alt="Generated cover" />)
          : cur.state === "loading" ? <div className="flex aspect-video animate-pulse items-center justify-center text-sm text-text-2" role="status">Making this cover…</div>
          : <div className="flex aspect-video flex-col items-center justify-center gap-3 p-5 text-center text-sm text-text-2" role="alert"><p className="max-w-[380px]">{cur.error}</p><div className="flex flex-wrap justify-center gap-2"><PillBtn onClick={() => session.retry(cur.id)}>Try again</PillBtn>{paid && cur.req.provider !== paid && <PillBtn onClick={() => session.retry(cur.id, paid)}>Use {BILLED[paid]} (paid)</PillBtn>}</div></div>}
      </div>
      {s.slots.length > 1 && <div className="grid grid-cols-4 gap-2" role="group" aria-label="Covers">{s.slots.map((x, i) => { const d = shown(designOf(x), text); return (
        <button type="button" key={x.id} aria-pressed={x.id === cur.id} aria-label={`Cover ${i + 1}${x.state === "loading" ? ", being made" : x.state === "error" ? ", failed" : ""}`} onClick={() => pick(x)} className={`flex aspect-video cursor-pointer items-center justify-center overflow-hidden rounded-10 border-2 bg-pill ${x.id === cur.id ? "border-accent" : "border-transparent hover:border-border"}`}>
          {x.out ? (d ? <CoverCanvas className="size-full object-cover" width={480} src={x.out.image} design={d} alt="" /> : <img className="size-full object-cover" src={x.out.image} alt="" />) : x.state === "loading" ? <span className="size-full animate-pulse bg-icon" /> : <Icon k="alert" size={18} className="text-negative" />}
        </button>); })}</div>}
      {cur.out && <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex cursor-pointer items-center gap-2 text-sm"><input type="checkbox" role="switch" className="size-4 accent-[var(--accent)]" checked={text} onChange={(e) => setText(e.target.checked)} />Show the text</label>
        <span className="flex gap-2"><PillBtn title="Download" aria-label="Download" onClick={() => final().then((o) => downloadPng(o, (slug || "cover") + "-cover")).catch((e) => setErr(e.message))}><Icon k="download" /></PillBtn><Cta disabled={!!busy} onClick={use}>{busy === "use" ? "Adding…" : "Use as cover"}</Cta></span>
      </div>}
    </>}
    {usedUp && <p className="text-xs text-text-2" role="status">Today’s free AI images are used up, so a background drawn by the app is used. AI images come back at midnight UTC.{paid && cur?.out?.model === "stage" && <> <button type="button" className="cursor-pointer text-accent hover:underline" onClick={() => session.retry(cur.id, paid)}>Make this one with {BILLED[paid]} (paid)</button></>}</p>}
    {noKey && <p className="text-xs text-text-2">{admin ? <><Link className="text-accent" href="/blog/settings?s=cover">Connect an image model</Link> to draw the picture. Cloudflare’s is free.</> : "Ask an admin to connect an image model in Settings → AI images."}</p>}
    {err && <p className="text-xs text-negative" role="alert">{err}</p>}
  </div>;
}
