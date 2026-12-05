// Applies migrations/0022_partner_monthly_payouts.sql in one transaction.
// Idempotent. `node scripts/migrate-0022-partner-monthly-payouts.mjs --check` only reports state.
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
const exists = async () => Boolean((await sql`select to_regclass('partner_monthly_payouts') as t`)[0]?.t);

try {
  console.log("partner_monthly_payouts before:", (await exists()) ? "present" : "missing");
  if (!checkOnly) {
    const ddl = readFileSync(new URL("../migrations/0022_partner_monthly_payouts.sql", import.meta.url), "utf8");
    await sql.begin(async (tx) => { await tx.unsafe(ddl); });
    console.log("partner_monthly_payouts after:", (await exists()) ? "present" : "missing");
  }
  if (await exists()) {
    const rows = await sql`select period_month, status, count(*)::int as stores from partner_monthly_payouts group by 1, 2 order by 1 desc, 2 limit 24`;
    console.log("payouts:", rows.map((row) => `${row.period_month}/${row.status}: ${row.stores}`).join(", ") || "none");
  }
  const fees = await sql`select percentage_bps, fixed_per_order, mode, enabled, effective_from, effective_to from restaurant_commission_policies where scope = 'global' and organization_id is null and (effective_to is null or effective_to > now()) order by created_at desc limit 1`;
  const fee = fees[0];
  console.log("platform fee (global):", fee ? `${fee.mode} ${fee.percentage_bps / 100}% + ${fee.fixed_per_order} VND/order, ${fee.enabled ? "enabled" : "DISABLED"}` : "none (code default 25%)");
} finally {
  await sql.end({ timeout: 5 });
}
