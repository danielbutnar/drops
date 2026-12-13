import type { SocialKey } from "@/share/socials";

type P = { size?: number; className?: string };
const base = (size: number, className?: string) => ({ width: size, height: size, viewBox: "0 0 24 24", fill: "none", "aria-hidden": true, className, focusable: false }) as const;

export function InstagramIcon({ size = 20, className }: P) {
  return (
    <svg {...base(size, className)} stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.2" cy="6.8" r="0.6" fill="currentColor" />
    </svg>
  );
}
export function TikTokIcon({ size = 20, className }: P) {
  return (
    <svg {...base(size, className)} fill="currentColor">
      <path d="M16.6 5.82A4.28 4.28 0 0 1 15.54 3h-3.09v12.4a2.59 2.59 0 0 1-2.59 2.5c-1.42 0-2.6-1.16-2.6-2.6 0-1.72 1.66-3.01 3.37-2.48V9.66c-3.45-.46-6.47 2.22-6.47 5.64 0 3.33 2.76 5.7 5.69 5.7 3.14 0 5.69-2.55 5.69-5.7V9.01a7.35 7.35 0 0 0 4.3 1.38V7.3s-1.88.09-3.24-1.48z" />
    </svg>
  );
}
export function YouTubeIcon({ size = 20, className }: P) {
  return (
    <svg {...base(size, className)} stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round">
      <rect x="2.5" y="5.5" width="19" height="13" rx="4" /><path d="M10 9.2v5.6l4.8-2.8z" fill="currentColor" />
    </svg>
  );
}
export function SpotifyIcon({ size = 20, className }: P) {
  return (
    <svg {...base(size, className)} stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
      <circle cx="12" cy="12" r="9.25" /><path d="M7 9.4c3.4-1 7.2-.7 10 1M7.6 12.6c2.8-.8 5.8-.5 8.2.9M8.2 15.6c2.2-.6 4.4-.4 6.3.7" />
    </svg>
  );
}
export function XIcon({ size = 20, className }: P) {
  return (
    <svg {...base(size, className)} fill="currentColor">
      <path d="M17.75 3h3.07l-6.7 7.66L22 21h-6.17l-4.83-6.32L5.47 21H2.4l7.17-8.2L2 3h6.33l4.37 5.78L17.75 3zm-1.08 16.17h1.7L7.4 4.74H5.58l11.09 14.43z" />
    </svg>
  );
}
export function FacebookIcon({ size = 20, className }: P) {
  return (
    <svg {...base(size, className)} fill="currentColor">
      <path d="M13.5 21v-7.6h2.55l.4-3h-2.95V8.5c0-.86.24-1.45 1.48-1.45h1.58V4.37A21 21 0 0 0 14.26 4.3c-2.28 0-3.84 1.39-3.84 3.95v2.15H7.85v3h2.57V21h3.08z" />
    </svg>
  );
}
export function WhatsAppIcon({ size = 20, className }: P) {
  return (
    <svg {...base(size, className)} stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3.5 20.5l1.3-4.4A8.5 8.5 0 1 1 8 19.3z" /><path d="M9 8.6c.3 2.7 2.7 5.4 5.9 6.3l1.2-1.3-2-1-.8.8c-.9-.4-1.9-1.3-2.3-2.2l.8-.8-.9-2z" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function SocialIcon({ name, size, className }: { name: SocialKey } & P) {
  switch (name) {
    case "instagram": return <InstagramIcon size={size} className={className} />;
    case "tiktok": return <TikTokIcon size={size} className={className} />;
    case "youtube": return <YouTubeIcon size={size} className={className} />;
    case "spotify": return <SpotifyIcon size={size} className={className} />;
    case "x": return <XIcon size={size} className={className} />;
  }
}
