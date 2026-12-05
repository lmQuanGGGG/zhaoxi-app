// Applies migrations/0017_payos_payment_links.sql in one transaction.
// Idempotent. `node scripts/migrate-0017-payos-payment-links.mjs --check` only reports state.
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
const exists = async () => Boolean((await sql`select to_regclass('payos_payment_links') as t`)[0]?.t);

try {
  console.log("payos_payment_links before:", (await exists()) ? "present" : "missing");
  if (!checkOnly) {
    const ddl = readFileSync(new URL("../migrations/0017_payos_payment_links.sql", import.meta.url), "utf8");
    await sql.begin(async (tx) => { await tx.unsafe(ddl); });
    console.log("payos_payment_links after:", (await exists()) ? "present" : "missing");
  }
  if (await exists()) {
    const rows = await sql`select purpose, status, count(*)::int as links from payos_payment_links group by 1, 2 order by 1, 2`;
    console.log("links:", rows.map((row) => `${row.purpose}/${row.status}: ${row.links}`).join(", ") || "none");
  }
} finally {
  await sql.end({ timeout: 5 });
}
