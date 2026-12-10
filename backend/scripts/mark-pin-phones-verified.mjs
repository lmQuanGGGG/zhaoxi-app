// Two one-off repairs for accounts that sign in with phone + 6-digit PIN:
//
// 1. Phone format: PIN sign-in only matches +E.164 numbers, so a PIN account saved as
//    "0912 345 678", "912345678", "84912345678" or "0084912345678" cannot sign in by phone.
//    Rewrite it as +84912345678. Skipped, and only counted: a number another active account
//    already uses, two PIN accounts that become the same number, and shapes we cannot read
//    (printed as a digit mask, e.g. "999-9999", never the number itself).
// 2. Verification: mark the phone of every PIN account verified (users.phone_verified_at),
//    the same state an OTP sign-in leaves. Skipped, and only counted: numbers shared by
//    several PIN accounts, numbers another account already holds as verified, and phones
//    still not in +E.164 form.
//
//   node scripts/mark-pin-phones-verified.mjs          → does both in a transaction, prints
//                                                        the counts, then rolls it all back
//   node scripts/mark-pin-phones-verified.mjs --apply  → same, and commits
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

/** Active, non-guest, non-merged accounts that have a PIN and a phone. */
const pinAccount = (db, alias) => db.unsafe(
  `${alias}.pin_hash is not null and ${alias}.phone is not null and ${alias}.phone <> ''
   and ${alias}.is_guest = false and ${alias}.status = 'active' and ${alias}.merged_into_user_id is null`,
);
const E164 = "^\\+[1-9][0-9]{7,14}$";

/** PIN accounts whose phone is not +E.164, with the +E.164 form we would write and why it can or cannot be. */
const formatReport = (db) => db`
  with bad as (
    select u.id, u.phone, regexp_replace(u.phone, '[[:space:]().-]', '', 'g') as digits
    from users u
    where ${pinAccount(db, "u")} and u.phone !~ ${E164}
  ),
  guessed as (
    select id, phone,
      case
        when digits ~ ${E164} then digits
        when digits ~ '^00[1-9][0-9]{7,14}$' then '+' || substr(digits, 3)
        when digits ~ '^84[1-9][0-9]{8,9}$' then '+' || digits
        when digits ~ '^0[1-9][0-9]{8,9}$' then '+84' || substr(digits, 2)
        -- 9 digits, no leading 0: a Vietnamese mobile (3x/5x/7x/8x/9x) typed without its 0
        when digits ~ '^[35789][0-9]{8}$' then '+84' || digits
      end as fixed
    from bad
  ),
  classified as (
    select g.id, g.fixed,
      case
        when g.fixed is null then 'unreadable'
        when exists (
          select 1 from users o where o.phone = g.fixed and o.id <> g.id
            and o.is_guest = false and o.status = 'active' and o.merged_into_user_id is null
        ) then 'number_used_by_other_account'
        when (select count(*) from guessed h where h.fixed = g.fixed) > 1 then 'same_number_twice'
        else 'fixable'
      end as state,
      regexp_replace(g.phone, '[0-9]', '9', 'g') as mask
    from guessed g
  )
  select state, count(*)::int as n,
    coalesce(json_agg(json_build_object('id', id, 'fixed', fixed)) filter (where state = 'fixable'), '[]') as rows,
    coalesce(array_agg(distinct mask) filter (where state = 'unreadable'), '{}') as masks
  from classified group by state order by state`;

/** PIN accounts whose phone is not verified yet, with why each one can or cannot be marked. */
const verifyReport = (db) => db`
  with pin_accounts as (
    select u.id, u.phone from users u
    where ${pinAccount(db, "u")} and u.phone_verified_at is null
  ),
  classified as (
    select p.id,
      case
        when p.phone !~ ${E164} then 'not_e164'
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

class DryRun extends Error {}

try {
  await sql.begin(async (tx) => {
    // 1. Phone format
    const formatRows = await formatReport(tx);
    console.log("PIN accounts with a phone not in +E.164 form:", Object.fromEntries(formatRows.map((row) => [row.state, row.n])));
    const masks = formatRows.find((row) => row.state === "unreadable")?.masks ?? [];
    if (masks.length) console.log("  unreadable shapes (digits shown as 9):", masks);
    const fixable = formatRows.find((row) => row.state === "fixable")?.rows ?? [];
    let rewritten = 0;
    for (const row of fixable) {
      const done = await tx`
        update users set phone = ${row.fixed}, updated_at = now()
        where id = ${row.id}::uuid and phone !~ ${E164}
        returning id`;
      rewritten += done.length;
    }
    console.log(`${apply ? "Rewrote" : "Would rewrite"} ${rewritten} phone(s) as +E.164.`);

    // 2. Verification (sees the numbers rewritten above)
    const verifyRows = await verifyReport(tx);
    console.log("PIN accounts with an unverified phone:", Object.fromEntries(verifyRows.map((row) => [row.state, row.n])));
    const ready = verifyRows.find((row) => row.state === "ready")?.ids ?? [];
    const marked = ready.length
      ? await tx`
          update users set phone_verified_at = now(), updated_at = now()
          where id = any(${ready}::uuid[]) and phone_verified_at is null
          returning id`
      : [];
    console.log(`${apply ? "Marked" : "Would mark"} ${marked.length} phone(s) verified.`);

    if (!apply) throw new DryRun();
  });
} catch (error) {
  if (!(error instanceof DryRun)) throw error;
  console.log("Dry run: nothing was saved. Run with --apply to save it.");
} finally {
  await sql.end({ timeout: 5 });
}
