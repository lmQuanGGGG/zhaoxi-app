// Applies migrations/0020_support_chat.sql (support chat mini app, Zalo fallback, admin push) in one transaction.
// Additive and idempotent. `node scripts/migrate-0020-support-chat.mjs --check` only reports state.
import { readFileSync } from "node:fs";
import dotenv from "dotenv";
import postgres from "postgres";

dotenv.config({ path: ".env.local" });
dotenv.config();
const url = process.env.DATABASE_URL_UNPOOLED || process.env.POSTGRES_URL_NON_POOLING || process.env.POSTGRES_URL || process.env.DATABASE_URL;
if (!url) throw new Error("POSTGRES_URL or DATABASE_URL is required");
const checkOnly = process.argv.includes("--check");
const local = /^(localhost|127\.0\.0\.1)$/.test(new URL(url).hostname);
const sql = postgres(url, { ssl: local ? false : "require", max: 1, prepare: false });
const state = async () => {
  const columns = await sql`select table_name, column_name from information_schema.columns where table_schema = 'public'
    and ((table_name = 'customer_support_settings' and column_name like 'zalo_fallback_%')
      or (table_name = 'customer_support_threads' and column_name in ('topic', 'request_id', 'awaiting_reply_since', 'zalo_fallback_sent_at'))
      or (table_name = 'customer_support_messages' and column_name in ('kind', 'metadata', 'client_message_id'))) order by 1, 2`;
  const tables = await sql`select table_name from information_schema.tables where table_schema = 'public' and table_name in ('customer_support_attachments', 'admin_support_push_subscriptions') order by 1`;
  return `${columns.map((row) => `${row.table_name}.${row.column_name}`).join(", ") || "no columns"} | ${tables.map((row) => row.table_name).join(", ") || "no tables"}`;
};

try {
  console.log("Support chat before:", await state());
  if (!checkOnly) {
    const ddl = readFileSync(new URL("../migrations/0020_support_chat.sql", import.meta.url), "utf8");
    await sql.begin(async (tx) => { await tx.unsafe(ddl); });
    console.log("Support chat after:", await state());
    console.log("Support chat migration applied.");
  }
} finally {
  await sql.end({ timeout: 5 });
}
