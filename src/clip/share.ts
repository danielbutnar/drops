"use client";

/**
 * Sharing a clip or card. The real share sheet with the file (Web Share Level 2) when the
 * browser can share files; otherwise the file downloads and the link is copied. Every share is
 * logged in `shares` with the ref code that travels in the link (?ref= via /r/<code>).
 */
import { randomRefCode } from "@/clip/engine/plan";
import { SITE_URL } from "@/lib/env";
import { getSupabase } from "@/lib/supabase/browser";
import type { ShareChannel, ShareKind } from "@/lib/types";

/**
 * Where shared links point: this origin, except on a laptop's localhost (phones cannot reach
 * it), where NEXT_PUBLIC_SITE_URL is used when set.
 */
export function shareOrigin(): string {
  if (typeof window === "undefined") return SITE_URL;
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname);
  return local && SITE_URL !== "" ? SITE_URL : window.location.origin;
}

export type ShareTarget = { kind: ShareKind; dropId: string; entryId: string | null; userId: string | null };

/** Logs one share. Best effort: a failed insert never blocks the share itself. */
export async function recordShare(target: ShareTarget, channel: ShareChannel, refCode: string): Promise<boolean> {
  try {
    const { error } = await getSupabase().from("shares").insert({
      kind: target.kind,
      channel,
      drop_id: target.dropId,
      entry_id: target.entryId,
      user_id: target.userId,
      ref_code: refCode,
    });
    return !error;
  } catch {
    return false;
  }
}

function download(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Phones and tablets get the share sheet; desktops download (SPEC §7). */
function isHandheld(): boolean {
  const ua = navigator.userAgent;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

export function canShareFile(file: File): boolean {
  try {
    return isHandheld() && typeof navigator.share === "function" && typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

export type ShareOutcome = { channel: ShareChannel; copied: boolean; cancelled: boolean };

/**
 * Must run inside the tap's handler: navigator.share needs the user's gesture, so nothing is
 * awaited before it. `refCode` is the code printed in the file; a second share of the same file
 * logs a fresh code for its link.
 */
export async function shareFile(input: { file: File; target: ShareTarget; refCode: string; firstShare: boolean; text: string; title: string }): Promise<ShareOutcome> {
  const code = input.firstShare ? input.refCode : randomRefCode();
  const link = `${shareOrigin()}/r/${code}`;
  if (canShareFile(input.file)) {
    const sharing = navigator.share({ files: [input.file], title: input.title, text: `${input.text} ${link}` });
    void recordShare(input.target, "web_share", code);
    try {
      await sharing;
      return { channel: "web_share", copied: false, cancelled: false };
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return { channel: "web_share", copied: false, cancelled: true };
      // Share sheet refused the file: fall back to saving it.
    }
  }
  const channel: ShareChannel = input.file.type === "image/png" ? "png" : "download";
  download(input.file);
  void recordShare(input.target, channel, code);
  const copied = await copy(link);
  return { channel, copied, cancelled: false };
}

/** Saves the file to the device (the "Save video" button) and logs it. */
export function saveFile(input: { file: File; target: ShareTarget; refCode: string; firstShare: boolean }): void {
  download(input.file);
  void recordShare(input.target, input.file.type === "image/png" ? "png" : "download", input.firstShare ? input.refCode : randomRefCode());
}

/** Copies a ref link without a file (the "Copy link" button). */
export async function shareLink(target: ShareTarget): Promise<{ link: string; copied: boolean }> {
  const code = randomRefCode();
  const link = `${shareOrigin()}/r/${code}`;
  void recordShare(target, "link", code);
  return { link, copied: await copy(link) };
}
