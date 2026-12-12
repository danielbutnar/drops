import type { Metadata } from "next";
import { Suspense } from "react";
import { ScreenSkeleton } from "@/components/ui/States";
import { LiveScreen } from "@/drops/components/LiveScreen";
import { readDropState } from "@/lib/server/dropState";

export const metadata: Metadata = { title: "Vote live" };

/**
 * The light vote page a room opens from the QR code: no feed, no nav, one job. The Drop's
 * state is read on the server, so the first HTML already shows the title, the total and the
 * result; the client then polls as before.
 */
export default function LivePage({ params }: PageProps<"/live/[id]">) {
  return (
    <div className="mx-auto min-h-dvh w-full max-w-app bg-paper">
      <Suspense fallback={<ScreenSkeleton />}>
        <LiveWithState params={params} />
      </Suspense>
    </div>
  );
}

async function LiveWithState({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const initialState = await readDropState(id);
  return <LiveScreen dropId={id} initialState={initialState} />;
}
