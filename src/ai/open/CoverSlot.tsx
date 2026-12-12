"use client";

/**
 * Step 3, "How you post it": slice 11's <DropCoverPicker> (Post or Short video).
 * Same props and value as before, so the wizard didn't change.
 */
export { DropCoverPicker as CoverSlot } from "@/drops/video/DropCoverPicker";
export type { DropCoverValue } from "@/drops/video/model";

/** True when this build can post a Drop as a short video. */
export const COVER_VIDEO = true;
