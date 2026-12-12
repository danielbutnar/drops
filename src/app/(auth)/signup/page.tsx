import type { Metadata } from "next";
import { Suspense } from "react";
import { SignupFlow } from "@/components/auth/SignupFlow";
import { ScreenSkeleton } from "@/components/ui/States";

export const metadata: Metadata = { title: "Sign up" };

export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <SignupFlow />
    </Suspense>
  );
}
