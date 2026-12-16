"use client";
import { useEffect, useRef } from "react";
import { drawCover, type CoverDesign, type Placed } from "@/lib/cover-design";

/** A cover as it will be used: the picture with its words and logos. With onMove, a logo can be dragged. */
export default function CoverCanvas({ src, design, alt, width, className, onMove }: { src: string; design: CoverDesign; alt: string; width?: number; className?: string; onMove?: (i: number, x: number, y: number) => void }) {
  const ref = useRef<HTMLCanvasElement>(null), at = useRef<Placed | null>(null), drag = useRef<{ i: number; dx: number; dy: number } | null>(null), key = JSON.stringify(design);
  useEffect(() => {
    let live = true; const tmp = document.createElement("canvas");
    drawCover(tmp, src, design, width).then((p) => { const c = ref.current; if (!live || !c) return; at.current = p; c.width = tmp.width; c.height = tmp.height; c.getContext("2d")!.drawImage(tmp, 0, 0); }).catch(() => {});
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, key, width]);
  const pt = (e: React.PointerEvent) => { const c = ref.current!, r = c.getBoundingClientRect(); return { x: ((e.clientX - r.left) * c.width) / r.width, y: ((e.clientY - r.top) * c.height) / r.height }; };
  const hit = (p: { x: number; y: number }) => (at.current?.logos ?? []).findIndex((l) => Math.hypot(l.x - p.x, l.y - p.y) < l.s * 0.7);
  const to = (i: number, x: number, y: number) => { const a = at.current!, lim = (v: number) => Math.round(Math.min(1.1, Math.max(-0.1, v)) * 1000) / 1000; onMove!(i, lim((x - a.ox) / a.w), lim((y - a.oy) / a.h)); };
  return <canvas ref={ref} role="img" aria-label={alt} width={16} height={9} className={className} {...(onMove && design.logos?.length ? {
    style: { touchAction: "pan-y" },
    onPointerDown: (e: React.PointerEvent) => { const p = pt(e), i = hit(p); if (i < 0) return; const l = at.current!.logos[i]; drag.current = { i, dx: l.x - p.x, dy: l.y - p.y }; e.currentTarget.setPointerCapture(e.pointerId); },
    onPointerMove: (e: React.PointerEvent<HTMLCanvasElement>) => { const p = pt(e), d = drag.current; if (d) to(d.i, p.x + d.dx, p.y + d.dy); else e.currentTarget.style.cursor = hit(p) >= 0 ? "grab" : ""; },
    onPointerUp: () => { drag.current = null; }, onPointerCancel: () => { drag.current = null; },
  } : {})} />;
}
