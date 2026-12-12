import type { Metadata } from "next";
import { Suspense } from "react";
import { ClipRoute } from "@/clip/ClipRoute";
import { entryMetadata } from "@/components/social/meta";
import { ScreenSkeleton } from "@/components/ui/States";

/** A shared clip link previews as its entry: the line, its author and the Drop's card. */
export async function generateMetadata({ params }: PageProps<"/clip/[id]">): Promise<Metadata> {
  const { id } = await params;
  return entryMetadata(decodeURIComponent(id));
}

/** The clip of one entry, full page: play it, make the MP4, share it. */
export default function ClipPage({ params }: PageProps<"/clip/[id]">) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <ClipRoute params={params} />
    </Suspense>
  );
}
