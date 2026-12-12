"use client";

import type { ReactNode } from "react";
import { AuthSheetProvider } from "@/components/shell/AuthSheet";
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
            {children}
          </AuthSheetProvider>
        </SessionProvider>
      </ToastProvider>
    </QueryProvider>
  );
}
