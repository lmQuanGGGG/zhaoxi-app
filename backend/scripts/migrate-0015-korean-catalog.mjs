// Applies migrations/0015_korean_catalog.sql in one transaction: Korean (ko-KR) names for the
// service groups and services, keyed by code.
// Idempotent. `node scripts/migrate-0015-korean-catalog.mjs --check` only reports state, inside a
// read-only transaction: how many rows an apply would add, update or skip.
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

const ddl = readFileSync(new URL("../migrations/0015_korean_catalog.sql", import.meta.url), "utf8");
/** The VALUES list the migration inserts, so the report counts exactly what an apply would write. */
function valuesBetween(marker) {
  const begin = `-- @${marker}:begin\n`;
  const end = `\n-- @${marker}:end`;
  const from = ddl.indexOf(begin);
  const to = ddl.indexOf(end);
  if (from < 0 || to < from) throw new Error(`0015_korean_catalog.sql: marker @${marker} not found`);
  return ddl.slice(from + begin.length, to);
}
const moduleValues = valuesBetween("ko-modules");
const serviceValues = valuesBetween("ko-services");

const some = (codes) => codes.slice(0, 12).join(", ") + (codes.length > 12 ? `, … (${codes.length - 12} more)` : "");

async function report(db, label) {
  const [language] = await db`select is_enabled from languages where code = 'ko-KR'`;
  const [modules] = await db.unsafe(`
    select count(*)::int as listed,
      count(*) filter (where m.id is null)::int as unknown_code,
      count(*) filter (where m.id is not null and ko.module_id is null)::int as to_add,
      count(*) filter (where ko.module_id is not null and ko.name is distinct from v.name)::int as to_update,
      count(*) filter (where ko.module_id is not null and ko.name is not distinct from v.name)::int as up_to_date
    from (values ${moduleValues}) as v(code, name)
    left join modules m on m.code = v.code
    left join module_translations ko on ko.module_id = m.id and ko.locale = 'ko-KR'`);
  const [services] = await db.unsafe(`
    with listed as (
      select v.*, s.id as service_id, source.service_id is not null as source_matches, ko.service_id is not null as has_korean,
        (ko.name, ko.summary, ko.description) is not distinct from (v.name, v.summary, v.description) as same_text
      from (values ${serviceValues}) as v(code, source_name, name, summary, description)
      left join services s on s.code = v.code
      left join service_translations source on source.service_id = s.id and source.locale = 'vi-VN' and source.name = v.source_name
      left join service_translations ko on ko.service_id = s.id and ko.locale = 'ko-KR')
    select count(*)::int as listed,
      count(*) filter (where service_id is null)::int as unknown_code,
      count(*) filter (where service_id is not null and not source_matches)::int as renamed,
      count(*) filter (where source_matches and not has_korean)::int as to_add,
      count(*) filter (where source_matches and has_korean and not same_text)::int as to_update,
      count(*) filter (where source_matches and has_korean and same_text)::int as up_to_date,
      coalesce(array_agg(code order by code) filter (where service_id is null), '{}') as unknown_codes,
      coalesce(array_agg(code order by code) filter (where service_id is not null and not source_matches), '{}') as renamed_codes,
      (select count(*)::int from services s where not exists (
        select 1 from service_translations ko where ko.service_id = s.id and ko.locale = 'ko-KR')) as without_korean,
      (select count(*)::int from services) as total
    from listed`);
  console.log(`[${label}] languages ko-KR: ${language ? `present, is_enabled ${language.is_enabled}` : "missing (apply adds 1 row, disabled)"}`);
  console.log(`[${label}] module_translations ko-KR: ${modules.listed} in migration · ${modules.to_add} to add · ${modules.to_update} to update · ${modules.up_to_date} up to date · ${modules.unknown_code} unknown code`);
  console.log(`[${label}] service_translations ko-KR: ${services.listed} in migration · ${services.to_add} to add · ${services.to_update} to update · ${services.up_to_date} up to date · ${services.renamed} skipped (vi-VN name changed) · ${services.unknown_code} unknown code`);
  if (services.renamed) console.log(`[${label}]   renamed since translation, left to the en-US fallback: ${some(services.renamed_codes)}`);
  if (services.unknown_code) console.log(`[${label}]   codes not in this database: ${some(services.unknown_codes)}`);
  console.log(`[${label}] services without a Korean row (read en-US): ${services.without_korean} of ${services.total}`);
}

try {
  if (checkOnly) {
    await sql.begin("read only", (tx) => report(tx, "check"));
  } else {
    await sql.begin("read only", (tx) => report(tx, "before"));
    await sql.begin(async (tx) => { await tx.unsafe(ddl); });
    await sql.begin("read only", (tx) => report(tx, "after"));
    console.log("Korean catalog migration applied.");
  }
} finally {
  await sql.end({ timeout: 5 });
}
