import type { Metadata } from "next";
import { CreateHub } from "@/components/social/CreateHub";

export const metadata: Metadata = { title: "Create" };

export default function CreatePage() {
  return <CreateHub />;
}
