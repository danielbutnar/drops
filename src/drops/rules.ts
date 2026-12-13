import { z } from "zod";

/** SPEC §3 + STRATEGY §5: the rules an owner writes; all shown before anyone enters. */
export const DECISIONS = ["crowd", "artist_pick", "live_final"] as const;
export type Decision = (typeof DECISIONS)[number];

export const REWARD_KINDS = ["cash", "tickets", "merch", "meet", "credit", "royalty", "custom"] as const;
export type RewardKind = (typeof REWARD_KINDS)[number];

export const rewardSchema = z.object({
  label: z.string().min(1).max(120),
  kind: z.enum(REWARD_KINDS),
  amount: z.union([z.number(), z.string()]).optional(),
  shared_along_chain: z.boolean().default(false),
  share_pct: z.number().optional(),
});
export type Reward = z.infer<typeof rewardSchema>;

export const rulesSchema = z.object({
  closes_at: z.string().optional(),
  votes_per_user: z.number().int().min(1).max(20).default(3),
  vote_threshold: z.number().int().min(0).default(10),
  decision: z.enum(DECISIONS).default("crowd"),
  shortlist_size: z.number().int().min(1).max(10).default(3),
  final_min_votes: z.number().int().min(0).default(5),
  allowed: z.string().max(600).default(""),
  remix_allowed: z.boolean().default(true),
  max_entries_per_user: z.number().int().min(1).max(20).default(3),
  rewards: z.array(rewardSchema).default([]),
  credit: z.string().max(200).default("Credited as @handle"),
  commission_pct: z.number().min(0).max(100).optional(),
  promo_clip: z.boolean().default(true),
  terms: z.string().max(2000).optional(),
  /** The owner started from the AI helper's draft (/open "Help me write it"): the Rules page says so. */
  ai_drafted: z.boolean().default(false),
});
export type DropRules = z.infer<typeof rulesSchema>;

export const DEFAULT_RULES: DropRules = rulesSchema.parse({});

/** Tolerant read of drops.rules: bad or missing fields fall back to the defaults. */
export function parseRules(raw: unknown): DropRules {
  const direct = rulesSchema.safeParse(raw ?? {});
  if (direct.success) return direct.data;
  const source = raw !== null && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const merged: Record<string, unknown> = {};
  for (const key of Object.keys(rulesSchema.shape) as (keyof typeof rulesSchema.shape)[]) {
    const field = rulesSchema.shape[key].safeParse(source[key]);
    if (field.success && field.data !== undefined) merged[key] = field.data;
  }
  return rulesSchema.parse(merged);
}

/** Artists keep control by default; everyone else lets the crowd decide (mirrors open_drop). */
export function defaultDecision(ownerKind: string): Decision {
  return ownerKind === "artist" ? "artist_pick" : "crowd";
}

/**
 * The rights text shown in the Enter sheet (SPEC §3, STRATEGY §5.14). Generated from the rules
 * unless the owner wrote their own `terms`.
 */
export function buildTerms(input: { ownerName: string; context: string; rules: DropRules }): string {
  const { ownerName, context, rules } = input;
  if (rules.terms && rules.terms.trim() !== "") return rules.terms;
  const rewards =
    rules.rewards.length === 0
      ? "No prize: this one is for the credit and the moment."
      : `Rewards: ${rules.rewards
          .map((r) => (r.shared_along_chain ? `${r.label} (shared along the remix chain)` : r.label))
          .join("; ")}. ${ownerName} funds and delivers them; Drops never holds money.`;
  return [
    `This is my own work. I am 16 or older.`,
    `If my entry wins, I grant ${ownerName} a non-exclusive licence to use it in ${context}.`,
    `I will always be credited: ${rules.credit}. I keep the moral right to be named as author.`,
    rules.remix_allowed
      ? `Others may remix my entry inside Drops, and my credit stays in the chain.`
      : `Remixes are off for this Drop.`,
    `If a remix wins, credit is split: winner 50%, the original 25%, everyone in between shares 25%. This covers credit and shared rewards; it is not a songwriting share.`,
    `I may post my clip, and ${ownerName} may repost it with credit.`,
    rewards,
  ].join(" ");
}
