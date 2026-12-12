import type { MetadataRoute } from "next";

/** Add to Home Screen (UX audit #23): standalone, Night colours, the Volt drop icon. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Drops",
    short_name: "Drops",
    description: "The artist asks, fans create and remix, everyone votes, and the winner becomes real.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    // Manifest colours must be literal: ink-0 (--paper), DESIGN §2.
    background_color: "#050507",
    theme_color: "#050507",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
