import type { Metadata } from "next";
import { Suspense } from "react";
import { DropRoute } from "@/components/routes/params";
import { dropMetadata } from "@/components/social/meta";
import { ScreenSkeleton } from "@/components/ui/States";

export async function generateMetadata({ params }: PageProps<"/d/[id]">): Promise<Metadata> {
  const { id } = await params;
  return dropMetadata(decodeURIComponent(id), true);
}

export default function DropPage({ params }: PageProps<"/d/[id]">) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <DropRoute params={params} />
    </Suspense>
  );
}
