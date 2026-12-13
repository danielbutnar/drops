"use client";

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";

/**
 * Every new screen opens at its top (Daniel 13 Dec: "when I click profile on desktop it shows me
 * the bottom of the page"). Next.js skips its own scroll-to-top when the new page's first element
 * still counts as on screen, so a page that loads short and then grows (a profile streaming its
 * grids) could keep the old scroll offset. Back and Forward keep the browser's restored position,
 * and a link with a #hash keeps its anchor.
 */
export function ScrollToTop() {
  const pathname = usePathname();
  const fromHistory = useRef(false);
  const first = useRef(true);
  useEffect(() => {
    const onPop = () => { fromHistory.current = true; };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  useLayoutEffect(() => {
    if (first.current) { first.current = false; return; }
    if (fromHistory.current) { fromHistory.current = false; return; }
    if (window.location.hash) return;
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [pathname]);
  return null;
}
