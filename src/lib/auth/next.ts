const SAME_ORIGIN = "https://drops.invalid";

/**
 * A relative, same-origin path to return to after auth (`?next=`); anything else becomes the
 * fallback. URL parsers drop tabs and newlines and read "\\" as "/", so "/\t/host" or "/\\host"
 * would leave the site: control characters and backslashes are refused, and the path must
 * resolve to this origin.
 */
export function safeNext(next: string | null | undefined, fallback = "/"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return fallback;
  for (let i = 0; i < next.length; i += 1) {
    const code = next.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return fallback;
  }
  try {
    if (new URL(next, SAME_ORIGIN).origin !== SAME_ORIGIN) return fallback;
  } catch {
    return fallback;
  }
  return next;
}

/** Routes of the auth flow itself: never a `next` target, and the join gate keeps waiting on them. */
export const AUTH_PATHS = ["/signup", "/login", "/forgot", "/reset", "/secure", "/welcome", "/terms", "/privacy", "/auth/"];

export function isAuthPath(pathname: string): boolean {
  return AUTH_PATHS.some((p) => (p.endsWith("/") ? pathname.startsWith(p) : pathname === p || pathname.startsWith(`${p}/`)));
}

/** `?next=` value for a link that should bring the person back here (auth pages never loop). */
export function nextFrom(pathname: string, search = ""): string {
  if (isAuthPath(pathname)) return "/";
  return `${pathname}${search}`;
}
