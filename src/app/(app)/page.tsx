import { Suspense } from "react";
import { FeedScreen } from "@/components/social/FeedScreen";
import { ScreenSkeleton } from "@/components/ui/States";

export default function HomePage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <FeedScreen />
    </Suspense>
  );
}
