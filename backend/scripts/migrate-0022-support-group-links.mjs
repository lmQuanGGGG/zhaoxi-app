// Applies migrations/0022_support_group_links.sql in one transaction.
// Idempotent. `node scripts/migrate-0022-support-group-links.mjs --check` only reports state.
import { readFileSync } from "node:fs";
import dotenv from "dotenv";
import postgres from "postgres";

dotenv.config({ path: ".env.local" });
dotenv.config();
const url = process.env.DATABASE_URL_UNPOOLED || process.env.POSTGRES_URL_NON_POOLING || process.env.POSTGRES_URL || process.env.DATABASE_URL;
if (!url) throw new Error("POSTGRES_URL or DATABASE_URL is required");
const checkOnly = process.argv.includes("--check");
const local = /^(localhost|127\.0\.0\.1)$/.test(new URL(url).hostname);
const sql = postgres(url, { ssl: local ? false : "require", max: 1, prepare: false, onnotice: () => undefined });
const exists = async () =>
  Boolean((await sql`select 1 from information_schema.columns where table_name = 'customer_support_settings' and column_name = 'group_links'`).length);

try {
  console.log("customer_support_settings.group_links before:", (await exists()) ? "present" : "missing");
  if (!checkOnly) {
    const ddl = readFileSync(new URL("../migrations/0022_support_group_links.sql", import.meta.url), "utf8");
    await sql.begin(async (tx) => { await tx.unsafe(ddl); });
    console.log("customer_support_settings.group_links after:", (await exists()) ? "present" : "missing");
  }
  if (await exists()) {
    const rows = await sql`select scope, jsonb_array_length(group_links)::int as links from customer_support_settings order by scope`;
    console.log("links:", rows.map((row) => `${row.scope}: ${row.links}`).join(", ") || "no settings row yet (defaults: none)");
  }
} finally {
  await sql.end({ timeout: 5 });
}
