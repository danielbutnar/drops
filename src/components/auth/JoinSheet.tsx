"use client";

import { usePathname, useRouter } from "next/navigation";
import { Suspense, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { trackPath } from "@/components/auth/back";
import { FirstRun } from "@/components/auth/FirstRun";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { joinAsGuest, noteIntent, registerJoinGate, type AccountResult, type JoinIntent } from "@/lib/auth/actions";
import { isAuthPath, nextFrom } from "@/lib/auth/next";
import { AppError } from "@/lib/errors";
import { getSupabase } from "@/lib/supabase/browser";
import { isSupabaseConfigured } from "@/lib/env";

/** Copy per action: the sheet always says what joining unlocks right now. */
const COPY: Record<JoinIntent, { title: string; caption: string }> = {
  vote: { title: "Join Drops to vote", caption: "Your vote helps decide what becomes real." },
  like: { title: "Join Drops to like this", caption: "Likes tell the fans and the artist what's working." },
  enter: { title: "Join Drops to enter", caption: "Post your entry. If it wins, you're in the credits." },
  remix: { title: "Join Drops to remix", caption: "Remix it, and everyone in the chain stays credited." },
  follow: { title: "Join Drops to follow", caption: "Their new Drops land in your feed first." },
  comment: { title: "Join Drops to comment", caption: "Say it where the fans are." },
  spark: { title: "Join Drops to use Spark", caption: "Spark suggests ideas while you write. You choose what to keep." },
  ideas: { title: "Join Drops for AI ideas", caption: "AI suggests, you choose: nothing goes in your entry unless you tap Try." },
  open: { title: "Join Drops to open a Drop", caption: "Ask your fans to create with you." },
  keep: { title: "Keep it on your profile", caption: "Your room vote and the result stay on your Drops profile." },
  default: { title: "Join Drops", caption: "Create, remix and vote with the artists you love." },
};

/** The tap that led to ensureAccount(), read from the SPEC §11 test ids already on the buttons. */
const INTENT_BY_TESTID: Record<string, JoinIntent> = {
  "vote-button": "vote", "final-vote": "vote",
  "like-button": "like",
  "drop-enter": "enter", "create-submit": "enter",
  "remix-button": "remix",
  "follow-button": "follow",
  "comment-submit": "comment", "comment-input": "comment",
  "spark-button": "spark",
  "title-ideas-ask": "ideas", "title-ideas-again": "ideas", "title-ideas-mode": "ideas",
};

type View = "choose" | "signup" | "login" | "secure";
type JoinSheetApi = {
  /** Kept from the old auth sheet: "choose" opens the join sheet; the others go to their page. */
  open: (view?: View) => void;
  close: () => void;
  isOpen: boolean;
};

type Pending = {
  promise: Promise<AccountResult>;
  resolve: (value: AccountResult) => void;
  reject: (error: unknown) => void;
  /** The person went to /signup or /login from the sheet: wait for the sign-in there. */
  away: boolean;
  /** "Continue as guest" is running: it resolves with the handle itself. */
  guest: boolean;
};

const JoinSheetContext = createContext<JoinSheetApi | null>(null);

export function useJoinSheet(): JoinSheetApi {
  const api = useContext(JoinSheetContext);
  if (!api) throw new Error("useJoinSheet must be used inside <JoinSheetProvider>");
  return api;
}

/** `?next=` for "come back here", read at tap time (no usePathname outside <Suspense>). */
function here(): string {
  return encodeURIComponent(nextFrom(window.location.pathname, window.location.search));
}

/** usePathname is runtime data under Cache Components: keep it inside its own <Suspense>. */
function PathWatcher({ onPath }: { onPath: (pathname: string) => void }) {
  const pathname = usePathname();
  useEffect(() => onPath(pathname), [pathname, onPath]);
  return null;
}

/**
 * The standard signed-out moment (Instagram / TikTok): a signed-out Like, Vote, Enter, Remix,
 * Follow or Comment opens "Join Drops to …" with Sign up, Log in and Continue as guest. The
 * action waits (ensureAccount) and runs once the person is signed in; closing the sheet cancels it.
 */
export function JoinSheetProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { toast, toastError } = useToast();
  const [sheet, setSheet] = useState<JoinIntent | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef<Pending | null>(null);

  const settle = useCallback((outcome: { ok: AccountResult } | { error: unknown }) => {
    const current = pending.current;
    pending.current = null;
    if (!current) return;
    if ("ok" in outcome) current.resolve(outcome.ok);
    else current.reject(outcome.error);
  }, []);

  // Remember which button a tap landed on, so the sheet's copy matches the action.
  useEffect(() => {
    const record = (target: EventTarget | null) => {
      const el = target instanceof Element ? target.closest("[data-testid]") : null;
      const intent = el ? INTENT_BY_TESTID[el.getAttribute("data-testid") ?? ""] : undefined;
      if (intent) noteIntent(intent);
    };
    const onPointer = (e: PointerEvent) => record(e.target);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") record(e.target);
    };
    document.addEventListener("pointerdown", onPointer, true);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onPointer, true);
      document.removeEventListener("keydown", onKey, true);
    };
  }, []);

  // ensureAccount() lands here when nobody is signed in.
  useEffect(() => registerJoinGate((intent) => {
    if (!pending.current) {
      let resolve!: (value: AccountResult) => void;
      let reject!: (error: unknown) => void;
      const promise = new Promise<AccountResult>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      pending.current = { promise, resolve, reject, away: false, guest: false };
    }
    pending.current.away = false;
    setSheet(intent);
    return pending.current.promise;
  }), []);

  // Signed in anywhere (sign-up page, log-in page, another tab): the waiting action runs.
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const { data } = getSupabase().auth.onAuthStateChange((_event, session) => {
      // Synchronous on purpose (awaiting Supabase inside this callback deadlocks the client).
      if (!session || !pending.current || pending.current.guest) return;
      const userId = session.user.id;
      window.setTimeout(() => {
        setSheet(null);
        settle({ ok: { userId, created: true } });
      }, 0);
    });
    return () => data.subscription.unsubscribe();
  }, [settle]);

  // Went to sign up / log in from the sheet, then came back without an account: cancel.
  const onPath = useCallback((pathname: string) => {
    trackPath();
    if (!pending.current?.away || isAuthPath(pathname)) return;
    void getSupabase().auth.getSession().then(({ data }) => {
      if (!pending.current?.away) return;
      settle(data.session ? { ok: { userId: data.session.user.id, created: false } } : { error: new AppError("join_cancelled") });
    });
  }, [settle]);

  const dismiss = useCallback(() => {
    if (busy) return;
    setSheet(null);
    if (pending.current && !pending.current.away) settle({ error: new AppError("join_cancelled") });
  }, [busy, settle]);

  const goTo = useCallback((path: "/signup" | "/login") => {
    if (pending.current) pending.current.away = true;
    setSheet(null);
    router.push(`${path}?next=${here()}`);
  }, [router]);

  const onGuest = async () => {
    setBusy(true);
    if (pending.current) pending.current.guest = true;
    try {
      const guest = await joinAsGuest();
      setSheet(null);
      if (pending.current) settle({ ok: { userId: guest.userId, created: true, handle: guest.handle } });
      else toast(`Joined as @${guest.handle}. You can vote, like and enter.`);
    } catch (e) {
      if (pending.current) pending.current.guest = false;
      toastError(e);
    } finally {
      setBusy(false);
    }
  };

  const open = useCallback((view: View = "choose") => {
    if (view === "signup" || view === "login" || view === "secure") router.push(`/${view}?next=${here()}`);
    else setSheet("default");
  }, [router]);

  const api = useMemo<JoinSheetApi>(() => ({ open, close: dismiss, isOpen: sheet !== null }), [open, dismiss, sheet]);
  const copy = sheet ? COPY[sheet] : null;

  return (
    <JoinSheetContext value={api}>
      {children}
      <Suspense fallback={null}><PathWatcher onPath={onPath} /></Suspense>
      <Suspense fallback={null}><FirstRun /></Suspense>
      {copy ? (
        <Sheet title={copy.title} caption={copy.caption} onClose={dismiss} testId="join-sheet">
          <div className="flex flex-col gap-3 pt-2" data-intent={sheet}>
            <Button block disabled={busy} onClick={() => goTo("/signup")} data-testid="join-sheet-signup">Sign up</Button>
            <Button block variant="secondary" disabled={busy} onClick={() => goTo("/login")} data-testid="join-sheet-login">Log in</Button>
            <button type="button" onClick={() => void onGuest()} disabled={busy} aria-busy={busy || undefined} data-testid="join-sheet-guest"
              className="flex h-12 items-center justify-center gap-2 rounded-pill text-label text-ink underline decoration-line-2 underline-offset-4 disabled:text-ink-2">
              {busy ? "Joining…" : "Continue as guest"}
            </button>
            <p className="text-center text-caption text-ink-2">A guest gets a generated name. Add an email later to keep everything.</p>
          </div>
        </Sheet>
      ) : null}
    </JoinSheetContext>
  );
}
