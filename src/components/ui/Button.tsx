import clsx from "clsx";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from "react";

type Variant = "primary" | "secondary" | "tertiary";
type Size = "lg" | "sm";

const base =
  "inline-flex select-none items-center justify-center gap-2 rounded-pill font-display leading-none tracking-[0.04em] transition-transform duration-[120ms] ease-drop active:scale-[0.97] disabled:pointer-events-none";
const sizes: Record<Size, string> = { lg: "h-14 px-6 text-[1.375rem]", sm: "h-11 px-4 text-[1.0625rem]" };

function variantClass(variant: Variant, onArt: boolean): string {
  if (variant === "primary") {
    return onArt
      ? "bg-volt text-volt-ink shadow-volt hover:brightness-110 disabled:opacity-70"
      : "bg-volt text-volt-ink shadow-volt hover:brightness-110 disabled:bg-sunken disabled:text-ink-2 disabled:shadow-none";
  }
  if (variant === "secondary") {
    return onArt
      ? "text-cream shadow-[inset_0_0_0_1.5px_var(--cream)] hover:bg-art-chip"
      : "bg-surface text-ink shadow-[inset_0_0_0_1.5px_var(--line)] hover:bg-sunken disabled:text-ink-2";
  }
  return "bg-sunken text-ink hover:bg-raised disabled:text-ink-2";
}

export function buttonClass(opts: { variant?: Variant; size?: Size; onArt?: boolean; block?: boolean; className?: string } = {}): string {
  const { variant = "primary", size = "lg", onArt = false, block = false, className } = opts;
  return clsx(base, sizes[size], variantClass(variant, onArt), block && "w-full", className);
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  /** Inverted form for use over art (DESIGN §8). */
  onArt?: boolean;
  block?: boolean;
  /** Keeps the label and swaps the icon for a spinner. */
  loading?: boolean;
  icon?: ReactNode;
};

/** One primary per screen, the only Volt button (DESIGN rule 1). */
export function Button({ variant, size, onArt, block, loading = false, icon, className, children, disabled, type = "button", ...rest }: ButtonProps) {
  return (
    <button type={type} disabled={disabled || loading} aria-busy={loading || undefined}
      className={buttonClass({ variant, size, onArt, block, className })} {...rest}>
      {loading ? <Loader2 size={16} className="animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
}

type LinkButtonProps = ComponentProps<typeof Link> & { variant?: Variant; size?: Size; onArt?: boolean; block?: boolean; icon?: ReactNode };

export function LinkButton({ variant, size, onArt, block, icon, className, children, ...rest }: LinkButtonProps) {
  return (
    <Link className={buttonClass({ variant, size, onArt, block, className })} {...rest}>
      {icon}
      {children}
    </Link>
  );
}
