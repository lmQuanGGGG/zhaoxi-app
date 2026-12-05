import { and, eq, sql, type SQL } from "drizzle-orm";
import { modules, moduleTranslations, services, serviceTranslations } from "@/db/schema";
import { contentLocaleFallback, isContentOnlyLocale } from "@/lib/locale";

// Join conditions for the translated catalog names.
//
// For the four supported locales these are exactly the conditions the queries
// used before: one row of that locale, or none. For a content-only locale
// (Korean) the join picks, row by row, the Korean translation when the service
// or service group has one and the English one otherwise, so a service created
// after the Korean catalog was loaded still has a name. The selected columns
// stay the same, which keeps every `where`/`ilike` on them working unchanged.

function preferredOrFallbackLocale(column: SQL, table: SQL, owner: SQL, ownerId: SQL, locale: string): SQL {
  return sql`${column} = coalesce((select preferred.locale from ${table} as preferred where preferred.${owner} = ${ownerId} and preferred.locale = ${locale}), ${contentLocaleFallback(locale)})`;
}

/** `leftJoin(serviceTranslations, serviceTranslationFor(locale))`: the service's row in `locale`. */
export function serviceTranslationFor(locale: string) {
  if (!isContentOnlyLocale(locale)) return and(eq(serviceTranslations.serviceId, services.id), eq(serviceTranslations.locale, locale));
  return and(
    eq(serviceTranslations.serviceId, services.id),
    preferredOrFallbackLocale(sql`${serviceTranslations.locale}`, sql`${serviceTranslations}`, sql.raw("service_id"), sql`${services.id}`, locale),
  );
}

/** `leftJoin(moduleTranslations, moduleTranslationFor(locale))`: the service group's row in `locale`. */
export function moduleTranslationFor(locale: string) {
  if (!isContentOnlyLocale(locale)) return and(eq(moduleTranslations.moduleId, modules.id), eq(moduleTranslations.locale, locale));
  return and(
    eq(moduleTranslations.moduleId, modules.id),
    preferredOrFallbackLocale(sql`${moduleTranslations.locale}`, sql`${moduleTranslations}`, sql.raw("module_id"), sql`${modules.id}`, locale),
  );
}

/** The same choice for translation rows already loaded in memory: the row in `locale`, else its fallback's row. */
export function pickTranslation<Row extends { locale: string }>(rows: readonly Row[], locale: string): Row | undefined {
  return rows.find((row) => row.locale === locale)
    ?? (isContentOnlyLocale(locale) ? rows.find((row) => row.locale === contentLocaleFallback(locale)) : undefined);
}

/** A partner's `localizedNames[locale]`, with the same fallback as the catalog rows. */
export function localizedName(names: Record<string, string> | undefined, locale: string): string | undefined {
  return names?.[locale] || (isContentOnlyLocale(locale) ? names?.[contentLocaleFallback(locale)] : undefined);
}
