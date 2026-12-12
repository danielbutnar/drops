/**
 * The palette for places that cannot read CSS variables (Open Graph images are drawn on the
 * server). Same purpose names and the same values as :root in globals.css (ops/design/
 * palette-final.css sets both): change a colour in both places.
 */
export const PALETTE = {
  paper: "#09090B",
  ink: "#F4F1EA",
  /** the one primary action */
  action: "#F4F1EA",
  actionInk: "#0B0B0D",
  /** the winner, MADE REAL */
  win: "#E8C673",
  winInk: "#0B0B0D",
} as const;

export type Art = { a: string; b: string; glow: string };

/** Cover art per Drop type: a -> b gradient with a glow (the [data-type] rules in globals.css). */
export const TYPE_ART: Record<string, Art> = {
  line: { a: "#0A1530", b: "#27457E", glow: "#46679F" },
  song_title: { a: "#1A0B3D", b: "#4A2A96", glow: "#6A4BB8" },
  lineup: { a: "#04201F", b: "#1F5C58", glow: "#2B736C" },
  choice: { a: "#2A0A2E", b: "#7A2466", glow: "#9A3F86" },
  design: { a: "#0B1E12", b: "#285C3A", glow: "#387249" },
  merch: { a: "#241A05", b: "#6B4E10", glow: "#846519" },
  video_moment: { a: "#071A24", b: "#1D5470", glow: "#2A6F8E" },
};

/** Owner palettes override the type gradient (the [data-owner] rules in globals.css). */
export const OWNER_ART: Record<string, Art> = {
  beachplease: { a: "#1A0F2E", b: "#6B2E5A", glow: "#9E4F63" },
  nibiru: { a: "#0E0A1F", b: "#3A2266", glow: "#5A3E99" },
};
