import { Suspense } from "react";
import { DropRoute } from "@/components/routes/params";
import { ScreenSkeleton } from "@/components/ui/States";

export default function DropPage({ params }: PageProps<"/d/[id]">) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <DropRoute params={params} />
    </Suspense>
  );
}
