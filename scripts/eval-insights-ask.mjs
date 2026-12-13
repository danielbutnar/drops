// Eval for "Ask your data" (src/insights/ask-core.ts): 10 questions against the live staging
// insights_pulse JSON for one brand, the same system prompt, schema and model as the route.
// Pass = every number in every answer appears in the facts (inventedNumbers is empty).
//   node scripts/eval-insights-ask.mjs [owner=beachplease] [out.json]
// Reads NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, ANTHROPIC_API_KEY from .env.local.
import fs from "node:fs";
import { ASK_SCHEMA, ASK_SYSTEM, askPrompt, buildFacts, inventedNumbers, parseAsk } from "../src/insights/ask-core.ts";

const env = Object.fromEntries(fs.readFileSync(new URL("../.env.local", import.meta.url), "utf8").split(/\r?\n/)
  .map((l) => /^([A-Z_]+)=(.*)$/.exec(l)).filter(Boolean).map((m) => [m[1], m[2].replace(/^["']|["']$/g, "")]));
const owner = process.argv[2] || "beachplease";
const QUESTIONS = [
  "Who should close the Beach Stage?",
  "Where should we tour?",
  "What merch should we make?",
  "What should we drop next?",
  "How many fans came back another day?",
  "Which colourway should we print the most of?",
  "What was our ticket revenue last month?",
  "Which city is growing fastest right now?",
  "How many votes will the lineup Drop have when it closes?",
  "Which artist shares the most fans with us?",
];

const res = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/insights_pulse`, {
  method: "POST", headers: { apikey: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" },
  body: JSON.stringify({ p_owner: owner }),
});
const pulse = await res.json();
const facts = buildFacts(pulse);
const rows = [];
for (const q of QUESTIONS) {
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: "claude-haiku-5-5", max_tokens: 350, thinking: { type: "disabled" },
      output_config: { effort: "low", format: { type: "json_schema", schema: ASK_SCHEMA } },
      system: ASK_SYSTEM, messages: [{ role: "user", content: askPrompt(facts, q) }],
    }),
  });
  const msg = await r.json();
  const text = (msg.content ?? []).filter((b) => b.type === "text").map((b) => b.text).join("");
  let parsed = null;
  try { parsed = parseAsk(JSON.parse(text)); } catch { parsed = null; }
  const invented = parsed ? inventedNumbers(parsed.answer, facts) : ["(no parse)"];
  rows.push({ q, answer: parsed?.answer ?? `ERROR ${r.status} ${JSON.stringify(msg).slice(0, 200)}`, cites: parsed?.cites ?? [], cant_tell: parsed?.cant_tell ?? null, invented });
  console.log(`${invented.length ? "FAIL" : "ok  "} ${q}\n     ${parsed?.cant_tell ? "[can't tell] " : ""}${(parsed?.answer ?? "").slice(0, 220)}${invented.length ? `\n     invented: ${invented.join(", ")}` : ""}`);
}
const bad = rows.filter((r) => r.invented.length > 0).length;
console.log(`\n${rows.length} questions, ${bad} with invented numbers (owner ${owner}, data: ${facts.scope.data}).`);
if (process.argv[3]) fs.writeFileSync(process.argv[3], JSON.stringify({ owner, generated_at: pulse.generated_at, rows }, null, 2));
process.exit(bad ? 1 : 0);
