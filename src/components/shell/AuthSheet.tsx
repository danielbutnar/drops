"use client";

/**
 * Kept so existing imports work: the old all-in-one auth sheet became full pages (/signup,
 * /login, /secure) plus the join sheet in src/components/auth/JoinSheet.tsx.
 * `useAuthSheet().open("choose")` opens the join sheet; "signup" / "login" / "secure" navigate.
 */
export { JoinSheetProvider as AuthSheetProvider, useJoinSheet as useAuthSheet } from "@/components/auth/JoinSheet";
