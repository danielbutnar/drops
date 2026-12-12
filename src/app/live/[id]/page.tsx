import type { Metadata } from "next";
import { Suspense } from "react";
import { LiveRoute } from "@/components/routes/params";
import { ScreenSkeleton } from "@/components/ui/States";

export const metadata: Metadata = { title: "Vote live" };

/** The light vote page a room opens from the QR code: no feed, no nav, one job. */
export default function LivePage({ params }: PageProps<"/live/[id]">) {
  return (
    <div className="mx-auto min-h-dvh w-full max-w-app bg-paper">
      <Suspense fallback={<ScreenSkeleton />}>
        <LiveRoute params={params} />
      </Suspense>
    </div>
  );
}
