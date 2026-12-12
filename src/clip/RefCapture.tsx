"use client";

import { useEffect } from "react";
import { getSupabase } from "@/lib/supabase/browser";

const CODE_RE = /^[a-z0-9]{6,32}$/;

/**
 * Attribution for shared clips and cards. A visit with ?ref=<code> looks up the share once and
 * records, for this tab: the shared entry (votes.ref_entry_id via drops.ref_entry) and the
 * share as where the visitor arrived from (profiles.joined_via = share:<id> if they join).
 * A share is a stronger signal than the page it lands on, so it overrides those keys.
 */
export function RefCapture() {
  useEffect(() => {
    let code: string | null = null;
    try {
      code = new URLSearchParams(window.location.search).get("ref");
    } catch {
      return;
    }
    if (!code || !CODE_RE.test(code)) return;
    try {
      if (window.sessionStorage.getItem("drops.ref_code") === code) return;
    } catch {
      return;
    }
    void (async () => {
      const { data } = await getSupabase().from("shares").select("id, entry_id, drop_id").eq("ref_code", code).maybeSingle();
      if (!data) return;
      try {
        window.sessionStorage.setItem("drops.ref_code", code);
        window.sessionStorage.setItem("drops.via", `share:${data.id}`);
        if (data.entry_id) window.sessionStorage.setItem("drops.ref_entry", data.entry_id);
      } catch {
        // Storage blocked: attribution is best effort.
      }
    })();
  }, []);
  return null;
}
