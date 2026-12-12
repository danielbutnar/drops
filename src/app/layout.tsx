import type { Metadata, Viewport } from "next";
import { Anton, Caveat, Fraunces, Instrument_Sans } from "next/font/google";
import { Providers } from "@/app/providers";
import "./globals.css";

// DESIGN §4. No `axes`, no font-variation-settings. latin-ext carries ă â î ș ț.
const fraunces = Fraunces({ subsets: ["latin", "latin-ext"], style: ["normal", "italic"], variable: "--font-fraunces", display: "swap" });
const instrument = Instrument_Sans({ subsets: ["latin", "latin-ext"], variable: "--font-instrument", display: "swap" });
const anton = Anton({ weight: "400", subsets: ["latin", "latin-ext"], variable: "--font-anton", display: "swap", preload: false });
const caveat = Caveat({ weight: "700", subsets: ["latin"], variable: "--font-caveat", display: "swap", preload: false });

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;

export const metadata: Metadata = {
  metadataBase: siteUrl ? new URL(siteUrl) : undefined,
  title: { default: "Drops: fans co-create with the artists they love", template: "%s · Drops" },
  description:
    "The artist asks, fans create and remix, everyone votes, and the winner becomes real, with every author in the credits.",
  applicationName: "Drops",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#F6F1E9",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${fraunces.variable} ${instrument.variable} ${anton.variable} ${caveat.variable}`}>
      <body className="min-h-dvh">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
