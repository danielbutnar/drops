import type { Metadata } from "next";
import { Suspense } from "react";
import { ClipRoute } from "@/clip/ClipRoute";
import { ScreenSkeleton } from "@/components/ui/States";

export const metadata: Metadata = { title: "Clip" };

/** The clip of one entry, full page: play it, make the MP4, share it. */
export default function ClipPage({ params }: PageProps<"/clip/[id]">) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <ClipRoute params={params} />
    </Suspense>
  );
}
