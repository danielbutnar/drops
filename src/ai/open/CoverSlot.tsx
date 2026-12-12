"use client";

/**
 * Step 3, "How you post it": the slot for slice 11's <DropCoverPicker> (Post or Short video).
 * Same props and value as the picker (src/drops/video/DropCoverPicker.tsx), so swapping this
 * file's body for `export { DropCoverPicker as CoverSlot } from "@/drops/video/DropCoverPicker"`
 * is the whole merge. Until then a Drop is posted as its art card.
 */
import type { ReactNode } from "react";

export type DropCoverValue =
  | { kind: "post" }
  | { kind: "video"; video_path: string; poster_path?: string | null; duration_s: number; start_s: number; sound: "original" | "track" | "none" };

export type CoverSlotProps = {
  value: DropCoverValue;
  onChange: (next: DropCoverValue) => void;
  track?: { title: string; artist: string } | null;
  texts?: string[];
  onBusyChange?: (busy: boolean) => void;
  postPreview?: ReactNode;
  initialMode?: "post" | "video";
};

/** True when this build can post a Drop as a short video. */
export const COVER_VIDEO = false;

export function CoverSlot({ postPreview }: CoverSlotProps) {
  return (
    <div data-testid="cover-picker" data-mode="post" className="flex flex-col gap-3">
      {postPreview}
    </div>
  );
}
