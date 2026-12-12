/**
 * The palette for places that cannot read CSS variables (Open Graph images are drawn on the
 * server). Same purpose names and the same values as :root in globals.css (ops/design/
 * palette-final.css sets both): change a colour in both places.
 */
export const PALETTE = {
  paper: "#050507",
  ink: "#F6F6F1",
  /** the one primary action */
  action: "#C9FF2F",
  actionInk: "#0A0B05",
  /** the winner, MADE REAL */
  win: "#F6F6F1",
  winInk: "#0A0B05",
} as const;

export type Art = { a: string; b: string; glow: string };

/** Cover art per Drop type: a -> b gradient with a glow (the [data-type] rules in globals.css). */
export const TYPE_ART: Record<string, Art> = {
  line: { a: "#7A1BFF", b: "#2E6BFF", glow: "#FF2E7E" },
  song_title: { a: "#FF2E7E", b: "#7A1BFF", glow: "#FFE45C" },
  lineup: { a: "#FF7A1F", b: "#FFE45C", glow: "#FF2E7E" },
  choice: { a: "#FF7A1F", b: "#FF2E7E", glow: "#FFE45C" },
  design: { a: "#2EE6D6", b: "#FF2E7E", glow: "#7A1BFF" },
  merch: { a: "#FFE45C", b: "#FF7A1F", glow: "#FF2E7E" },
  video_moment: { a: "#2E6BFF", b: "#2EE6D6", glow: "#FF2E7E" },
};

/** Owner palettes override the type gradient (the [data-owner] rules in globals.css). */
export const OWNER_ART: Record<string, Art> = {
  beachplease: { a: "#2A0B5E", b: "#FF2E7E", glow: "#FFB224" },
  nibiru: { a: "#140B2E", b: "#5A1E8C", glow: "#FF5FB4" },
};
