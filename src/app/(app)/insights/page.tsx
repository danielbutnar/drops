import type { Metadata } from "next";
import { Suspense } from "react";
import { ScreenSkeleton } from "@/components/ui/States";
import { InsightsScreen } from "@/insights/InsightsScreen";
import { SUPABASE_URL } from "@/lib/env";

export const metadata: Metadata = { title: "Insights" };

export default function InsightsPage() {
  // The insights RPCs go straight to Supabase: open that connection while the JS downloads.
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      {SUPABASE_URL ? <link rel="preconnect" href={SUPABASE_URL} crossOrigin="anonymous" /> : null}
      <InsightsScreen />
    </Suspense>
  );
}
