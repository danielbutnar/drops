"use client";

import { AppError } from "@/lib/errors";

const SIZE = 512;
const MAX_BYTES = 1024 * 1024;

function encode(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * Crop a picked photo to a centred square, 512 × 512, in the browser. WebP where the browser can
 * encode it (Safari can't: JPEG there), stepping quality down until it is ≤ 1 MB.
 */
export async function squarePhoto(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new AppError("photo_type");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new AppError("photo_type");
  }
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const context = canvas.getContext("2d");
  if (!context) throw new AppError("photo_type");
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  bitmap.close();
  for (const quality of [0.86, 0.75, 0.6]) {
    const webp = await encode(canvas, "image/webp", quality);
    const blob = webp && webp.type === "image/webp" ? webp : await encode(canvas, "image/jpeg", quality);
    if (blob && blob.size <= MAX_BYTES) return blob;
  }
  throw new AppError("photo_too_big");
}

/** Sends the square photo; the server checks it with AI before storing. Returns the stored path. */
export async function uploadPhoto(blob: Blob): Promise<string> {
  let response: Response;
  try {
    response = await fetch("/api/profile/photo", { method: "POST", headers: { "Content-Type": blob.type }, body: blob });
  } catch {
    throw new AppError("network");
  }
  const data = (await response.json().catch(() => ({}))) as { error?: string; photo?: string };
  if (!response.ok || typeof data.photo !== "string") throw new AppError(data.error ?? "unknown");
  return data.photo;
}

export async function removePhoto(): Promise<void> {
  let response: Response;
  try {
    response = await fetch("/api/profile/photo", { method: "DELETE" });
  } catch {
    throw new AppError("network");
  }
  if (!response.ok) {
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    throw new AppError(data.error ?? "unknown");
  }
}
