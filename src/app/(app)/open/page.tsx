import type { Metadata } from "next";
import { OpenDropScreen } from "@/drops/components/OpenDropScreen";

export const metadata: Metadata = { title: "Open a Drop" };

export default function OpenPage() {
  return <OpenDropScreen />;
}
