// Applies migrations or a seed file with the `postgres` package (no psql or Docker needed).
//
//   node scripts/db.mjs migrate                 apply supabase/migrations/*.sql not yet applied
//   node scripts/db.mjs seed <file.sql>         run one SQL file (e.g. supabase/seed/minimal.sql)
//   node scripts/db.mjs status                  list applied / pending migrations
//
// Reads DATABASE_URL from the environment or .env.local. Applied versions are recorded in
// supabase_migrations.schema_migrations, the table `supabase db push` uses, so both tools agree.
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

const [command, arg] = process.argv.slice(2);
// prepare: false keeps the session pooler happy; max 1 keeps everything on one connection.
const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });

async function ensureTable() {
  await sql.unsafe(`
    create schema if not exists supabase_migrations;
    create table if not exists supabase_migrations.schema_migrations (
      version text primary key, statements text[], name text
    );
  `);
}

function localMigrations() {
  const dir = path.join(root, "supabase", "migrations");
  return fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort().map((file) => {
    const m = /^(\d+)_(.+)\.sql$/.exec(file);
    if (!m) throw new Error(`Bad migration name: ${file}`);
    return { file, version: m[1], name: m[2], text: fs.readFileSync(path.join(dir, file), "utf8") };
  });
}

try {
  if (command === "migrate" || command === "status") {
    await ensureTable();
    const applied = new Set(
      (await sql`select version from supabase_migrations.schema_migrations`).map((r) => r.version),
    );
    for (const m of localMigrations()) {
      if (applied.has(m.version)) {
        console.log(`applied   ${m.file}`);
        continue;
      }
      if (command === "status") {
        console.log(`pending   ${m.file}`);
        continue;
      }
      await sql.begin(async (tx) => {
        await tx.unsafe(m.text);
        await tx`insert into supabase_migrations.schema_migrations (version, name)
                 values (${m.version}, ${m.name})`;
      });
      console.log(`migrated  ${m.file}`);
    }
    if (command === "migrate") await sql.unsafe(`notify pgrst, 'reload schema'`);
  } else if (command === "seed" && arg) {
    const file = path.resolve(root, arg);
    await sql.begin((tx) => tx.unsafe(fs.readFileSync(file, "utf8")));
    console.log(`ran       ${path.relative(root, file)}`);
  } else {
    console.error("Usage: node scripts/db.mjs migrate | status | seed <file.sql>");
    process.exitCode = 1;
  }
} catch (e) {
  console.error(`Database error: ${e?.message ?? e}`);
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
