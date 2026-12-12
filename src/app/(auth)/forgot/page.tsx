import type { Metadata } from "next";
import { Suspense } from "react";
import { ForgotScreen } from "@/components/auth/AccountScreens";
import { ScreenSkeleton } from "@/components/ui/States";

export const metadata: Metadata = { title: "Reset your password" };

export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <ForgotScreen />
    </Suspense>
  );
}
