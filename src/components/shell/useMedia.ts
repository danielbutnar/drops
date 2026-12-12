"use client";

import { useSyncExternalStore } from "react";

/** Desktop breakpoints, the same as Tailwind's `lg` and `xl` (globals.css uses them too). */
export const DESKTOP = "(min-width: 1024px)";
export const WIDE = "(min-width: 1280px)";

/**
 * True while the media query matches. The server and the hydration pass say false (the phone
 * layout), so nothing desktop-only mounts, fetches or listens on a phone.
 */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
