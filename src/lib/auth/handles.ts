/** Same rule as the server (src/lib/server/accounts.ts HANDLE_RE). */
export const HANDLE_RE = /^[a-z0-9][a-z0-9_-]{2,23}$/;

/** What a person types, reduced to the allowed characters. */
export function cleanHandle(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 24);
}

/** A first handle for a Google sign-up: the email's local part plus digits (changeable later). */
export function handleFromEmail(email: string | null | undefined, digits: number): string {
  const local = cleanHandle((email ?? "").split("@")[0]?.replace(/[.+]/g, "_") ?? "").replace(/^[-_]+/, "");
  const base = (local.length >= 2 ? local : `fan${local}`).slice(0, 18);
  return `${base}${digits}`.slice(0, 24);
}
