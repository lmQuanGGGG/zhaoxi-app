// Applies migrations/0017_partner_push_order_channel.sql in one transaction.
// Idempotent. `node scripts/migrate-0017-partner-push-order-channel.mjs --check` only reports state.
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
const column = async () => (await sql`
  select data_type, column_default, is_nullable from information_schema.columns
  where table_schema = current_schema() and table_name = 'partner_mobile_push_devices' and column_name = 'order_channel'`)[0];
const describe = (row) => (row ? `${row.data_type}, default ${row.column_default}, nullable ${row.is_nullable}` : "missing");
const byChannel = async () => (await sql`select order_channel, count(*)::int as devices from partner_mobile_push_devices group by 1 order by 1`)
  .map((row) => `${row.order_channel}: ${row.devices}`).join(", ") || "no devices";

try {
  console.log("partner_mobile_push_devices.order_channel before:", describe(await column()));
  if (!checkOnly) {
    const ddl = readFileSync(new URL("../migrations/0017_partner_push_order_channel.sql", import.meta.url), "utf8");
    await sql.begin(async (tx) => { await tx.unsafe(ddl); });
    console.log("partner_mobile_push_devices.order_channel after:", describe(await column()));
    console.log("Partner push order channel migration applied.");
  }
  if (await column()) console.log("devices by order channel:", await byChannel());
} finally {
  await sql.end({ timeout: 5 });
}
