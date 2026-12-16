/**
 * The image generator's session: what was asked, what came back. One per article or design, kept while the person stays
 * there, so closing the window (even mid-generation) loses nothing. Each variation is its own request: they show up one
 * by one, and a failed one leaves the others alone. No DOM here (components/ImageGen.tsx draws it).
 */
export type Provider = "flux" | "cloudflare" | "gemini" | "openai";
export type ImageReq = { prompt: string; provider: Provider; ratio: string; style: boolean };
export type ImageOut = { image: string; width: number; height: number; model: string; match?: number | null; left?: number };
export type Slot = { id: number; state: "loading" | "done" | "error"; req: ImageReq; out?: ImageOut; error?: string; from?: string };
/** Something to make: with `out`, it is made already (a stage drawn by the app). from: the cover prompt it follows */
export type Job = { req: ImageReq; out?: ImageOut; from?: string };
export type Draft = { prompt: string; provider: Provider | null; ratio: string; n: number; style: boolean };
export type Snap = { slots: Slot[]; picked: number | null; left: number | null; draft: Draft };

export const MAX_KEPT = 16;

export function createSession(run: (r: ImageReq) => Promise<ImageOut>, draft: Partial<Draft> = {}) {
  let s: Snap = { slots: [], picked: null, left: null, draft: { prompt: "", provider: null, ratio: "", n: 2, style: true, ...draft } };
  let next = 1, follow = true; // follow: the preview shows the first finished image until the person picks one
  const subs = new Set<() => void>();
  const set = (p: Partial<Snap>) => { s = { ...s, ...p }; subs.forEach((f) => f()); };
  const patch = (id: number, p: Partial<Slot>) => s.slots.map((x) => (x.id === id ? { ...x, ...p } : x));

  async function one(id: number, req: ImageReq) {
    try {
      const out = await run(req), slots = patch(id, { state: "done", out, error: undefined });
      if (!slots.some((x) => x.id === id)) return;
      const show = follow; if (show) follow = false;
      set({ slots, ...(show ? { picked: id } : {}), ...(out.left != null ? { left: s.left == null ? out.left : Math.min(s.left, out.left) } : {}) });
    } catch (e: any) { set({ slots: patch(id, { state: "error", error: e?.message || "This image could not be made" }) }); }
  }
  function batch(jobs: Job[]) {
    const fresh: Slot[] = jobs.map((j) => ({ ...j, id: next++, state: j.out ? "done" : "loading" })), first = fresh.find((x) => x.out) ?? fresh[0];
    follow = !first.out;
    set({ slots: [...fresh, ...s.slots.filter((x) => x.state !== "error")].slice(0, MAX_KEPT), picked: first.id });
    return Promise.all(fresh.filter((x) => !x.out).map((x) => one(x.id, x.req)));
  }
  return {
    get: () => s,
    subscribe: (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; },
    setDraft: (p: Partial<Draft>) => set({ draft: { ...s.draft, ...p } }),
    setLeft: (left: number) => set({ left }),
    pick: (id: number) => { follow = false; set({ picked: id }); },
    /** n new variations, in front of the ones already there (the oldest go past MAX_KEPT) */
    generate: (req: ImageReq, n: number) => batch(Array.from({ length: n }, () => ({ req }))),
    batch,
    /** Another picture for a cover, e.g. one made by the app when the provider has none left */
    replace: (id: number, out: ImageOut) => set({ slots: patch(id, { state: "done", error: undefined, out }) }),
    /** A failed variation again, in its place; with a provider, any one, made by that provider */
    retry: (id: number, provider?: Provider) => {
      const x = s.slots.find((y) => y.id === id); if (!x || (x.state !== "error" && !provider)) return Promise.resolve();
      const req = provider ? { ...x.req, provider } : x.req;
      follow = s.picked === id;
      set({ slots: patch(id, { state: "loading", error: undefined, out: undefined, req }) });
      return one(id, req);
    },
  };
}
export type Session = ReturnType<typeof createSession>;

export const ratioOf = (r: string) => { const [a, b] = r.split(":").map(Number); return a / b || 1; };
/** Shapes to choose from: the place's own shape first, then the usual ones (without repeating it) */
export function shapesFor(own: { ratio: string; label: string }, usual: string[]) {
  const r = Math.min(3, Math.max(0.334, ratioOf(own.ratio)));
  const first = { label: own.label, ratio: Math.abs(r - ratioOf(own.ratio)) < 0.001 ? own.ratio : `${r}:1` };
  return [first, ...usual.filter((u) => Math.abs(ratioOf(u) - r) > 0.01).map((u) => ({ ratio: u, label: u }))];
}

/** A first prompt from the words on the slide. Empty when there is nothing to go on. */
export function postPrompt(texts: { text: string; size: number }[]) {
  const about = [...texts].sort((a, b) => b.size - a.size).map((t) => t.text.replace(/\s+/g, " ").trim()).filter((t) => t.length > 2).slice(0, 2).join(". ").slice(0, 220);
  return about ? `An image for a social media post about: ${about.replace(/[.\s]+$/, "")}.\nOne clear subject, clean composition, calm space for a headline. No words or letters in the image.` : "";
}

/** Brand colours ({ name, hex } in a brand kit) as the API takes them: #rrggbb, six at most */
export const hexColors = (list: unknown[]) => [...new Set(list.map((c: any) => String(c?.hex ?? c).trim().toLowerCase()).map((c) => (/^#[0-9a-f]{3}$/.test(c) ? "#" + [...c.slice(1)].map((x) => x + x).join("") : c)).filter((c) => /^#[0-9a-f]{6}$/.test(c)))].slice(0, 6);

/** An API still running older code ignores a key it doesn't know and answers as if all went well: say so instead of "saved" */
export function checkKeySaved(view: any, provider: string) {
  if (!view?.[provider]?.hasKey) throw new Error("The key was not saved: the server is running an older version. Restart the API, then try again");
}

/** PNG: every network and editor opens it */
export async function downloadPng(o: ImageOut, name: string) {
  const i = new Image(); i.src = o.image; await i.decode();
  const c = document.createElement("canvas"); c.width = i.naturalWidth; c.height = i.naturalHeight; c.getContext("2d")!.drawImage(i, 0, 0);
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/png")); if (!blob) throw new Error("The image could not be downloaded");
  const a = document.createElement("a"), url = URL.createObjectURL(blob); a.href = url; a.download = name + ".png"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
