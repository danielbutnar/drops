"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import type { QuerySeed } from "@/insights/keys";

/**
 * Puts the server's first reads (insights/seed.ts) into the query cache before the first render, on
 * the server and in the browser alike, so the streamed HTML already holds the data and hydration
 * matches it. A key the cache already holds (a later visit in the same tab) is left alone.
 */
export function SeedQueries({ seeds, children }: { seeds: QuerySeed[]; children: ReactNode }) {
  const queryClient = useQueryClient();
  useState(() => {
    for (const s of seeds) {
      if (queryClient.getQueryData(s.key) === undefined) queryClient.setQueryData(s.key, s.data, { updatedAt: s.at });
    }
    return true;
  });
  return children;
}
