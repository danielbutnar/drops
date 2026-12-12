import { isSupabaseConfigured } from "@/lib/env";
import { NO_STORE, UUID_RE, insightsRpc } from "@/insights/server";

/**
 * GET /api/insights/credits?drop=<id>: the credit chain of a Drop's winning entry as CSV (N-40),
 * for labels' rights and royalty paperwork. Same access as every per-Drop insight
 * (insights_guard: the owner, or a demo Drop of a demo account).
 */

type Export = {
  title: string; status: string; owner_name: string; made_real_at: string | null; closed_at: string | null;
  winner_entry_id: string | null;
  rows: { handle: string; display_name: string; role: "author" | "remixer"; generation: number; entry_id: string; share_pct: number; winner: boolean }[];
};

/** RFC 4180 quoting, and no spreadsheet formulas from user-written names. */
function cell(value: string | number): string {
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const day = (iso: string | null) => (iso && !Number.isNaN(Date.parse(iso)) ? new Date(iso).toISOString().slice(0, 10) : null);

export async function GET(request: Request) {
  if (!isSupabaseConfigured) return Response.json({ error: "not_configured" }, { status: 503, headers: NO_STORE });
  const drop = new URL(request.url).searchParams.get("drop");
  if (!drop || !UUID_RE.test(drop)) return Response.json({ error: "invalid_input" }, { status: 400, headers: NO_STORE });

  const result = await insightsRpc("insights_credits_export", { p_drop: drop });
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status, headers: NO_STORE });
  const data = result.data as Export;
  if (!data.winner_entry_id || data.rows.length === 0) {
    return Response.json({ error: "no_credits" }, { status: 409, headers: NO_STORE });
  }

  const today = new Date().toISOString().slice(0, 10);
  const decided = day(data.made_real_at) ? `made real ${day(data.made_real_at)}` : day(data.closed_at) ? `closed ${day(data.closed_at)}` : "winner chosen";
  const comment = `# Drops credits: „${data.title}” by ${data.owner_name} · ${decided} · exported ${today} · shares follow the Drops remix split (credit and shared rewards; not a songwriting or publishing split)`;
  const lines = [
    /[",]/.test(comment) ? cell(comment) : comment,
    ["handle", "display_name", "role", "generation", "entry_id", "credit_share_pct", "winning_entry"].join(","),
    ...data.rows.map((r) =>
      [cell(r.handle), cell(r.display_name), r.role, r.generation, r.entry_id, String(Number(Number(r.share_pct).toFixed(4))), r.winner ? "yes" : "no"].join(",")),
  ];
  const slug = data.title.normalize("NFKD").replace(/[^\w\s-]/g, "").trim().toLowerCase().replace(/\s+/g, "-").slice(0, 40) || "drop";
  // BOM so spreadsheet apps read Romanian diacritics correctly.
  return new Response(`﻿${lines.join("\r\n")}\r\n`, {
    headers: {
      ...NO_STORE,
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="drops-credits-${slug}-${today}.csv"`,
    },
  });
}
