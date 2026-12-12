import type { Metadata } from "next";
import { Suspense } from "react";
import { StageRoute } from "@/components/routes/params";
import { ScreenSkeleton } from "@/components/ui/States";

export const metadata: Metadata = { title: "Stage" };

/** The projector view: QR, joined wall, vote total, reveal. */
export default function StagePage({ params }: PageProps<"/stage/[id]">) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <StageRoute params={params} />
    </Suspense>
  );
}
