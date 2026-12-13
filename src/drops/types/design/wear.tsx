"use client";

/**
 * "Wear it": a design entry links to the merch Drop that prints this design Drop's entries (its
 * config.design_entry_sources lists the Drop), opening the merch studio with this design on the
 * garment (?enter=1&design=<entry id>, read by merch's Create).
 */
import { useQuery } from "@tanstack/react-query";
import { Shirt } from "lucide-react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase/browser";

function useMerchFor(dropId: string) {
  return useQuery({
    queryKey: ["design-wear-it", dropId],
    enabled: dropId !== "",
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<{ id: string; title: string } | null> => {
      const { data, error } = await getSupabase().from("drops").select("id, title")
        .eq("type", "merch").eq("status", "live").contains("config", { design_entry_sources: [dropId] })
        .order("created_at", { ascending: false }).limit(1);
      if (error) throw error;
      return data?.[0] ?? null;
    },
  });
}

export function WearIt({ dropId, entryId }: { dropId: string; entryId: string }) {
  const merch = useMerchFor(dropId).data;
  if (!merch) return null;
  return (
    <Link href={`/d/${merch.id}?enter=1&design=${entryId}`} data-testid="design-wear-it"
      className="flex min-h-12 items-center gap-3 rounded-card bg-raised px-4 py-3 transition-colors duration-150 hover:bg-sunken">
      <Shirt size={20} strokeWidth={2} aria-hidden className="shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block text-label font-semibold text-ink">Wear it</span>
        <span className="block truncate text-caption text-ink-2">Put this design on {merch.title.replace(/^Design /, "")}</span>
      </span>
    </Link>
  );
}
