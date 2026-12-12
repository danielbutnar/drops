import type { Metadata } from "next";
import { Suspense } from "react";
import { OpenDropScreen } from "@/ai/open/OpenDropScreen";
import { ScreenSkeleton } from "@/components/ui/States";

export const metadata: Metadata = { title: "Open a Drop" };

export default function OpenPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <OpenDropScreen />
    </Suspense>
  );
}
