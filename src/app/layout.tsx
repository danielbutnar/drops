import type { Metadata, Viewport } from "next";
import { Big_Shoulders, Caveat, Instrument_Serif, Inter, JetBrains_Mono } from "next/font/google";
import { Providers } from "@/app/providers";
import { SUPABASE_URL } from "@/lib/env";
import "./globals.css";

// DESIGN §4 (Night). latin-ext carries ă â î ș ț. Big Shoulders loads its opsz axis so
// large sizes get the Display cut; the old variable names (--font-anton, --font-fraunces,
// --font-instrument) are aliased in globals.css so existing code keeps working.
const display = Big_Shoulders({ subsets: ["latin", "latin-ext"], axes: ["opsz"], variable: "--font-big-shoulders", display: "swap" });
const serif = Instrument_Serif({ weight: "400", style: ["normal", "italic"], subsets: ["latin", "latin-ext"], variable: "--font-instrument-serif", display: "swap" });
const inter = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-inter", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin", "latin-ext"], variable: "--font-jetbrains-mono", display: "swap", preload: false });
const caveat = Caveat({ weight: "700", subsets: ["latin"], variable: "--font-caveat", display: "swap", preload: false });

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;

export const metadata: Metadata = {
  metadataBase: siteUrl ? new URL(siteUrl) : undefined,
  title: { default: "Drops: fans co-create with the artists they love", template: "%s · Drops" },
  description:
    "The artist asks, fans create and remix, everyone votes, and the winner becomes real, with every author in the credits.",
  applicationName: "Drops",
  // Home-screen app on iOS (UX audit #23); the manifest covers Android and desktop.
  appleWebApp: { capable: true, title: "Drops", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#050507",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${serif.variable} ${inter.variable} ${mono.variable} ${caveat.variable}`}>
      <body className="min-h-dvh">
        {/* Every screen's first data read goes straight to Supabase: open that connection while the JS
            downloads (React hoists this into <head>). */}
        {SUPABASE_URL ? <link rel="preconnect" href={SUPABASE_URL} crossOrigin="anonymous" /> : null}
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
