/**
 * Models and prices for the spend guard (docs/ARCHITECTURE.md "AI spend guard"). Prices are
 * USD per million tokens, Anthropic first-party rates for prompts under 100K tokens (ours are
 * a few hundred). scripts/ai-spend.mjs reads the costs written with these numbers.
 */
export const MODELS = {
  haiku: "claude-haiku-5-5",
  sonnet: "claude-sonnet-5-5",
} as const;
export type AiModel = (typeof MODELS)[keyof typeof MODELS];

const PRICES: Record<AiModel, { input: number; output: number }> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
};

export type AiFeature = "spark" | "moderation" | "draft" | "verdict" | "titles" | "mood";

/** Hard output ceilings per feature: no call may ask for more. */
export const MAX_TOKENS: Record<AiFeature, number> = {
  spark: 560, // merch Spark: a critique + 3 structured variants measured ~390 tokens on Haiku
  draft: 900,
  moderation: 360, // a copied_lyrics hold names the song, the artist and the quote; the fit verdict adds a reason and a tip
  verdict: 600,
  titles: 900, // 8 title ideas, each with a one-line why and its cues
  mood: 900, // up to 10 options × (id, fit, a one-line why) + the read
};

export function costUsd(model: AiModel, tokensIn: number, tokensOut: number): number {
  const price = PRICES[model];
  return (tokensIn * price.input + tokensOut * price.output) / 1_000_000;
}

/**
 * Worst case for a call before it runs: a pessimistic input estimate (2 characters per token,
 * plus the schema and framing) and every allowed output token. Reserved in Postgres so that
 * concurrent calls can never overshoot a cap.
 */
export function reserveUsd(model: AiModel, promptChars: number, maxTokens: number): number {
  const inputEstimate = Math.ceil(promptChars / 2) + 400;
  return Math.max(costUsd(model, inputEstimate, maxTokens), 0.000001);
}
