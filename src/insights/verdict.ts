import "server-only";

import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { callClaude } from "@/ai/client";
import { MAX_TOKENS, MODELS } from "@/ai/pricing";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

/**
 * "Worth releasing?" (SPEC §7–8, R123 + R103): one Claude call over one Drop's EXISTING aggregates
 * (insights_verdict_inputs: numbers only, no person), cached per Drop in insights_verdicts with a
 * hash of its inputs. A Drop is re-read at most once per 10 minutes, and only when its numbers
 * moved. Calls are attributed to the Drop's owner, so ai_reserve's per-user caps (6 a minute,
 * 30 a day) limit each owner. Under 10 voters or 2 entries there is no verdict ("Not enough data
 * yet", PRODUCT_MODEL §7.3); an AI failure gives a rule-based verdict that says so.
 */

export const VERDICTS = ["Release it", "Test it more", "Not yet"] as const;
export type VerdictWord = (typeof VERDICTS)[number];

export type VerdictNumbers = {
  entries: number; remixes: number; remix_depth: number; votes: number; voters: number;
  hours_open: number; votes_per_hour: number; votes_first_24h: number; votes_last_24h: number;
  countries_10plus: number; abroad_vote_share: number | null; leader_vote_share: number | null;
  participants: number; repeat_participants: number; shares: number;
};

export type VerdictInputs = {
  drop_id: string; owner_id: string; title: string; type: string; status: string; is_live_real: boolean;
  numbers: VerdictNumbers;
};

/** Under the minimum (PRODUCT_MODEL §7.3: 10 people) there is no verdict, only this. */
export const NOT_ENOUGH = "Not enough data yet";

export type Verdict = {
  verdict: VerdictWord | typeof NOT_ENOUGH;
  reasons: string[];
  source: "ai" | "rules";
  note: string | null;
  generated_at: string;
  demo: boolean;
};

const PROMPT_VERSION = "v2";
const REFRESH_MS = 10 * 60_000;

export const NOTE_FEW = "No verdict under 10 voters and 2 entries: that is the minimum for a fair read.";
export const NOTE_AI_DOWN = "Rule-based read: the AI read is unavailable right now.";

const SYSTEM = [
  "You advise the owner of a Drop: a challenge on Drops, where fans submit entries (a lyric line, a song title, a lineup pick, a design…), remix each other's entries and vote. The owner is a label, festival, artist or brand deciding whether the winning idea is worth releasing for real.",
  "You get only aggregate numbers about one Drop. Decide one verdict: \"Release it\" (broad, engaged demand and a clear favourite), \"Test it more\" (promising but thin, split or narrow), or \"Not yet\" (too little signal).",
  "If the Drop has ended (status closed or made_real), its numbers are final: judge whether the result is worth releasing from the whole run, and do not treat the lack of new votes as a weakness.",
  "Then write exactly three reasons. Each reason is one short line in plain English, at most 90 characters, and cites at least one number from the data exactly as given (shares may be written as whole percentages). Use only the numbers given and never invent one. Do not mention people, names or handles.",
].join("\n");

const GLOSSARY: Record<keyof VerdictNumbers, string> = {
  entries: "original fan entries",
  remixes: "entries that remix another entry",
  remix_depth: "longest remix chain, in generations",
  votes: "votes cast",
  voters: "distinct voters",
  hours_open: "hours the Drop has been open",
  votes_per_hour: "average votes per hour while open",
  votes_first_24h: "votes in the first 24 hours",
  votes_last_24h: "votes in the last 24 hours",
  countries_10plus: "countries with at least 10 voters who share their location",
  abroad_vote_share: "share of located votes from outside Romania (0–1, null if too few)",
  leader_vote_share: "share of all votes on the leading entry (0–1)",
  participants: "fans who entered, remixed or voted",
  repeat_participants: "of those, fans who also took part in another Drop by the same owner",
  shares: "times fans shared clips of entries",
};

const SCHEMA = {
  type: "object",
  properties: {
    verdict: { type: "string", enum: [...VERDICTS] },
    reason_1: { type: "string" },
    reason_2: { type: "string" },
    reason_3: { type: "string" },
  },
  required: ["verdict", "reason_1", "reason_2", "reason_3"],
  additionalProperties: false,
};

function parse(value: unknown): { verdict: VerdictWord; reasons: string[] } | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (!VERDICTS.includes(v.verdict as VerdictWord)) return null;
  const reasons = [v.reason_1, v.reason_2, v.reason_3].map((r) => (typeof r === "string" ? r.trim().replace(/\s+/g, " ") : ""));
  // Every reason must cite a number and stay one short line.
  if (reasons.some((r) => r.length < 8 || r.length > 140 || !/\d/.test(r))) return null;
  return { verdict: v.verdict as VerdictWord, reasons };
}

const nf = new Intl.NumberFormat("en-US");
const n = (x: number) => nf.format(x);
const share = (x: number | null) => (x === null ? "–" : `${Math.round(x * 100)}%`);

/** Enough signal for a read: at least 10 voters (k) and two ideas to compare. */
export function enoughData(x: VerdictNumbers): boolean {
  return x.voters >= 10 && x.entries + x.remixes >= 2;
}

/** Under the minimum: no verdict, just where the Drop stands. Never cached, never sent to the AI. */
export function notEnough(x: VerdictNumbers, demo: boolean): Verdict {
  return {
    verdict: NOT_ENOUGH,
    reasons: [
      `${n(x.voters)} ${x.voters === 1 ? "fan has" : "fans have"} voted so far; a read needs at least 10`,
      `${n(x.entries + x.remixes)} ${x.entries + x.remixes === 1 ? "entry" : "entries"} in ${n(x.hours_open)} h; a read needs at least 2 to compare`,
      `${n(x.shares)} ${x.shares === 1 ? "share" : "shares"} so far: sharing the Drop is how voters arrive`,
    ],
    source: "rules", note: NOTE_FEW, generated_at: new Date().toISOString(), demo,
  };
}

/** The plain rule-based read, used when the AI is unavailable. */
export function ruleVerdict(x: VerdictNumbers): { verdict: VerdictWord; reasons: string[] } {
  const lead = x.leader_vote_share ?? 0;
  const verdict: VerdictWord = x.voters >= 500 && lead >= 0.2 && x.countries_10plus >= 3
      ? "Release it"
      : x.voters >= 100
        ? "Test it more"
        : "Not yet";
  const reasons = [
    `${n(x.votes)} votes from ${n(x.voters)} fans in ${n(x.hours_open)} h (${x.votes_per_hour}/h)`,
    x.votes === 0
      ? `${n(x.entries + x.remixes)} entries so far, no votes yet`
      : `The leading entry holds ${share(x.leader_vote_share)} of the votes${lead < 0.2 ? ": no clear favourite" : ""}`,
    x.countries_10plus > 0
      ? `${n(x.countries_10plus)} countries with 10+ voters, ${share(x.abroad_vote_share)} of located votes from abroad`
      : `${n(x.remixes)} remixes, chains up to ${n(x.remix_depth)} generations deep`,
  ];
  return { verdict, reasons };
}

const ENDED = new Set(["closed", "made_real"]);

function prompt(input: VerdictInputs): string {
  const ended = ENDED.has(input.status);
  const keys = (Object.keys(GLOSSARY) as (keyof VerdictNumbers)[]).filter((key) => !(ended && key === "votes_last_24h"));
  const lines = keys.map((key) => `- ${key} = ${input.numbers[key] ?? "null"} (${GLOSSARY[key]})`);
  return [`Drop type: ${input.type}. Status: ${input.status}${ended ? " (ended; numbers are final)" : ""}.`, "Numbers:", ...lines].join("\n");
}

export function inputHash(input: VerdictInputs): string {
  return createHash("sha256").update(JSON.stringify([PROMPT_VERSION, input.type, input.status, input.numbers])).digest("hex");
}

type Row = { drop_id: string; input_hash: string; verdict: VerdictWord; reasons: string[]; source: "ai" | "rules"; note: string | null; model: string | null; created_at: string };

function table() {
  return (getSupabaseAdmin() as unknown as SupabaseClient).from("insights_verdicts");
}

const inflight = new Map<string, Promise<Verdict>>();

function toVerdict(row: Row, demo: boolean): Verdict {
  return { verdict: row.verdict, reasons: row.reasons, source: row.source, note: row.note, generated_at: row.created_at, demo };
}

async function generate(input: VerdictInputs, hash: string): Promise<Verdict> {
  let result: { verdict: VerdictWord; reasons: string[] };
  let source: "ai" | "rules" = "rules";
  let note: string | null = null;
  let model: string | null = null;
  const ai = await callClaude({
    feature: "verdict", model: MODELS.sonnet, userId: input.owner_id, system: SYSTEM, prompt: prompt(input),
    maxTokens: MAX_TOKENS.verdict, schema: SCHEMA, parse, timeoutMs: 25_000,
  });
  if (ai.ok) {
    result = ai.data;
    source = "ai";
    model = ai.model;
  } else {
    console.error("verdict: AI read unavailable", ai.reason, ai.detail ?? "");
    result = ruleVerdict(input.numbers);
    note = NOTE_AI_DOWN;
  }
  const row: Row = {
    drop_id: input.drop_id, input_hash: hash, verdict: result.verdict, reasons: result.reasons, source, note, model,
    created_at: new Date().toISOString(),
  };
  const { error } = await table().upsert(row, { onConflict: "drop_id" });
  if (error) console.error("insights_verdicts upsert failed", error.message);
  return toVerdict(row, !input.is_live_real);
}

/** The cached verdict for this Drop, or a new one when its numbers moved and 10 minutes passed. */
export async function verdictFor(input: VerdictInputs): Promise<Verdict> {
  const demo = !input.is_live_real;
  if (!enoughData(input.numbers)) return notEnough(input.numbers, demo);
  const hash = inputHash(input);
  const { data } = await table().select("*").eq("drop_id", input.drop_id).maybeSingle();
  const row = data as Row | null;
  // Same numbers: keep it (an AI outage is retried after 10 minutes). New numbers: at most every 10 minutes.
  const fresh = row !== null && Date.now() - Date.parse(row.created_at) < REFRESH_MS;
  if (row && (fresh || (row.input_hash === hash && row.note !== NOTE_AI_DOWN))) return toVerdict(row, demo);

  const running = inflight.get(input.drop_id);
  if (running) return running;
  const job = generate(input, hash).finally(() => inflight.delete(input.drop_id));
  inflight.set(input.drop_id, job);
  return job;
}
