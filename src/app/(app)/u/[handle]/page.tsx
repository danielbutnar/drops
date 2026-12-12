import { Suspense } from "react";
import { ProfileRoute } from "@/components/routes/params";
import { ScreenSkeleton } from "@/components/ui/States";

export default function ProfilePage({ params }: PageProps<"/u/[handle]">) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <ProfileRoute params={params} />
    </Suspense>
  );
}
