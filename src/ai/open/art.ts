"use client";

/**
 * The For You art for a new Drop, made in the browser (no designer, no AI call): the owner's mark
 * is sampled for its colours, an optional photo is shrunk, checked and focused, and
 * src/drops/cover-art.ts turns it all into drops.cover.art. The cards draw it through artProps().
 */
import { useEffect, useMemo, useState } from "react";
import { avatarPhotoUrl } from "@/components/ui/avatarArt";
import { deriveArt, hexToHsl, hslToHex, type CoverArt } from "@/drops/cover-art";
import type { Profile } from "@/lib/types";
import type { Deal } from "./model";

export type DealPhoto = { path: string; focus: [number, number]; colors: string[] };

const loaded = new Map<string, Promise<string[]>>();

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image"));
    img.src = src;
  });
}

/** The 3 strongest colours of an image: hue buckets weighted by saturation, near-greys ignored. */
export function paletteOf(source: CanvasImageSource, w: number, h: number): string[] {
  const size = 48;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return [];
  ctx.drawImage(source, 0, 0, w, h, 0, 0, size, size);
  const data = ctx.getImageData(0, 0, size, size).data;
  const buckets = Array.from({ length: 18 }, () => ({ w: 0, r: 0, g: 0, b: 0 }));
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 200) continue;
    const hex = `#${[data[i], data[i + 1], data[i + 2]].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
    const c = hexToHsl(hex);
    if (c.s < 0.2 || c.l < 0.08 || c.l > 0.92) continue;
    const bucket = buckets[Math.floor(c.h / 20) % 18];
    const weight = c.s * (1 - Math.abs(c.l - 0.5));
    bucket.w += weight;
    bucket.r += data[i] * weight;
    bucket.g += data[i + 1] * weight;
    bucket.b += data[i + 2] * weight;
  }
  return buckets.filter((b) => b.w > 1.5).sort((a, b) => b.w - a.w).slice(0, 3)
    .map((b) => `#${[b.r / b.w, b.g / b.w, b.b / b.w].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`.toUpperCase());
}

/** The owner's mark colours (their logo or photo), once per URL. Empty when there is none or it can't be read. */
export function useMarkColors(profile: Pick<Profile, "avatar"> | null): string[] {
  const url = avatarPhotoUrl(profile?.avatar);
  const [colors, setColors] = useState<{ url: string | null; colors: string[] }>({ url: null, colors: [] });
  useEffect(() => {
    if (!url) return;
    let alive = true;
    if (!loaded.has(url)) loaded.set(url, loadImage(url).then((img) => paletteOf(img, img.naturalWidth, img.naturalHeight)).catch(() => []));
    void loaded.get(url)!.then((c) => { if (alive) setColors({ url, colors: c }); });
    return () => { alive = false; };
  }, [url]);
  return url && colors.url === url ? colors.colors : [];
}

/** The art this draft will publish with. */
export function useDealArt(deal: Pick<Deal, "type" | "title" | "brief"> & { photo?: DealPhoto | null }, profile: Pick<Profile, "handle" | "avatar" | "accent_color"> | null): CoverArt {
  const markColors = useMarkColors(profile);
  const hasMark = avatarPhotoUrl(profile?.avatar) !== null;
  const photo = deal.photo ?? null;
  return useMemo(() => {
    const base = deriveArt({
      type: deal.type, title: deal.title, brief: deal.brief, handle: profile?.handle ?? "you",
      markColors, photoColors: photo?.colors, accent: profile?.accent_color ?? null,
    });
    if (photo) return { ...base, photo: photo.path, focus: photo.focus };
    return hasMark ? base : { ...base, wordmark: true };
  }, [deal.type, deal.title, deal.brief, profile?.handle, profile?.accent_color, markColors, photo, hasMark]);
}

/**
 * Where the eye goes in a photo: the centre of its strongest detail (edges, weighted by colour),
 * so the card's crop keeps the subject. Returned in % of width and height, kept off the edges.
 */
export function focusOf(source: CanvasImageSource, w: number, h: number): [number, number] {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return [50, 40];
  ctx.drawImage(source, 0, 0, w, h, 0, 0, size, size);
  const d = ctx.getImageData(0, 0, size, size).data;
  const lum = new Float32Array(size * size);
  const sat = new Float32Array(size * size);
  for (let i = 0; i < size * size; i += 1) {
    const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
    lum[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    sat[i] = max === 0 ? 0 : (max - min) / max;
  }
  const energy: { i: number; e: number }[] = [];
  for (let y = 1; y < size - 1; y += 1) {
    for (let x = 1; x < size - 1; x += 1) {
      const i = y * size + x;
      const gx = lum[i + 1] - lum[i - 1];
      const gy = lum[i + size] - lum[i - size];
      // A slight pull to the centre: photographers frame the subject there more often than not.
      const centre = 1 - 0.35 * Math.hypot(x / size - 0.5, y / size - 0.45);
      energy.push({ i, e: Math.hypot(gx, gy) * (0.6 + sat[i]) * centre });
    }
  }
  energy.sort((a, b) => b.e - a.e);
  const top = energy.slice(0, Math.max(1, Math.floor(energy.length * 0.12)));
  let sx = 0, sy = 0, sw = 0;
  for (const { i, e } of top) { sx += (i % size) * e; sy += Math.floor(i / size) * e; sw += e; }
  if (sw === 0) return [50, 40];
  const clamp = (v: number) => Math.round(Math.min(Math.max(v, 15), 85));
  return [clamp((sx / sw / size) * 100), clamp((sy / sw / size) * 100)];
}

/** Shrinks a photo to ≤ 1080 px and ≤ 1 MB (WebP), and reads its focus and colours. */
export async function preparePhoto(file: File): Promise<{ blob: Blob; focus: [number, number]; colors: string[] }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1080 / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale), h = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  let blob: Blob | null = null;
  for (const q of [0.86, 0.74, 0.6, 0.45]) {
    blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", q));
    if (blob && blob.size <= 1024 * 1024) break;
  }
  if (!blob || blob.size > 1024 * 1024) throw new Error("too_big");
  return { blob, focus: focusOf(canvas, w, h), colors: paletteOf(canvas, w, h) };
}

/** Upload: the server checks the frame (the same check as profile photos) before storing it. */
export async function uploadCoverPhoto(blob: Blob): Promise<{ ok: true; path: string } | { ok: false; error: string }> {
  const res = await fetch("/api/drops/cover-photo", { method: "POST", body: blob, headers: { "Content-Type": blob.type || "image/webp" } });
  const body = (await res.json().catch(() => ({}))) as { path?: string; error?: string };
  return res.ok && typeof body.path === "string" ? { ok: true, path: body.path } : { ok: false, error: body.error ?? "upload_failed" };
}

/** A swatch strip for the art (the three stops), for the "made from" line. */
export const swatches = (art: Pick<CoverArt, "a" | "b" | "glow">) => [art.a, art.b, art.glow].map((c) => hslToHex(hexToHsl(c)));
