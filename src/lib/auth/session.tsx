"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { isSupabaseConfigured } from "@/lib/env";
import { qk } from "@/lib/query/keys";
import { getSupabase } from "@/lib/supabase/browser";
import { toProfile, type Profile } from "@/lib/types";

export type SessionState = {
  /** `loading` only until the first cookie read; pages render signed out meanwhile. */
  status: "loading" | "signed_out" | "signed_in";
  userId: string | null;
  /** The signed-in user's profile row; null while it loads or when signed out. */
  profile: Profile | null;
  isGuest: boolean;
};

const SessionContext = createContext<SessionState | null>(null);

/**
 * Who is using the app. The session lives in cookies (shared with proxy.ts); this provider
 * mirrors it into React and loads the profile through TanStack Query (key qk.me).
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [auth, setAuth] = useState<{ ready: boolean; userId: string | null }>({
    ready: !isSupabaseConfigured,
    userId: null,
  });

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const supabase = getSupabase();
    // onAuthStateChange fires INITIAL_SESSION first. Keep the callback synchronous: awaiting a
    // Supabase call inside it deadlocks the client.
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      const userId = session?.user.id ?? null;
      setAuth((prev) => (prev.ready && prev.userId === userId ? prev : { ready: true, userId }));
      if (event === "SIGNED_OUT") {
        queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== "drops" && q.queryKey[0] !== "feed" });
      }
    });
    return () => data.subscription.unsubscribe();
  }, [queryClient]);

  const profileQuery = useQuery({
    queryKey: qk.me(auth.userId),
    enabled: auth.userId !== null,
    staleTime: 60_000,
    queryFn: async (): Promise<Profile | null> => {
      const { data, error } = await getSupabase()
        .from("profiles").select("*").eq("id", auth.userId as string).maybeSingle();
      if (error) throw error;
      return data ? toProfile(data) : null;
    },
  });

  const value = useMemo<SessionState>(() => {
    const profile = auth.userId ? (profileQuery.data ?? null) : null;
    return {
      status: !auth.ready ? "loading" : auth.userId ? "signed_in" : "signed_out",
      userId: auth.userId,
      profile,
      isGuest: profile?.is_guest ?? false,
    };
  }, [auth, profileQuery.data]);

  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession(): SessionState {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession must be used inside <SessionProvider>");
  return value;
}
