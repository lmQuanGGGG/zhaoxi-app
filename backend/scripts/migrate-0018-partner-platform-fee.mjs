// Applies migrations/0018_partner_platform_fee.sql in one transaction.
// Idempotent. `node scripts/migrate-0018-partner-platform-fee.mjs --check` only reports state.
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
const columns = async () => (await sql`select column_name from information_schema.columns where table_name = 'organizations' and column_name like 'platform\\_%' order by 1`).map((row) => row.column_name);

try {
  console.log("organizations platform columns before:", (await columns()).join(", ") || "none");
  if (!checkOnly) {
    const ddl = readFileSync(new URL("../migrations/0018_partner_platform_fee.sql", import.meta.url), "utf8");
    await sql.begin(async (tx) => { await tx.unsafe(ddl); });
    console.log("organizations platform columns after:", (await columns()).join(", "));
    console.log("Partner platform fee migration applied.");
  }
} finally {
  await sql.end({ timeout: 5 });
}
