import clsx from "clsx";
import { SocialIcon } from "@/share/brand-icons";
import { SOCIAL_KEYS, SOCIAL_META, displayHandle, socialUrl, type Socials } from "@/share/socials";

/** Icon links to the person's other platforms. Plain links: nothing is connected or verified. */
export function SocialLinks({ socials, name, className }: { socials: Socials; name: string; className?: string }) {
  const items = SOCIAL_KEYS.filter((k) => socials[k]);
  if (items.length === 0) return null;
  return (
    <nav aria-label={`${name} on other platforms`} data-testid="profile-socials" className={clsx("flex flex-wrap items-center gap-2", className)}>
      {items.map((key) => (
        <a key={key} href={socialUrl(key, socials[key] as string)} target="_blank" rel="noopener noreferrer me" data-testid={`social-${key}`} data-social={key}
          aria-label={`${SOCIAL_META[key].label}: ${displayHandle(key, socials[key] as string)}`} title={`${SOCIAL_META[key].label} ${displayHandle(key, socials[key] as string)}`}
          className="flex h-11 w-11 items-center justify-center rounded-pill bg-surface text-ink shadow-1 active:bg-sunken lg:hover:bg-sunken">
          <SocialIcon name={key} size={20} />
        </a>
      ))}
    </nav>
  );
}
