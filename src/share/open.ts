import type { ShareSheetProps } from "@/share/ShareSheet";

export type ShareRequest = Omit<ShareSheetProps, "onClose">;

let opener: ((request: ShareRequest | null) => void) | null = null;

export function setShareOpener(next: typeof opener) {
  opener = next;
}

/** Opens the Share sheet. False when no host is mounted (the caller falls back to copying). */
export function openShare(request: ShareRequest): boolean {
  if (!opener) return false;
  opener(request);
  return true;
}

/** /d/<id>, /e/<id> and /u/<handle> have a 9:16 story card next to their Open Graph image. */
export function storyPathFor(path: string): string | undefined {
  return /^\/(d|e|u)\/[^/?#]+$/.test(path) ? `${path}/story-image` : undefined;
}
