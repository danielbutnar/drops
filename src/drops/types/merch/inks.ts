/**
 * The print inks of the `merch` type, with the names the tools and the recommender use. Pure, so
 * the creator, the recommender, the Spark route and node tests share one list.
 */
import { isDark } from "./model";

/** Print inks (no green or lime, DESIGN §10.2). */
export const INKS = ["#111111", "#F7F5F0", "#FF6B3D", "#1F6F8B", "#FFD166", "#FF2E7E", "#E8D8B8", "#3B1C4A"] as const;

/** What each ink is called in words ("Sun ink reads 13:1 on Black"). */
export const INK_NAMES: Record<(typeof INKS)[number], string> = {
  "#111111": "Black", "#F7F5F0": "Bone", "#FF6B3D": "Sunset", "#1F6F8B": "Sea",
  "#FFD166": "Sun", "#FF2E7E": "Pink", "#E8D8B8": "Sand", "#3B1C4A": "Plum",
};

/** The fixed inks of the fans' NIBIRU sign (a `design_entry` print). */
export const SIGN_COLORS = ["#1F6F8B", "#FF6B3D", "#FFD166"];

export function inkName(hex: string): string {
  const key = INKS.find((i) => i.toLowerCase() === hex.toLowerCase());
  return key ? INK_NAMES[key] : hex.toUpperCase();
}

export function inkByName(name: string): string | null {
  const key = INKS.find((i) => INK_NAMES[i].toLowerCase() === name.trim().toLowerCase());
  return key ?? null;
}

/** Inks that read on this cloth: light on dark, dark on light. */
export const inksFor = (cloth: string) => (isDark(cloth) ? ["#F7F5F0", "#FFD166", "#FF6B3D"] : ["#111111", "#FF6B3D", "#1F6F8B"]);
