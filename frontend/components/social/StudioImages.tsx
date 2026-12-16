"use client";
import { useEffect, useRef, useState } from "react";
import ImageGen, { newImageSession } from "@/components/ImageGen";
import { api } from "@/lib/api";
import type { ImageOut, Session } from "@/lib/image-gen";

/** What the studio engine sends to open the generator (studio/image-gen-ui.js) */
type Ask = {
  id: string; name: string; brand: string; ratio: string; palette: string[]; prompt: string; admin: boolean;
  openSettings: () => void; apply: (how: "layer" | "bg", url: string, w: number, h: number) => void;
};

/** The AI image window of the Social Media studio. Its images stay while the same design is open. */
export default function StudioImages() {
  const [ask, setAsk] = useState<Ask | null>(null);
  const kept = useRef<{ id: string; session: Session } | null>(null);
  useEffect(() => {
    const open = (e: Event) => {
      const a = (e as CustomEvent<Ask>).detail;
      if (kept.current?.id !== a.id) kept.current = { id: a.id, session: newImageSession(a.palette, { prompt: a.prompt }) };
      setAsk(a);
    };
    const leave = () => { setAsk(null); if (!location.hash.startsWith("#/editor")) kept.current = null; };
    addEventListener("studio:image", open); addEventListener("hashchange", leave);
    return () => { removeEventListener("studio:image", open); removeEventListener("hashchange", leave); };
  }, []);
  if (!ask || !kept.current) return null;
  const use = (how: "layer" | "bg") => async (o: ImageOut) => {
    const r = await api("/media/assets", { method: "POST", body: { dataUrl: o.image } });
    ask.apply(how, r.url, o.width, o.height); setAsk(null);
  };
  return (
    <ImageGen key={ask.id} session={kept.current.session} title="Generate an image" subtitle={`${ask.name} · ${ask.brand}`} admin={ask.admin}
      fileName={ask.name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "image"}
      own={{ ratio: ask.ratio, label: "This design" }} palette={ask.palette}
      actions={[{ label: "Set as background", busy: "Adding…", run: use("bg") }, { label: "Add to design", busy: "Adding…", run: use("layer") }]}
      onSettings={() => { setAsk(null); ask.openSettings(); }} onClose={() => setAsk(null)} />
  );
}
