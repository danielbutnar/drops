// Static security gate (ARCHITECTURE.md). Fails when:
//  1. a table created in supabase/migrations lacks ENABLE ROW LEVEL SECURITY or a GRANT;
//  2. a SECURITY DEFINER function in the public schema has no search_path, never resolves the
//     caller (auth.uid() / app_private.require_user()), or is left executable by anon without
//     being on the public read list;
//  3. the secret key shows up in client code or in a NEXT_PUBLIC_ variable;
//  4. a .env file is tracked by git.
//
//   pnpm check:security
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const problems = [];
const rel = (p) => path.relative(root, p).replaceAll("\\", "/");

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".next" || entry.name === ".git") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

// --- 1 + 2: migrations ---------------------------------------------------------------------------
const migrationsDir = path.join(root, "supabase", "migrations");
const sql = fs
  .readdirSync(migrationsDir)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => fs.readFileSync(path.join(migrationsDir, f), "utf8"))
  .join("\n")
  // Comments must not satisfy (or trip) a check.
  .replace(/--[^\n]*/g, "");

const tables = [...sql.matchAll(/create table (?:if not exists )?public\.(\w+)/gi)].map((m) => m[1]);
for (const table of tables) {
  if (!new RegExp(`alter table public\\.${table}\\s+enable row level security`, "i").test(sql)) {
    problems.push(`table public.${table}: RLS is not enabled`);
  }
  if (!new RegExp(`grant [^;]*on (?:table )?public\\.${table} to`, "i").test(sql)) {
    problems.push(`table public.${table}: no GRANT`);
  }
  if (!new RegExp(`revoke all on public\\.${table} from anon, authenticated`, "i").test(sql)) {
    problems.push(`table public.${table}: missing "revoke all ... from anon, authenticated" before its grants`);
  }
}

// Functions anon may call on purpose (public, aggregate, read-only).
const PUBLIC_READ_FUNCTIONS = new Set(["get_drop_tally", "get_drop_state"]);
// Functions that deliberately have no caller identity (service role only).
const SERVICE_ONLY_FUNCTIONS = new Set(["recount_counters"]);

const fnRe = /create or replace function public\.(\w+)\s*\(([\s\S]*?)\)\s*returns[\s\S]*?as \$\$([\s\S]*?)\$\$;/gi;
for (const m of sql.matchAll(fnRe)) {
  const [whole, name, , body] = m;
  const header = whole.slice(0, whole.indexOf("as $$"));
  if (!/security definer/i.test(header)) continue;
  if (!/set search_path\s*=/i.test(header)) {
    problems.push(`function public.${name}: SECURITY DEFINER without a fixed search_path`);
  }
  const revoked = new RegExp(
    `revoke execute on function public\\.${name}\\([^)]*\\) from public(, anon)?`, "i",
  ).test(sql) || new RegExp(`'public\\.${name}\\(`, "i").test(sql);
  if (!revoked) problems.push(`function public.${name}: EXECUTE is never revoked from public`);

  if (PUBLIC_READ_FUNCTIONS.has(name)) continue;
  if (SERVICE_ONLY_FUNCTIONS.has(name)) {
    if (!new RegExp(`revoke execute on function public\\.${name}\\([^)]*\\) from public, anon, authenticated`, "i").test(sql)) {
      problems.push(`function public.${name}: must be revoked from public, anon, authenticated`);
    }
    continue;
  }
  if (!/app_private\.require_user\(\)|auth\.uid\(\)/i.test(body)) {
    problems.push(`function public.${name}: SECURITY DEFINER but never checks the caller (auth.uid())`);
  }
  if (new RegExp(`grant execute on function public\\.${name}\\([^)]*\\) to[^;]*\\banon\\b`, "i").test(sql)) {
    problems.push(`function public.${name}: executable by anon but not on the public read list`);
  }
}

// --- 3: secrets in client code ---------------------------------------------------------------------
const SECRET_PATTERNS = [
  /sb_secret_[A-Za-z0-9_-]{8,}/, // a literal secret key
  /SUPABASE_SECRET_KEY/,
  /SUPABASE_SERVICE_ROLE_KEY/,
  /service_role/,
  /ANTHROPIC_API_KEY/,
  /DEMO_LOGIN_KEY/,
  /DATABASE_URL/,
];
const sourceFiles = walk(path.join(root, "src")).filter((f) => /\.(ts|tsx|js|jsx|mjs)$/.test(f));
const SERVER_ONLY_IMPORTERS = [/["']server-only["']/];

for (const file of sourceFiles) {
  const text = fs.readFileSync(file, "utf8");
  const name = rel(file);
  if (/sb_secret_[A-Za-z0-9_-]{8,}/.test(text) || /eyJhbGciOi[A-Za-z0-9_-]{20,}/.test(text)) {
    problems.push(`${name}: contains what looks like a literal key`);
  }
  const isClient = /^\s*["']use client["']/m.test(text);
  const isServerOnly = SERVER_ONLY_IMPORTERS.some((re) => re.test(text));
  const isRouteHandler = /\/route\.ts$/.test(name) || name === "src/proxy.ts";
  const mentionsSecret = SECRET_PATTERNS.find((re) => re.test(text));
  if (mentionsSecret && isClient) {
    problems.push(`${name}: client component references ${mentionsSecret}`);
  }
  if (mentionsSecret && !isClient && !isServerOnly && !isRouteHandler) {
    problems.push(`${name}: references ${mentionsSecret} without importing "server-only"`);
  }
  if (isClient && /from ["']@\/lib\/supabase\/(admin|server)["']/.test(text)) {
    problems.push(`${name}: client component imports a server Supabase client`);
  }
  if (/NEXT_PUBLIC_[A-Z_]*(SECRET|SERVICE_ROLE|PRIVATE|PASSWORD)/.test(text)) {
    problems.push(`${name}: a NEXT_PUBLIC_ variable is named like a secret`);
  }
}

// NEXT_PUBLIC_ values must never hold a secret key.
for (const envFile of [".env.local", ".env", ".env.production", ".env.example"]) {
  const full = path.join(root, envFile);
  if (!fs.existsSync(full)) continue;
  for (const line of fs.readFileSync(full, "utf8").split(/\r?\n/)) {
    const m = /^(NEXT_PUBLIC_[A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (!m) continue;
    if (/sb_secret_/.test(m[2]) || /(SECRET|SERVICE_ROLE)/.test(m[1])) {
      problems.push(`${envFile}: ${m[1]} is public but holds or is named like a secret`);
    }
    if (/^eyJ/.test(m[2])) {
      try {
        const payload = JSON.parse(Buffer.from(m[2].split(".")[1], "base64url").toString("utf8"));
        if (payload.role === "service_role") problems.push(`${envFile}: ${m[1]} holds a service_role JWT`);
      } catch {
        // not a JWT
      }
    }
  }
}

// --- 4: tracked env files ----------------------------------------------------------------------------
try {
  const tracked = execSync("git ls-files", { cwd: root, encoding: "utf8" }).split(/\r?\n/);
  for (const f of tracked) {
    if (/(^|\/)\.env(\..+)?$/.test(f) && !f.endsWith(".env.example")) {
      problems.push(`${f}: env file is tracked by git`);
    }
  }
} catch {
  problems.push("could not run git ls-files");
}

if (problems.length > 0) {
  console.error(`check-security: ${problems.length} problem(s)`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log(`check-security: ok (${tables.length} tables, ${sourceFiles.length} source files)`);
