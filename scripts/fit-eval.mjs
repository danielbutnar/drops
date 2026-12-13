// Eval runner for "fits the Drop" (src/ai/fit.ts, judged inside moderate() in src/ai/moderate.ts).
//
//   node scripts/fit-eval.mjs <cases.json> [--concurrency=6] [--env=.env.local]
//
// cases.json: [{ "drop_id": "...", "type": "song_title", "field": "title", "text": "...", "expect": "pass" | "block" }]
// Loads each Drop (title, brief, type, config, owner) from the database in .env.local (staging), then
// runs the REAL moderate() source, the same code POST /api/ai/moderate runs, with three stand-ins:
// the Claude call goes straight to the API with exactly the parameters src/ai/client.ts sends (no
// spend ledger), the verdict cache is empty (every case is judged fresh) and nothing is written.
// Prints one line per case and the totals: pass-rate on expect=pass, block-rate on expect=block.
// A case counts as "block" when the entry would not go live: off_brief, or any safety hold.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { stripTypeScriptTypes } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const casesPath = args.find((a) => !a.startsWith("--"));
if (!casesPath) { console.error("usage: node scripts/fit-eval.mjs <cases.json> [--concurrency=6]"); process.exit(2); }
const opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const envFile = path.resolve(root, opt("env", ".env.local"));
for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^"|"$/g, "");
}
const SUPA = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.SUPABASE_SECRET_KEY;
if (!SUPA || !KEY || !process.env.ANTHROPIC_API_KEY) { console.error(`${envFile} needs NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY and ANTHROPIC_API_KEY`); process.exit(2); }

// --- the real modules, types stripped, imports pointed at their siblings and the stand-ins -------
const out = fs.mkdtempSync(path.join(os.tmpdir(), "drops-fit-eval-"));
const sdk = pathToFileURL(path.join(root, "node_modules", "@anthropic-ai", "sdk", "index.mjs")).href;
const rewrite = (js) => js
  .replace(/^import "server-only";\s*$/m, "")
  .replace(/from "@\/ai\/(\w+)"/g, 'from "./$1.mjs"')
  .replace(/from "\.\/(\w+)"/g, 'from "./$1.mjs"')
  .replace('from "@/lib/supabase/admin"', 'from "./admin-stub.mjs"')
  .replace('from "@/lib/errors"', 'from "./errors-stub.mjs"');
for (const name of ["moderate", "fit", "redact", "pricing", "precheck"]) {
  const js = stripTypeScriptTypes(fs.readFileSync(path.join(root, "src", "ai", `${name}.ts`), "utf8"), { mode: "transform" });
  fs.writeFileSync(path.join(out, `${name}.mjs`), rewrite(js));
}
fs.writeFileSync(path.join(out, "errors-stub.mjs"), "export class AppError extends Error { constructor(code) { super(code); this.code = code; } }\n");
// An empty cache that never writes: every case is a fresh judgment, and the eval leaves no trace.
fs.writeFileSync(path.join(out, "admin-stub.mjs"), `
const empty = { data: [], error: null };
const chain = () => ({ select: () => chain(), in: async () => empty, eq: () => chain(), upsert: async () => ({ error: null }), insert: async () => ({ error: null }), delete: () => chain(), then: (r) => r(empty) });
export function getSupabaseAdmin() { return { from: () => chain(), rpc: async () => ({ data: null, error: null }) }; }
`);
// callClaude with the parameters src/ai/client.ts sends for a Haiku call (thinking off, effort low,
// JSON schema output, one request, no retries), minus the spend ledger.
fs.writeFileSync(path.join(out, "client.mjs"), `
import Anthropic from "${sdk}";
import { MAX_TOKENS } from "./pricing.mjs";
const client = new Anthropic({ maxRetries: 0 });
export async function callClaude(call) {
  const maxTokens = Math.min(call.maxTokens, MAX_TOKENS[call.feature]);
  try {
    const message = await client.messages.create({
      model: call.model, max_tokens: maxTokens,
      thinking: call.model === "claude-sonnet-5-5" ? { type: "between_tools" } : { type: "disabled" },
      output_config: { effort: call.model === "claude-sonnet-5-5" ? "medium" : "low", format: { type: "json_schema", schema: call.schema } },
      system: call.system, messages: [{ role: "user", content: call.prompt }],
    }, { timeout: call.timeoutMs ?? 20000 });
    if (message.stop_reason === "refusal") return { ok: false, reason: "refusal" };
    const text = message.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    let value; try { value = JSON.parse(text); } catch { return { ok: false, reason: "invalid_output" }; }
    const data = call.parse(value);
    return data === null ? { ok: false, reason: "invalid_output" } : { ok: true, data, model: call.model };
  } catch (error) { return { ok: false, reason: "error", detail: String(error).slice(0, 120) }; }
}
`);
const { moderate } = await import(pathToFileURL(path.join(out, "moderate.mjs")).href);
const { fitDrop, fitMessage } = await import(pathToFileURL(path.join(out, "fit.mjs")).href);

// --- the Drops, as the route reads them ------------------------------------------------------------
const cases = JSON.parse(fs.readFileSync(path.resolve(casesPath), "utf8"));
const ids = [...new Set(cases.map((c) => c.drop_id))];
const headers = { apikey: KEY, Authorization: `Bearer ${KEY}` };
const res = await fetch(`${SUPA}/rest/v1/drops?select=id,type,title,brief,config,owner:profiles!drops_owner_id_fkey(display_name,handle,kind)&id=in.(${ids.join(",")})`, { headers });
const rows = await res.json();
if (!Array.isArray(rows)) { console.error("could not load the Drops:", JSON.stringify(rows).slice(0, 200)); process.exit(2); }
const drops = new Map(rows.map((r) => [r.id, r]));

const results = new Array(cases.length);
let next = 0;
async function worker() {
  while (next < cases.length) {
    const i = next++;
    const c = cases[i];
    const row = drops.get(c.drop_id);
    if (!row) { results[i] = { c, verdict: "error", note: "Drop not found" }; continue; }
    const drop = fitDrop(row, row.owner);
    const bar = row.config?.quality_bar;
    const t0 = Date.now();
    const r = await moderate("00000000-0000-0000-0000-000000000000", "entry", [String(c.text)], bar === "open" ? null : drop);
    const blocked = r.verdict === "hold" && r.category !== "ai_unavailable";
    const verdict = r.verdict === "busy" || r.category === "ai_unavailable" ? "error" : blocked ? "block" : "pass";
    const note = r.category === "off_brief" ? fitMessage(drop.owner, r.fit ?? {}) : r.category ? `safety: ${r.category}` : bar === "open" ? "(quality bar open: fit not judged)" : "";
    results[i] = { c, verdict, note, ms: Date.now() - t0 };
  }
}
await Promise.all(Array.from({ length: Number(opt("concurrency", "6")) }, worker));

const total = { pass: 0, passOk: 0, block: 0, blockOk: 0, errors: 0 };
for (const { c, verdict, note, ms } of results) {
  const ok = verdict === c.expect;
  if (verdict === "error") total.errors += 1;
  if (c.expect === "pass") { total.pass += 1; if (ok) total.passOk += 1; }
  if (c.expect === "block") { total.block += 1; if (ok) total.blockOk += 1; }
  console.log(`${ok ? "ok  " : "MISS"} expect=${c.expect.padEnd(5)} got=${verdict.padEnd(5)} ${String(ms ?? "").padStart(5)}ms ${c.type ?? ""}/${c.field ?? ""} ${drops.get(c.drop_id)?.owner?.handle ?? c.drop_id.slice(0, 8)}: ${JSON.stringify(c.text)}${note ? `  → ${note}` : ""}`);
}
const pct = (a, b) => (b === 0 ? "n/a" : `${((100 * a) / b).toFixed(1)}%`);
console.log(`\npass-rate on expect=pass:   ${total.passOk}/${total.pass} = ${pct(total.passOk, total.pass)}`);
console.log(`block-rate on expect=block: ${total.blockOk}/${total.block} = ${pct(total.blockOk, total.block)}`);
console.log(`errors (model unavailable): ${total.errors}`);
fs.rmSync(out, { recursive: true, force: true });
