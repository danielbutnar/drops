"use client";

import { use } from "react";
import { EntryScreen } from "@/components/social/EntryScreen";
import { ProfileScreen } from "@/components/social/ProfileScreen";
import { DropScreen } from "@/drops/components/DropScreen";
import { LiveScreen } from "@/drops/components/LiveScreen";
import { StageScreen } from "@/drops/components/StageScreen";

/**
 * Client entry points of the dynamic routes. With Cache Components `params` is a promise that
 * must be read under <Suspense>; the page files pass it through and these unwrap it.
 */
type IdParams = { params: Promise<{ id: string }> };

export function DropRoute({ params }: IdParams) {
  return <DropScreen dropId={use(params).id} />;
}
export function EntryRoute({ params }: IdParams) {
  return <EntryScreen entryId={use(params).id} />;
}
export function LiveRoute({ params }: IdParams) {
  return <LiveScreen dropId={use(params).id} />;
}
export function StageRoute({ params }: IdParams) {
  return <StageScreen dropId={use(params).id} />;
}
export function ProfileRoute({ params }: { params: Promise<{ handle: string }> }) {
  return <ProfileScreen handle={decodeURIComponent(use(params).handle)} />;
}
