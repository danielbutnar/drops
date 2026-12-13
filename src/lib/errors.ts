import { NotConfiguredError } from "@/lib/env";

/** Codes raised by the RPCs (supabase/migrations/*_rpc_v1.sql) and the auth routes. */
const MESSAGES: Record<string, string> = {
  not_authenticated: "Join Drops to do that.",
  profile_missing: "Your profile is still being set up. Try again in a moment.",
  not_found: "That's no longer available.",
  invalid_input: "Something in there isn't valid. Check it and try again.",
  drop_not_live: "This Drop isn't open for that right now.",
  no_votes_left: "You've used all your votes in this Drop.",
  own_entry: "You can't vote for your own entry.",
  entry_limit_reached: "You've reached the entry limit for this Drop.",
  entries_locked: "Entries are locked. You can still vote.",
  remix_not_allowed: "Remixes are off for this Drop.",
  remix_identical: "Change something first: a remix has to differ from the original.",
  terms_required: "Tick the terms to enter.",
  not_owner: "Only the Drop's owner can do that.",
  demo_concept: "This is a fan concept: it's never decided or made real in the artist's name.",
  invalid_cover: "That video can't be used as this Drop's cover. Record or upload it again.",
  invalid_state: "The Drop isn't in the right state for that.",
  not_finalist: "Pick one of the finalists.",
  not_enough_entries: "A final needs at least two entries.",
  content_blocked: "That text can't be published. Try different wording.",
  // Social fixes (slice 8).
  owner_terms_required: "Accept the owner terms to publish.",
  full_account_required: "Prizes need a full account. Secure your account with an email and password first.",
  not_author: "Only the author can do that.",
  entry_in_result: "This entry is part of the result, so it stays.",
  entry_has_votes: "People have voted for it, so it can't be edited now.",
  handle_taken: "That handle is taken. Try another.",
  handle_blocked: "That username can't be used on Drops. Try another.",
  email_taken: "There's already an account with that email. Log in instead.",
  weak_password: "Use at least 8 characters for the password.",
  invalid_credentials: "Wrong email or password.",
  // Auth (slice 7). join_cancelled is empty on purpose: closing the join sheet is not an error.
  join_cancelled: "",
  invalid_email: "That doesn't look like an email address.",
  same_password: "Pick a password you haven't used here before.",
  reset_expired: "This reset link has expired. Ask for a new one.",
  email_not_confirmed: "This email isn't confirmed yet.",
  signup_failed: "We couldn't create the account. Try again.",
  delete_failed: "We couldn't delete the account. Try again.",
  confirm_mismatch: "Type your username exactly to confirm.",
  wrong_current_password: "That's not your current password.",
  photo_too_big: "That photo is too big. Pick a smaller one.",
  photo_type: "Use a JPG, PNG or WebP photo.",
  photo_held: "That photo can't be used on Drops. Pick another one.",
  photo_check_unavailable: "We can't check photos right now. Your picture stays as it is; try again later.",
  update_failed: "We couldn't save that. Try again.",
  rate_limited: "Too many tries. Wait a few seconds and try again.",
  posting_fast: "You're posting fast. Try again in a minute.",
  // Quality bar "checked" (slice 12): the database's copy of the Drop's rules said no.
  quality_rules: "That doesn't meet this Drop's rules yet. Check the hints while you write and try again.",
  check_unavailable: "We couldn't check that just now. Try again.",
  not_configured: "Drops can't reach its backend right now.",
  network: "You're offline or the connection dropped. Try again.",
};

const FALLBACK = "Something went wrong. Try again.";

/** The stable code behind any thrown value (RPC exception, route error, network failure). */
export function errorCode(error: unknown): string {
  if (error instanceof NotConfiguredError) return "not_configured";
  if (error !== null && typeof error === "object") {
    const e = error as { message?: unknown; code?: unknown; name?: unknown };
    const message = typeof e.message === "string" ? e.message : "";
    if (message in MESSAGES) return message;
    if (e.name === "TypeError" && /fetch|network/i.test(message)) return "network";
    if (/invalid login credentials/i.test(message)) return "invalid_credentials";
    if (/rate limit|too many/i.test(message)) return "rate_limited";
    if (/email not confirmed/i.test(message)) return "email_not_confirmed";
    if (typeof e.code === "string" && e.code in MESSAGES) return e.code;
  }
  return "unknown";
}

/** A sentence a person can read. Never a stack, never a raw database message. */
export function friendlyError(error: unknown): string {
  // An error that carries its own sentence (e.g. the quality bar's failing rule).
  const own = error instanceof Error ? (error as unknown as { friendly?: unknown }).friendly : undefined;
  if (typeof own === "string") return own;
  return MESSAGES[errorCode(error)] ?? FALLBACK;
}

/** An Error whose message is one of the codes above. */
export class AppError extends Error {
  constructor(public readonly code: string) {
    super(code);
    this.name = "AppError";
  }
}
