"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { setShareOpener } from "@/share/open";
import type { ShareRequest } from "@/share/open";

// The sheet (and its story-card fetch) loads only when somebody taps Share.
const ShareSheet = dynamic(() => import("@/share/ShareSheet").then((m) => m.ShareSheet), { ssr: false });

/** Mounted once in Providers: any Share button calls openShare(...) and this shows the sheet. */
export function ShareHost() {
  const [request, setRequest] = useState<ShareRequest | null>(null);
  useEffect(() => {
    setShareOpener(setRequest);
    return () => setShareOpener(null);
  }, []);
  return request ? <ShareSheet key={request.path} {...request} onClose={() => setRequest(null)} /> : null;
}
