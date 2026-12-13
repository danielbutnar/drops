"use client";

import type { ReactNode } from "react";
import { RefCapture } from "@/clip/RefCapture";
import { AuthSheetProvider } from "@/components/shell/AuthSheet";
import { InputAids } from "@/components/shell/InputAids";
import { ShareHost } from "@/share/ShareHost";
import { ToastProvider } from "@/components/ui/Toast";
import { SessionProvider } from "@/lib/auth/session";
import { QueryProvider } from "@/lib/query/provider";

/** Order matters: query cache -> toasts -> session -> auth sheet. */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <QueryProvider>
      <ToastProvider>
        <SessionProvider>
          <AuthSheetProvider>
            <RefCapture />
            <InputAids />
            <ShareHost />
            {children}
          </AuthSheetProvider>
        </SessionProvider>
      </ToastProvider>
    </QueryProvider>
  );
}
