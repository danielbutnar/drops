import type { Metadata } from "next";
import { Suspense } from "react";
import { dropMetadata } from "@/components/social/meta";
import { DropMissing } from "@/components/routes/DropMissing";
import { ScreenSkeleton } from "@/components/ui/States";
import { LiveScreen } from "@/drops/components/LiveScreen";
import { readDropState } from "@/lib/server/dropState";

/** The link the room shares (WhatsApp, iMessage): the Drop's ask and its card, like /d/<id>. */
export async function generateMetadata({ params }: PageProps<"/live/[id]">): Promise<Metadata> {
  const { id } = await params;
  return dropMetadata(decodeURIComponent(id));
}

/**
 * The light vote page a room opens from the QR code: no feed, no nav, one job. The Drop's
 * state is read on the server, so the first HTML already shows the title, the total and the
 * result; the client then polls as before.
 */
export default function LivePage({ params }: PageProps<"/live/[id]">) {
  return (
    <div className="mx-auto min-h-dvh w-full max-w-app bg-paper lg:max-w-[1080px] lg:px-8 lg:py-8">
      <Suspense fallback={<ScreenSkeleton />}>
        <LiveWithState params={params} />
      </Suspense>
    </div>
  );
}

async function LiveWithState({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const initialState = await readDropState(id);
  // A stale QR or a malformed id: say so at once (no client poll, no spinner).
  if (initialState === "missing") return <DropMissing />;
  return <LiveScreen dropId={id} initialState={initialState} />;
}
