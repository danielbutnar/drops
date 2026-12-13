import "server-only";

import { z } from "zod";
import { callClaude, type AiFailure } from "@/ai/client";
import { MAX_TOKENS, MODELS } from "@/ai/pricing";
import { redact } from "@/ai/redact";

/**
 * Open-a-Drop from one sentence (SPEC §7, C3-28): Sonnet 5.5 drafts type, title, brief, type
 * settings, rules, rewards and the credit line. Everything comes back editable; the screen
 * validates the settings with the type's own schema and falls back to the type's suggestion.
 * Only the owner's sentence and the type catalogue go to Claude.
 */
export const draftTypeSchema = z.object({
  key: z.string().regex(/^[a-z_]{2,30}$/),
  label: z.string().max(60),
  blurb: z.string().max(200),
  /** A valid config of this type (its first suggestion), as the shape to follow. */
  example: z.record(z.string(), z.unknown()),
});
export type DraftType = z.infer<typeof draftTypeSchema>;

const REWARD_KINDS = ["credit", "cash", "tickets", "merch", "meet", "custom"] as const;
const DECISIONS = ["crowd", "artist_pick", "live_final"] as const;

export type DropDraft = {
  type: string;
  title: string;
  brief: string;
  config: Record<string, unknown> | null;
  decision: (typeof DECISIONS)[number];
  votes_per_user: number;
  vote_threshold: number;
  open_hours: number;
  allowed: string;
  rewards: { label: string; kind: (typeof REWARD_KINDS)[number]; amount?: string; shared_along_chain: boolean }[];
  credit: string;
  names_real_people: boolean;
  why: string;
};

const SYSTEM = [
  "You help an account owner open a Drop on Drops, an app where fans co-create with artists, festivals, clubs, brands and studios: the owner opens a Drop (a challenge with rules and optional rewards), fans make entries, remix each other and vote, and the winner is made real (released, booked, filmed, built, on sale).",
  "From the owner's one sentence, draft the whole Drop. Pick the best type from the catalogue; if none fits, use the closest general type (choice when available). Title: short and inviting, at most 70 characters. Brief: the ask in 1 to 3 sentences, saying what becomes real. config_json: a JSON object for the chosen type that follows the example's exact keys and value types, filled for this Drop (keep the example's values where the sentence says nothing). allowed: one sentence on what entries may contain.",
  "Rules: decision is crowd (most votes wins), artist_pick (fans shortlist, the owner picks) or live_final (a live final vote on the top entries); prefer artist_pick for artists' own work. votes_per_user 1 to 5 (default 3). vote_threshold: minimum votes for a winner (default 10). open_hours between 1 and 168 (default 72).",
  "Rewards: always start with {label: 'Credit + the Moment', kind: 'credit', shared_along_chain: true}; add a cash, ticket, merch or meet reward only if the sentence offers one (amount as text, e.g. '€400'). Never invent money the owner did not offer. credit: how the winner is credited, with @handle as the placeholder (e.g. 'Title by @handle').",
  "Safety: never quote or adapt lyrics of existing songs; any lines around the fans' part are new text you write. The owner is named in the prompt: the owner's own name, brand, festival, venue or handle is never a third party. List in named_parties every real artist, brand or person the Drop names OTHER than the owner (empty when there are none); set names_real_people true only when that list is not empty, and then keep the brief respectful, with no claim made on their behalf. Write in the language of the sentence (Romanian with diacritics, or English). why: one short sentence on the choices you made, in plain words the owner reads: never write setting codes or field names (crowd, artist_pick, live_final, votes_per_user, vote_threshold, open_hours, a type key); say \"fans decide\", \"you pick the winner\", \"a live final vote\", \"3 votes per fan\" instead.",
].join("\n");

function schemaFor(types: DraftType[]): Record<string, unknown> {
  return {
    type: "object",
    properties: {
      type: { type: "string", enum: types.map((t) => t.key) },
      title: { type: "string" },
      brief: { type: "string" },
      config_json: { type: "string" },
      decision: { type: "string", enum: [...DECISIONS] },
      votes_per_user: { type: "integer" },
      vote_threshold: { type: "integer" },
      open_hours: { type: "integer" },
      allowed: { type: "string" },
      rewards: {
        type: "array",
        items: {
          type: "object",
          properties: {
            label: { type: "string" },
            kind: { type: "string", enum: [...REWARD_KINDS] },
            amount: { type: "string" },
            shared_along_chain: { type: "boolean" },
          },
          required: ["label", "kind", "amount", "shared_along_chain"],
          additionalProperties: false,
        },
      },
      credit: { type: "string" },
      named_parties: { type: "array", items: { type: "string" } },
      names_real_people: { type: "boolean" },
      why: { type: "string" },
    },
    required: ["type", "title", "brief", "config_json", "decision", "votes_per_user", "vote_threshold", "open_hours", "allowed", "rewards", "credit", "named_parties", "names_real_people", "why"],
    additionalProperties: false,
  };
}

const clamp = (n: unknown, min: number, max: number, fallback: number) =>
  typeof n === "number" && Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
const str = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** Lowercase letters and digits only, diacritics folded ("Beach, Please!" → "beachplease"). */
function fold(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** True when a named party is the owner itself (its name or handle), never a third party. */
function isOwner(party: string, owner: { name: string; handle: string }): boolean {
  const p = fold(party);
  if (p.length < 3) return false;
  return [fold(owner.name), fold(owner.handle)].some((o) => o.length >= 3 && (p.includes(o) || o.includes(p)));
}

function parseDraft(types: DraftType[], owner: { name: string; handle: string }) {
  return (value: unknown): DropDraft | null => {
    if (!value || typeof value !== "object") return null;
    const v = value as Record<string, unknown>;
    const type = types.find((t) => t.key === v.type);
    const title = str(v.title, 80);
    const brief = str(v.brief, 400);
    if (!type || title.length < 3 || brief.length < 10) return null;
    let config: Record<string, unknown> | null = null;
    try {
      const parsed: unknown = JSON.parse(typeof v.config_json === "string" ? v.config_json : "null");
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) config = parsed as Record<string, unknown>;
    } catch {
      config = null;
    }
    const rewards = (Array.isArray(v.rewards) ? v.rewards : [])
      .map((r) => r as Record<string, unknown>)
      .map((r) => ({
        label: str(r.label, 120),
        kind: (REWARD_KINDS as readonly string[]).includes(String(r.kind)) ? (r.kind as DropDraft["rewards"][number]["kind"]) : "custom",
        amount: str(r.amount, 30) || undefined,
        shared_along_chain: r.shared_along_chain === true,
      }))
      .filter((r) => r.label !== "")
      .slice(0, 4);
    return {
      type: type.key,
      title,
      brief,
      config,
      decision: (DECISIONS as readonly string[]).includes(String(v.decision)) ? (v.decision as DropDraft["decision"]) : "crowd",
      votes_per_user: clamp(v.votes_per_user, 1, 5, 3),
      vote_threshold: clamp(v.vote_threshold, 0, 100_000, 10),
      open_hours: clamp(v.open_hours, 1, 168, 72),
      allowed: str(v.allowed, 300),
      rewards,
      credit: str(v.credit, 200),
      // "Unofficial fan Drop" only when the Drop names real people or brands other than the owner.
      names_real_people: v.names_real_people === true
        && (Array.isArray(v.named_parties) ? v.named_parties : []).some((p) => typeof p === "string" && p.trim() !== "" && !isOwner(p, owner)),
      why: str(v.why, 200),
    };
  };
}

export async function draftDrop(input: { userId: string; sentence: string; ownerKind: string; ownerName: string; ownerHandle: string; types: DraftType[] }):
  Promise<{ ok: true; draft: DropDraft } | { ok: false; reason: AiFailure }> {
  const catalogue = input.types.map((t) => `- ${t.key} (${redact(t.label, 60)}): ${redact(t.blurb, 200)}\n  example config_json: ${JSON.stringify(t.example).slice(0, 1_500)}`);
  const prompt = [
    // Official accounts (artists, festivals, brands) are public names, so Claude can tell the owner
    // from third parties; a fan's name never leaves (the owner check after the call uses it locally).
    input.ownerKind !== "fan" && input.ownerName.trim() !== ""
      ? `The owner is ${redact(input.ownerName, 60)}, a ${input.ownerKind} account. Naming the owner is not naming a third party.`
      : `The owner is a ${input.ownerKind} account.`,
    "Types:",
    ...catalogue,
    "",
    `The owner's sentence: ${redact(input.sentence, 400)}`,
  ].join("\n");
  const result = await callClaude({
    feature: "draft",
    model: MODELS.sonnet,
    userId: input.userId,
    system: SYSTEM,
    prompt,
    maxTokens: MAX_TOKENS.draft,
    schema: schemaFor(input.types),
    parse: parseDraft(input.types, { name: input.ownerName, handle: input.ownerHandle }),
    timeoutMs: 30_000,
  });
  if (!result.ok) return { ok: false, reason: result.reason };
  return { ok: true, draft: result.data };
}
