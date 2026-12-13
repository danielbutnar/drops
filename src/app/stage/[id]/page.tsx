import type { Metadata } from "next";
import { Suspense } from "react";
import { DropMissing } from "@/components/routes/DropMissing";
import { StageRoute } from "@/components/routes/params";
import { ScreenSkeleton } from "@/components/ui/States";
import { readDropState } from "@/lib/server/dropState";

export const metadata: Metadata = { title: "Stage" };

/** The projector view: QR, joined wall, vote total, reveal. */
export default function StagePage({ params }: PageProps<"/stage/[id]">) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <StageWithCheck params={params} />
    </Suspense>
  );
}

/** A malformed id or a Drop that doesn't exist shows the not-found state at once, no poll. */
async function StageWithCheck({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if ((await readDropState(id)) === "missing") return <DropMissing />;
  return <StageRoute params={params} />;
}
