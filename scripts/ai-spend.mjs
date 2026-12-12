// AI spend so far, by feature and model, against the caps in ai_reserve (docs/ARCHITECTURE.md
// "AI spend guard"). Read-only.
//
//   node scripts/ai-spend.mjs            DATABASE_URL from the environment or .env.local
//
// Costs are what src/ai/client.ts wrote from each response's usage (price table in
// src/ai/pricing.ts); calls still in flight count at their reserved worst case.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function readEnvLocal(name) {
  const file = path.join(root, ".env.local");
  if (!fs.existsSync(file)) return "";
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = new RegExp(`^${name}=(.*)$`).exec(line.trim());
    if (m) return m[1].replace(/^["']|["']$/g, "");
  }
  return "";
}

const url = process.env.DATABASE_URL || readEnvLocal("DATABASE_URL");
if (!url) {
  console.error("DATABASE_URL is not set (environment or .env.local).");
  process.exit(1);
}

const EVENT_CAP = 60;
const DAY_CAP = 20;
const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
const usd = (n) => `$${Number(n).toFixed(4)}`;
const SPENT = "coalesce(sum(case when status = 'reserved' then reserved_usd else cost_usd end), 0)";
const DAY_START = "date_trunc('day', now() at time zone 'Europe/Bucharest') at time zone 'Europe/Bucharest'";

try {
  const [totals] = await sql.unsafe(`
    select ${SPENT} as total,
           coalesce(sum(case when status = 'reserved' then reserved_usd else cost_usd end)
                    filter (where created_at >= ${DAY_START}), 0) as today,
           count(*) as calls,
           count(*) filter (where status = 'failed') as failed,
           count(*) filter (where status = 'reserved') as in_flight,
           count(distinct user_id) as users
    from public.ai_calls`);
  console.log(`AI spend: ${usd(totals.total)} of ${usd(EVENT_CAP)} for the event, ${usd(totals.today)} of ${usd(DAY_CAP)} today (Europe/Bucharest).`);
  console.log(`${totals.calls} calls by ${totals.users} users; ${totals.failed} failed, ${totals.in_flight} in flight.`);
  console.log(`AI_ENABLED in .env.local: ${readEnvLocal("AI_ENABLED") || "(unset: on)"}`);

  const rows = await sql.unsafe(`
    select feature, coalesce(model, '?') as model, count(*) as calls,
           count(*) filter (where status = 'failed') as failed,
           sum(tokens_in) as tokens_in, sum(tokens_out) as tokens_out, ${SPENT} as spent,
           round(avg(latency_ms) filter (where status = 'done')) as avg_ms,
           max(created_at) as last_call
    from public.ai_calls group by 1, 2 order by spent desc, feature`);
  if (rows.length === 0) {
    console.log("No calls yet.");
  } else {
    console.log("");
    console.table(rows.map((r) => ({
      feature: r.feature, model: r.model, calls: Number(r.calls), failed: Number(r.failed),
      tokens_in: Number(r.tokens_in), tokens_out: Number(r.tokens_out), spent: usd(r.spent),
      avg_ms: r.avg_ms === null ? "-" : Number(r.avg_ms), "last (UTC)": new Date(r.last_call).toISOString().slice(0, 16).replace("T", " "),
    })));
  }

  const top = await sql.unsafe(`
    select count(*) as calls, ${SPENT} as spent from public.ai_calls
    where created_at >= ${DAY_START} and user_id is not null group by user_id order by calls desc limit 1`);
  if (top.length > 0) console.log(`Busiest user today: ${top[0].calls} calls (${usd(top[0].spent)}); caps 30/day, 10/day for guests.`);
} catch (e) {
  console.error(`Database error: ${e?.message ?? e}`);
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
