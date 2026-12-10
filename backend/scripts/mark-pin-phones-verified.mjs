// Marks the phone of every account that signs in with phone + 6-digit PIN as verified
// (users.phone_verified_at), the same state an OTP sign-in leaves.
//
// Skipped, and only counted: numbers shared by several PIN accounts (ambiguous), numbers
// another account already holds as verified, and phones not in +E.164 form.
//
//   node scripts/mark-pin-phones-verified.mjs          → counts only, changes nothing
//   node scripts/mark-pin-phones-verified.mjs --apply  → marks them, in one transaction
//
// Prints counts only, never phone numbers. Idempotent.
import dotenv from "dotenv";
import postgres from "postgres";

dotenv.config({ path: ".env.local" });
dotenv.config();
const url = process.env.DATABASE_URL_UNPOOLED || process.env.POSTGRES_URL_NON_POOLING || process.env.POSTGRES_URL || process.env.DATABASE_URL;
if (!url) throw new Error("POSTGRES_URL or DATABASE_URL is required");
const apply = process.argv.includes("--apply");
const local = /^(localhost|127\.0\.0\.1)$/.test(new URL(url).hostname);
const sql = postgres(url, { ssl: local ? false : "require", max: 1, prepare: false, onnotice: () => undefined });

/** PIN accounts whose phone is not verified yet, with why each one can or cannot be marked. */
const report = (db) => db`
  with pin_accounts as (
    select id, phone from users
    where pin_hash is not null and phone is not null and phone <> ''
      and phone_verified_at is null and is_guest = false
      and status = 'active' and merged_into_user_id is null
  ),
  classified as (
    select p.id,
      case
        when p.phone !~ '^\\+[1-9][0-9]{7,14}$' then 'not_e164'
        when exists (
          select 1 from users v where v.phone = p.phone and v.id <> p.id
            and v.phone_verified_at is not null and v.is_guest = false and v.merged_into_user_id is null
        ) then 'held_by_verified_account'
        when (select count(*) from pin_accounts q where q.phone = p.phone) > 1 then 'shared_by_pin_accounts'
        else 'ready'
      end as state
    from pin_accounts p
  )
  select state, count(*)::int as n, coalesce(array_agg(id) filter (where state = 'ready'), '{}') as ids
  from classified group by state order by state`;

try {
  await sql.begin(async (tx) => {
    const rows = await report(tx);
    const counts = Object.fromEntries(rows.map((row) => [row.state, row.n]));
    console.log("PIN accounts with an unverified phone:", counts);
    const ready = rows.find((row) => row.state === "ready")?.ids ?? [];
    if (!apply) {
      console.log(`Would mark ${ready.length} phone(s) verified. Run with --apply to do it.`);
      return;
    }
    if (!ready.length) {
      console.log("Nothing to mark.");
      return;
    }
    const updated = await tx`
      update users set phone_verified_at = now(), updated_at = now()
      where id = any(${ready}::uuid[]) and phone_verified_at is null
      returning id`;
    console.log(`Marked ${updated.length} phone(s) verified.`);
  });
} finally {
  await sql.end({ timeout: 5 });
}
