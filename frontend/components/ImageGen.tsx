"use client";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Icon, { type IconKey } from "./Icon";
import { api } from "@/lib/api";
import { createSession, downloadPng, ratioOf, shapesFor, type Draft, type ImageOut, type ImageReq, type Provider, type Session } from "@/lib/image-gen";

/**
 * The image generator window of the Social Media studio (article covers have components/CoverMaker.tsx).
 * Its styles are in styles/image-gen.css, not Tailwind: the studio has no CSS reset. What to do with the chosen image
 * is the host's business (`actions`). API keys never come here: the options only say which provider is ready.
 */
type Options = { providers: { id: Provider; ready: boolean; model: string }[]; left: number; limit: number };
export type ImageAction = { label: string; busy: string; run: (o: ImageOut) => Promise<void> };
type Props = {
  session: Session; title: string; subtitle: string; admin: boolean; fileName: string;
  /** The design's shape and the brand's colours */
  own: { ratio: string; label: string }; palette: string[];
  actions: ImageAction[]; onSettings: () => void; onClose: () => void;
};
const PROVIDERS: Record<Provider, { name: string; tag: string; note: string }> = {
  flux: { name: "FLUX Schnell", tag: "Fast", note: "Good for most images" },
  cloudflare: { name: "Cloudflare FLUX", tag: "Free", note: "Daily free allowance, up to 1024 px" },
  gemini: { name: "Google Gemini", tag: "Paid", note: "Follows detailed prompts" },
  openai: { name: "OpenAI", tag: "Premium · paid", note: "Finer detail, slower" },
};
const USUAL = ["1:1", "4:5", "9:16", "16:9"];
const modelName = (m: string) => m.split("/").pop() || m;

export const newImageSession = (palette: string[], draft: Partial<Draft> = {}) =>
  createSession((r: ImageReq) => api<ImageOut>("/ai/images", { method: "POST", body: { ...r, use: "social", palette } }), draft);

const ShapeIcon = ({ ratio }: { ratio: string }) => { const r = ratioOf(ratio); return <i className="ig-shape" aria-hidden style={{ width: r >= 1 ? 16 : Math.max(6, 16 * r), height: r >= 1 ? Math.max(6, 16 / r) : 16 }} />; };
const Btn = ({ k, children, primary, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { k?: IconKey; primary?: boolean }) => <button type="button" {...p} className={`ig-btn ${primary ? "primary" : ""}`}>{k && <Icon k={k} size={16} />}{children}</button>;

export default function ImageGen({ session, title, subtitle, admin, fileName, own, palette, actions, onSettings, onClose }: Props) {
  const s = useSyncExternalStore(session.subscribe, session.get, session.get), d = s.draft;
  const dlg = useRef<HTMLDialogElement>(null), ta = useRef<HTMLTextAreaElement>(null), view = useRef<HTMLElement>(null), uid = useId();
  const [opt, setOpt] = useState<Options | null>(null), [err, setErr] = useState(""), [loadErr, setLoadErr] = useState("");
  const [busy, setBusy] = useState(""); // the label of the action running
  const load = () => { setLoadErr(""); api<Options>("/ai/images/options").then((o) => { setOpt(o); session.setLeft(o.left); }).catch((e) => setLoadErr(e.message)); };
  useEffect(load, [session]);
  // back from the settings tab with a new key: look again
  const waiting = !!opt && !opt.providers.some((p) => p.ready);
  useEffect(() => { if (!waiting) return; window.addEventListener("focus", load); return () => window.removeEventListener("focus", load); /* eslint-disable-next-line */ }, [waiting]);

  const ready = opt?.providers.filter((p) => p.ready) ?? [];
  const provider: Provider = d.provider && ready.some((p) => p.id === d.provider) ? d.provider : ready[0]?.id ?? "flux"; // FLUX comes first: a paid one only when picked, or when FLUX has no key
  const shapes = shapesFor(own, USUAL);
  const ratio = shapes.find((x) => Math.abs(ratioOf(x.ratio) - ratioOf(d.ratio || shapes[0].ratio)) < 0.011)?.ratio ?? shapes[0].ratio;
  const canStyle = palette.length > 0;
  const loading = s.slots.some((x) => x.state === "loading"), left = s.left, n = left != null && left > 0 ? Math.min(d.n, left) : d.n;
  const cur = s.slots.find((x) => x.id === s.picked) ?? s.slots[0], out = cur?.out;
  const blocked = !opt || !ready.length || loading || !!busy || left === 0 || d.prompt.trim().length < 3;

  const go = (req: ImageReq, count: number) => { setErr(""); void session.generate(req, count); if (matchMedia("(max-width: 820px)").matches) requestAnimationFrame(() => { const v = view.current, b = v?.parentElement; if (v && b) b.scrollTop += v.getBoundingClientRect().top - b.getBoundingClientRect().top; }); }; // phones: the results are below the form
  const generate = () => { if (!blocked) go({ prompt: d.prompt.trim(), provider, ratio, style: canStyle && d.style }, n); };
  const act = async (a: ImageAction) => { if (!out) return; setBusy(a.label); setErr(""); try { await a.run(out); } catch (e: any) { setErr(e.message); } setBusy(""); };

  // a native dialog: focus stays inside, Esc closes it. Its keys never reach the page behind (Esc closes the article, Delete removes a layer)
  const latest = useRef(generate); latest.current = generate;
  useEffect(() => {
    const el = dlg.current!, back = document.activeElement as HTMLElement | null;
    const key = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.target instanceof HTMLCanvasElement && e.key.startsWith("Arrow")) { e.preventDefault(); e.target.dispatchEvent(new CustomEvent("nudge", { detail: e })); return; }
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); latest.current(); } };
    el.addEventListener("keydown", key); el.showModal(); if (matchMedia("(pointer: fine)").matches) ta.current?.focus(); // not on phones: the keyboard would cover the window
    return () => { el.removeEventListener("keydown", key); el.close(); back?.isConnected && back.focus(); };
  }, []);

  const doneN = s.slots.filter((x) => x.state === "done").length;
  return createPortal(
    <dialog ref={dlg} className="ig" aria-labelledby={uid + "t"} onCancel={(e) => { e.preventDefault(); onClose(); }} onMouseDown={(e) => e.target === dlg.current && onClose()}>
      <div className="ig-in">
        <header className="ig-head"><span className="ig-mark"><Icon k="sparkles" size={18} /></span><div><h2 id={uid + "t"}>{title}</h2><p>{subtitle}</p></div><button type="button" className="ig-x" aria-label="Close" onClick={onClose}><Icon k="x" size={18} /></button></header>
        <div className="ig-body">
          <form className="ig-form" onSubmit={(e) => { e.preventDefault(); generate(); }}>
            <div className="ig-scroll">
              <div className="ig-f">
                <div className="ig-lab"><label htmlFor={uid + "p"}>Describe the image</label></div>
                <textarea id={uid + "p"} ref={ta} rows={5} maxLength={3000} dir="auto" value={d.prompt} placeholder="A glass lighthouse on a calm dark sea, soft red light, lots of empty space" onChange={(e) => session.setDraft({ prompt: e.target.value })} />
              </div>
              <fieldset className="ig-f"><legend>Shape</legend><div className="ig-chips">{shapes.map((x) => <button type="button" key={x.ratio} aria-pressed={x.ratio === ratio} onClick={() => session.setDraft({ ratio: x.ratio })}><ShapeIcon ratio={x.ratio} />{x.label}</button>)}</div></fieldset>
              {(!opt || ready.length > 0) && <fieldset className="ig-f"><legend>Model</legend>
                <div className={`ig-models ${ready.length > 2 ? "tight" : ""}`}>{ready.map(({ id, model }) => (
                  <button type="button" key={id} aria-pressed={provider === id} title={`${PROVIDERS[id].note} (${modelName(model)})`} onClick={() => session.setDraft({ provider: id })}>
                    <span><b>{PROVIDERS[id].name}</b><small>{PROVIDERS[id].note}</small></span><span className={`ig-tag ${id === "flux" ? "" : id === "cloudflare" ? "free" : "paid"}`}>{PROVIDERS[id].tag}</span>
                  </button>))}{!opt && <i className="ig-ph" />}</div>
              </fieldset>}
              <fieldset className="ig-f"><legend>Variations</legend><div className="ig-chips even">{[1, 2, 4].map((x) => <button type="button" key={x} aria-pressed={d.n === x} onClick={() => session.setDraft({ n: x })}>{x}</button>)}</div></fieldset>
              {canStyle && <label className="ig-style"><input type="checkbox" role="switch" checked={d.style} onChange={(e) => session.setDraft({ style: e.target.checked })} /><span><b>Use brand colors</b><small>{palette.slice(0, 6).map((c) => <i key={c} style={{ background: c }} title={c} />)}</small></span></label>}
            </div>
            <div className="ig-foot">
              {loadErr ? <p className="ig-note bad" role="alert">{loadErr} <button type="button" className="ig-link" onClick={load}>Try again</button></p>
                : opt && !ready.length ? <p className="ig-note">{admin ? <>Add a key to start. Cloudflare’s is free. <button type="button" className="ig-link" onClick={onSettings}>Open AI images settings</button></> : "Image generation isn’t set up yet. Ask an admin to add a key in Settings → AI images."}</p>
                : left === 0 ? <p className="ig-note">You’ve used this hour’s {opt?.limit} images. They come back as the hour passes.</p> : null}
              <button type="submit" className="ig-btn primary big" disabled={blocked}><Icon k="sparkles" size={17} />{loading ? "Generating…" : `Generate ${n === 1 ? "1 image" : n + " images"}`}</button>
              {opt && ready.length > 0 && !!left && <p className="ig-left">{left} of {opt.limit} images left this hour{provider === "cloudflare" ? " · free" : provider === "gemini" ? " · billed by Google" : provider === "openai" ? " · billed by OpenAI" : ""}</p>}
            </div>
          </form>
          <section ref={view} className="ig-view" aria-label="Results">
            <p className="ig-sr" role="status">{loading ? "Generating images" : doneN ? `${doneN} image${doneN > 1 ? "s" : ""} ready` : ""}</p>
            {!cur ? <div className="ig-empty"><Icon k="image" size={30} /><b>Your images will appear here</b><p>Describe what you want, then generate a few variations to compare.</p></div> : <>
              <div className="ig-stage">
                {cur.state === "loading" && <div className="ig-wait" style={{ aspectRatio: ratioOf(cur.req.ratio), ["--r" as string]: ratioOf(cur.req.ratio) }}><Icon k="sparkles" size={24} /><span>{cur.req.provider === "gemini" || cur.req.provider === "openai" ? `${PROVIDERS[cur.req.provider].name} can take a minute or two` : "Usually 10 to 40 seconds"}</span></div>}
                {cur.state === "error" && <div className="ig-empty" role="alert"><Icon k="alert" size={28} /><b>This one didn’t work</b><p>{cur.error}</p><Btn k="refresh" disabled={left === 0} onClick={() => session.retry(cur.id)}>Try again</Btn></div>}
                {out && <img src={out.image} alt={`Generated image: ${cur.req.prompt.slice(0, 120)}`} />}
              </div>
              {s.slots.length > 1 && <div className="ig-strip" role="group" aria-label="Variations">{s.slots.map((x, i) => (
                <button type="button" key={x.id} aria-pressed={x.id === cur.id} aria-label={`Image ${i + 1}${x.state === "loading" ? ", generating" : x.state === "error" ? ", failed" : ""}`} className={x.state} onClick={() => session.pick(x.id)}>
                  {x.out ? <img src={x.out.image} alt="" /> : x.state === "error" ? <Icon k="alert" size={18} /> : null}
                </button>))}</div>}
              {out && <div className="ig-acts">
                <span className="ig-meta">{modelName(out.model)} · {out.width} × {out.height}{out.match != null && ` · ${out.match}% color match`}</span>
                <Btn k="refresh" disabled={loading || !!busy || left === 0} title="Make another one. This one stays." onClick={() => go(cur.req, 1)}>Regenerate</Btn>
                <Btn k="download" onClick={() => downloadPng(out, fileName).catch((e) => setErr(e.message))}>Download</Btn>
                {actions.map((a, i) => <Btn key={a.label} primary={i === actions.length - 1} disabled={!!busy} onClick={() => act(a)}>{busy === a.label ? a.busy : a.label}</Btn>)}
              </div>}
            </>}
            {err && <p className="ig-note bad" role="alert">{err}</p>}
          </section>
        </div>
      </div>
    </dialog>, document.body);
}
