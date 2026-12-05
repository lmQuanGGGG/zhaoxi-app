// Applies migrations/0019_phone_google_sign_in.sql in one transaction.
// Idempotent. `node scripts/migrate-0019-phone-google-sign-in.mjs --check` only reports state.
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

async function state() {
  const columns = await sql`
    select column_name from information_schema.columns
    where table_schema = current_schema() and table_name = 'users'
      and column_name in ('phone_verified_at', 'email_verified_at', 'merged_into_user_id') order by 1`;
  const tables = await sql`
    select table_name from information_schema.tables
    where table_schema = current_schema() and table_name in ('auth_identities', 'auth_otp_challenges') order by 1`;
  const verified = columns.some((row) => row.column_name === "phone_verified_at")
    ? (await sql`select count(*)::int as n from users where phone_verified_at is not null`)[0].n
    : "n/a";
  return `users columns: [${columns.map((row) => row.column_name).join(", ")}]; tables: [${tables.map((row) => row.table_name).join(", ")}]; verified phones: ${verified}`;
}

try {
  console.log("before:", await state());
  if (!checkOnly) {
    const ddl = readFileSync(new URL("../migrations/0019_phone_google_sign_in.sql", import.meta.url), "utf8");
    await sql.begin(async (tx) => { await tx.unsafe(ddl); });
    console.log("after:", await state());
    console.log("Phone and Google sign-in migration applied.");
  }
} finally {
  await sql.end({ timeout: 5 });
}
