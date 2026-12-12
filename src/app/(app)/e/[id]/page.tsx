import type { Metadata } from "next";
import { Suspense } from "react";
import { EntryRoute } from "@/components/routes/params";
import { entryMetadata } from "@/components/social/meta";
import { ScreenSkeleton } from "@/components/ui/States";

export async function generateMetadata({ params }: PageProps<"/e/[id]">): Promise<Metadata> {
  const { id } = await params;
  return entryMetadata(decodeURIComponent(id));
}

export default function EntryPage({ params }: PageProps<"/e/[id]">) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <EntryRoute params={params} />
    </Suspense>
  );
}
