import { Suspense } from "react";
import { EntryRoute } from "@/components/routes/params";
import { ScreenSkeleton } from "@/components/ui/States";

export default function EntryPage({ params }: PageProps<"/e/[id]">) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <EntryRoute params={params} />
    </Suspense>
  );
}
