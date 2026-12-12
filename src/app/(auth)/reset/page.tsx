import type { Metadata } from "next";
import { Suspense } from "react";
import { ResetScreen } from "@/components/auth/AccountScreens";
import { ScreenSkeleton } from "@/components/ui/States";

export const metadata: Metadata = { title: "Choose a new password" };

export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <ResetScreen />
    </Suspense>
  );
}
