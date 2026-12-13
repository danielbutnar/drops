"use client";

/** The 2D product shot: the garment pressed flat under a soft light. Tiles, previews and the no-WebGL fallback. */
import clsx from "clsx";
import { useEffect, useRef } from "react";
import { drawGarment, ensureFonts, primarySide, UH, UW, type Side } from "./garment";
import { useDesignSource } from "./source";
import { isDark, type MerchEntry } from "./model";

export function backdrop(ctx: CanvasRenderingContext2D, w: number, h: number, cloth: string) {
  const dark = isDark(cloth);
  const g = ctx.createRadialGradient(w / 2, h * 0.38, 0, w / 2, h * 0.5, Math.max(w, h) * 0.75);
  g.addColorStop(0, dark ? "#45454f" : "#2b2b33");
  g.addColorStop(1, dark ? "#18181d" : "#0c0c0f");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

/**
 * Draws the garment to fill its box: one side in portrait boxes, front and back side by side
 * when the box is wide (the create preview, the winner box).
 */
export function FlatLay({ entry, sides, className }: { entry: MerchEntry; sides?: Side[]; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const source = useDesignSource(entry.print.kind === "design_entry" ? entry.print.design_entry_ref : null);
  const sig = JSON.stringify(entry) + (sides ?? []).join() + (source ? source.id : "");
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let cancelled = false;
    const draw = () => {
      if (cancelled) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const W = canvas.width;
      const H = canvas.height;
      backdrop(ctx, W, H, entry.color.hex);
      const list = sides ?? (W / H > 1.25 ? (["front", "back"] as Side[]) : [primarySide(entry)]);
      const slot = W / list.length;
      const k = Math.min((slot * 0.86) / UW, (H * 0.84) / UH);
      list.forEach((side, i) => {
        const ox = slot * i + (slot - UW * k) / 2;
        const oy = (H - UH * k) / 2 + H * 0.01;
        // Contact shadow.
        const sh = ctx.createRadialGradient(ox + (UW * k) / 2, oy + UH * k * 0.98, 0, ox + (UW * k) / 2, oy + UH * k * 0.98, UW * k * 0.5);
        sh.addColorStop(0, "rgba(0,0,0,0.45)");
        sh.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = sh;
        ctx.fillRect(ox - UW * k * 0.1, oy + UH * k * 0.85, UW * k * 1.2, UH * k * 0.3);
        ctx.save();
        ctx.setTransform(k, 0, 0, k, ox, oy);
        drawGarment(ctx, entry, side, { shade: true, shadow: true });
        ctx.restore();
      });
    };
    draw();
    void ensureFonts().then(draw);
    const ro = new ResizeObserver(draw);
    ro.observe(canvas);
    return () => { cancelled = true; ro.disconnect(); };
    // sig captures entry and sides.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
  return <canvas ref={ref} aria-hidden className={clsx("block h-full w-full", className)} />;
}
