// Applies migrations/0016_menu_translations_follow_vietnamese.sql in one transaction: the en-US,
// zh-CN and zh-TW names (with summary and description) of the dishes whose Vietnamese row was
// renamed into another dish, plus metadata.dishCategory of those rows. Keyed by services.code.
// Idempotent. `node scripts/migrate-0016-menu-translations.mjs --check` only reports state, inside
// a read-only transaction: how many rows an apply would change or skip, per store.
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

const ddl = readFileSync(new URL("../migrations/0016_menu_translations_follow_vietnamese.sql", import.meta.url), "utf8");
/** The VALUES list the migration writes, so the report counts exactly what an apply would change. */
function valuesBetween(marker) {
  const begin = `-- @${marker}:begin\n`;
  const end = `\n-- @${marker}:end`;
  const from = ddl.indexOf(begin);
  const to = ddl.indexOf(end);
  if (from < 0 || to < from) throw new Error(`0016_menu_translations_follow_vietnamese.sql: marker @${marker} not found`);
  return ddl.slice(from + begin.length, to);
}
const translationValues = valuesBetween("menu-translations");
const categoryValues = valuesBetween("menu-categories");

const some = (codes) => codes.slice(0, 12).join(", ") + (codes.length > 12 ? `, … (${codes.length - 12} more)` : "");

async function report(db, label) {
  const translations = await db.unsafe(`
    with listed as (
      select v.*, s.id as service_id, coalesce(o.code, '(code not in this database)') as store,
        source.service_id is not null as source_matches, t.service_id is not null as has_row,
        (t.name, t.summary, t.description) is not distinct from (v.name, v.summary, v.description) as same_text
      from (values ${translationValues}) as v(code, source_name, locale, name, summary, description)
      left join services s on s.code = v.code
      left join organizations o on o.id = s.organization_id
      left join service_translations source on source.service_id = s.id and source.locale = 'vi-VN' and source.name = v.source_name
      left join service_translations t on t.service_id = s.id and t.locale = v.locale)
    select store, count(*)::int as listed, count(distinct code)::int as dishes,
      count(*) filter (where service_id is null)::int as unknown_code,
      count(*) filter (where service_id is not null and not source_matches)::int as renamed,
      count(*) filter (where source_matches and not has_row)::int as to_add,
      count(*) filter (where source_matches and has_row and not same_text)::int as to_update,
      count(*) filter (where source_matches and has_row and same_text)::int as up_to_date,
      coalesce(array_agg(distinct code) filter (where service_id is not null and not source_matches), '{}') as renamed_codes
    from listed group by store order by store`);
  for (const row of translations) {
    console.log(`[${label}] ${row.store}: ${row.listed} rows of ${row.dishes} dishes in migration · ${row.to_update} to update · ${row.to_add} to add · ${row.up_to_date} up to date · ${row.renamed} skipped (vi-VN name changed) · ${row.unknown_code} unknown code`);
    if (row.renamed) console.log(`[${label}]   renamed since translation, left as they are: ${some(row.renamed_codes)}`);
  }
  const [categories] = await db.unsafe(`
    select count(*)::int as listed,
      count(*) filter (where s.id is not null and source.service_id is not null and s.metadata ->> 'dishCategory' is distinct from v.dish_category)::int as to_update,
      count(*) filter (where s.id is not null and source.service_id is not null and s.metadata ->> 'dishCategory' is not distinct from v.dish_category)::int as up_to_date,
      count(*) filter (where s.id is null or source.service_id is null)::int as skipped
    from (values ${categoryValues}) as v(code, source_name, dish_category)
    left join services s on s.code = v.code
    left join service_translations source on source.service_id = s.id and source.locale = 'vi-VN' and source.name = v.source_name`);
  console.log(`[${label}] metadata.dishCategory: ${categories.listed} in migration · ${categories.to_update} to update · ${categories.up_to_date} up to date · ${categories.skipped} skipped`);
}

try {
  if (checkOnly) {
    await sql.begin("read only", (tx) => report(tx, "check"));
  } else {
    await sql.begin("read only", (tx) => report(tx, "before"));
    await sql.begin(async (tx) => { await tx.unsafe(ddl); });
    await sql.begin("read only", (tx) => report(tx, "after"));
    console.log("Menu translation migration applied.");
  }
} finally {
  await sql.end({ timeout: 5 });
}
