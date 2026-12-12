import type { Metadata } from "next";
import { Suspense } from "react";
import { Onboarding } from "@/components/auth/Onboarding";
import { ScreenSkeleton } from "@/components/ui/States";

export const metadata: Metadata = { title: "Welcome" };

/** Signed in: onboarding (look, interests, follows, city + consent). Signed out: the value screen. */
export default function WelcomePage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Onboarding />
    </Suspense>
  );
}
