import type { Metadata } from "next";
import { Suspense } from "react";
import { ScreenSkeleton } from "@/components/ui/States";
import { InsightsScreen } from "@/insights/InsightsScreen";

export const metadata: Metadata = { title: "Insights" };

export default function InsightsPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <InsightsScreen />
    </Suspense>
  );
}
