import type { Metadata } from "next";
import { Suspense } from "react";
import { ProfileRoute } from "@/components/routes/params";
import { profileMetadata } from "@/components/social/meta";
import { ScreenSkeleton } from "@/components/ui/States";

export async function generateMetadata({ params }: PageProps<"/u/[handle]">): Promise<Metadata> {
  const { handle } = await params;
  return profileMetadata(decodeURIComponent(handle), true);
}

export default function ProfilePage({ params }: PageProps<"/u/[handle]">) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <ProfileRoute params={params} />
    </Suspense>
  );
}
