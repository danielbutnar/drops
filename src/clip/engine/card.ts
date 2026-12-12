/**
 * The personal "I helped make this" card: one 1080×1920 PNG for stories, drawn from the same
 * look as the clips. Only made-real Drops carry the stamp.
 */
import { CLIP_H, CLIP_W, drawCardFrame } from "@/clip/engine/draw";
import type { ClipLook } from "@/clip/engine/look";
import type { ClipPlan } from "@/clip/engine/plan";

export type CardExtras = {
  viewerHandle: string | null;
  /** Everyone who took part (the honest "you + N" number). */
  participants: number;
  madeRealText: string | null;
  winnerText: string;
};

export async function renderCard(plan: ClipPlan, look: ClipLook, extras: CardExtras): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = CLIP_W;
  canvas.height = CLIP_H;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("canvas_unavailable");
  drawCardFrame(ctx, plan, look, extras);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("png_failed"))), "image/png");
  });
}
