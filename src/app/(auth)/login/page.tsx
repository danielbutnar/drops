import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginScreen } from "@/components/auth/LoginScreen";
import { ScreenSkeleton } from "@/components/ui/States";

export const metadata: Metadata = { title: "Log in" };

export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <LoginScreen />
    </Suspense>
  );
}
