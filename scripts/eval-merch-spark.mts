// Merch Spark eval (quality bar D12): N real Haiku calls over a Drop's own tee designs, through the
// same facts, prompt, schema, parser and variant builder the route uses. Counts schema-valid
// answers, picks outside the owner's lists, variants under the 3:1 margin and failing checks.
// usage: node --import ./scripts/test-hooks.mjs scripts/eval-merch-spark.mts <drop.json> [calls=20]
// drop.json: { title, brief, allowed, config, palette, entries: [{ payload, votes }] } (a SELECT on staging).
import Anthropic from "@anthropic-ai/sdk";
import { readFileSync } from "node:fs";
import { MERCH_SPARK_SYSTEM, merchSparkPrompt, merchSparkSchema, parseMerchSpark } from "../src/ai/merch-prompt.ts";
import { MAX_TOKENS, MODELS } from "../src/ai/pricing.ts";
import { inkByName } from "../src/drops/types/merch/inks.ts";
import { AREA_LABEL, configSchema, entrySchema, feedback, type MerchEntry } from "../src/drops/types/merch/model.ts";
import { KEEP, applyChoice, readability } from "../src/drops/types/merch/recommend.ts";
import { merchFacts } from "../src/drops/types/merch/spark-facts.ts";

process.loadEnvFile(".env.local");
const [file, n = "20"] = process.argv.slice(2);
const drop = JSON.parse(readFileSync(file, "utf8"));
const config = configSchema.parse(drop.config);
const rows: { payload: MerchEntry; votes: number }[] = drop.entries.flatMap((e: { payload: unknown; votes: number }) => { const p = entrySchema.safeParse(e.payload); return p.success ? [{ payload: p.data, votes: e.votes }] : []; });
const designs = rows.slice(0, 5).map((r) => r.payload);
const others = rows.map((r) => r.payload);
const total = rows.reduce((t, r) => t + r.votes, 0);
const line = (label: string, key: (p: MerchEntry) => string) => { const by = new Map<string, number>(); for (const r of rows) by.set(key(r.payload), (by.get(key(r.payload)) ?? 0) + r.votes); return `${label} ${[...by].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k} ${Math.round((v / total) * 100)}%`).join(", ")}`; };
const shares = [line("cloth:", (p) => p.color.name), line("placement:", (p) => AREA_LABEL[p.placement[0]] ?? p.placement[0]), line("garment:", (p) => p.garment), `${total} votes in all`];
const palette: string[] = (drop.palette ?? []).filter((c: string) => /^#[0-9a-f]{6}$/i.test(c));
const sparkDrop = { type: "merch", title: drop.title, brief: drop.brief, allowed: drop.allowed ?? "", config: drop.config };
const client = new Anthropic();
const tally = { calls: 0, valid: 0, apiErrors: 0, truncated: 0, variants: 0, outsideLists: 0, under3: 0, failingChecks: 0, threeShown: 0, latency: [] as number[], tokensOut: [] as number[] };
for (let i = 0; i < Number(n); i++) {
  const design = designs[i % designs.length];
  const facts = merchFacts({ config, design, palette, others: others.filter((o) => o !== design), parent: null, shares });
  const t0 = Date.now();
  tally.calls++;
  let msg: Anthropic.Message;
  try {
    msg = await client.messages.create({ model: MODELS.haiku, max_tokens: MAX_TOKENS.spark, thinking: { type: "disabled" },
      output_config: { effort: "low", format: { type: "json_schema", schema: merchSparkSchema(facts) } } as never,
      system: MERCH_SPARK_SYSTEM, messages: [{ role: "user", content: merchSparkPrompt(sparkDrop, facts) }] }, { timeout: 20_000 });
  } catch (e) { tally.apiErrors++; console.log(i, "api error", (e as Error).message.slice(0, 80)); continue; }
  tally.latency.push(Date.now() - t0); tally.tokensOut.push(msg.usage.output_tokens);
  if (msg.stop_reason === "max_tokens") tally.truncated++;
  let raw: unknown = null;
  try { raw = JSON.parse(msg.content.map((b) => (b.type === "text" ? b.text : "")).join("")); } catch { /* invalid */ }
  const rawVariants = (raw as { variants?: unknown[] } | null)?.variants?.length ?? 0;
  const parsed = parseMerchSpark(facts)(raw);
  if (!parsed) { console.log(i, "invalid", msg.stop_reason); continue; }
  tally.valid++;
  tally.outsideLists += Math.max(0, Math.min(rawVariants, 3) - parsed.variants.length);
  let shown = 0;
  for (const v of parsed.variants) {
    tally.variants++;
    const entry = applyChoice(design, config, v, inkByName(v.ink), palette);
    if (!entry) { tally.outsideLists++; continue; }
    if (readability(entry.print, entry.color.hex) < KEEP) { tally.under3++; continue; }
    const fails = feedback(entry, { config } as never, { others, parent: null }).checks.filter((c) => !c.ok && c.label !== "Fresh");
    if (fails.length) tally.failingChecks++;
    shown++;
  }
  if (shown === 3) tally.threeShown++;
  console.log(i, `${msg.usage.output_tokens} tok`, `${Date.now() - t0} ms`, `${shown}/3 shown`, "|", parsed.critique.slice(0, 90));
}
const med = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] ?? 0;
console.log(JSON.stringify({ ...tally, latency: undefined, tokensOut: undefined, p50ms: med(tally.latency), maxMs: Math.max(...tally.latency), p50tok: med(tally.tokensOut), maxTok: Math.max(...tally.tokensOut) }));
