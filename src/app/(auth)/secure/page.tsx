import type { Metadata } from "next";
import { Suspense } from "react";
import { SecureScreen } from "@/components/auth/AccountScreens";
import { ScreenSkeleton } from "@/components/ui/States";

export const metadata: Metadata = { title: "Secure your account" };

export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <SecureScreen />
    </Suspense>
  );
}
