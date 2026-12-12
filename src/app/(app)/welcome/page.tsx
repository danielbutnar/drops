import type { Metadata } from "next";
import { WelcomeScreen } from "@/components/social/WelcomeScreen";

export const metadata: Metadata = { title: "Welcome" };

export default function WelcomePage() {
  return <WelcomeScreen />;
}
