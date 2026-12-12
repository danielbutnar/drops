import type { Metadata } from "next";
import { Suspense } from "react";
import { SettingsScreen } from "@/components/auth/SettingsScreen";
import { ScreenSkeleton } from "@/components/ui/States";

export const metadata: Metadata = { title: "Settings" };

export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <SettingsScreen />
    </Suspense>
  );
}
