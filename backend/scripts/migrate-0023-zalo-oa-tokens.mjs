// Applies migrations/0023_zalo_oa_tokens.sql in one transaction.
// Idempotent. `node scripts/migrate-0023-zalo-oa-tokens.mjs --check` only reports state.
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
const exists = async () => Boolean((await sql`select to_regclass('zalo_oa_tokens') as t`)[0]?.t);

try {
  console.log("zalo_oa_tokens before:", (await exists()) ? "present" : "missing");
  if (!checkOnly) {
    const ddl = readFileSync(new URL("../migrations/0023_zalo_oa_tokens.sql", import.meta.url), "utf8");
    await sql.begin(async (tx) => { await tx.unsafe(ddl); });
    console.log("zalo_oa_tokens after:", (await exists()) ? "present" : "missing");
  }
  if (await exists()) {
    // Never print the tokens themselves: only which OA has a row and when it was last refreshed.
    const rows = await sql`select oa_id, access_expires_at, refresh_expires_at, updated_at from zalo_oa_tokens order by oa_id`;
    console.log("rows:", rows.map((row) => `${row.oa_id} (access until ${row.access_expires_at?.toISOString()}, updated ${row.updated_at?.toISOString()})`).join("; ") || "none");
  }
} finally {
  await sql.end({ timeout: 5 });
}
