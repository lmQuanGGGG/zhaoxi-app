import { SUPPORTED_LOCALES, type SupportedLocale } from "@/lib/locale";

/**
 * Keeps the four editable languages of a service describing the same item.
 *
 * Partners edit one language at a time, the one their screen is in, and they rename rows in
 * place: a row that was a burger becomes a sauce. Every service therefore has a source language,
 * the one its partner writes it in. Editing the name or the short description in the source
 * language rewrites the other languages from the new text; editing any other language only
 * polishes that translation and leaves the rest alone.
 */

export type TranslationText = { name?: string; summary?: string; description?: string };
export type SubmittedTranslations = Partial<Record<SupportedLocale, TranslationText>>;
export type StoredTranslation = { locale: string; name: string; summary: string | null; description: string | null };
export type TranslationWrite = { locale: SupportedLocale; name: string; summary?: string; description?: string };
export type TranslationPlan = {
  /** The languages the request carries, ready to upsert. */
  writes: TranslationWrite[];
  /** Set when the source language changed: the fields that changed, with their new text. */
  source: { locale: SupportedLocale; changed: TranslationText } | null;
  /** The editable languages the request did not carry, to rewrite from `source.changed`. */
  staleLocales: SupportedLocale[];
};

/** Services created before the source language was recorded were written in Vietnamese. */
export const DEFAULT_SOURCE_LOCALE: SupportedLocale = "vi-VN";

export function serviceSourceLocale(metadata: Record<string, unknown> | null | undefined): SupportedLocale {
  const value = metadata?.sourceLocale;
  return SUPPORTED_LOCALES.find((locale) => locale === value) ?? DEFAULT_SOURCE_LOCALE;
}

/** The language a new service is written in: known only when the request carries exactly one. */
export function sourceLocaleOfNewService(translations: SubmittedTranslations): SupportedLocale | null {
  const named = SUPPORTED_LOCALES.filter((locale) => translations[locale]?.name?.trim());
  return named.length === 1 ? named[0] : null;
}

const fold = (value: string | null | undefined) => (value ?? "").normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
/** Same text once case, spacing and Unicode form are ignored. */
export const sameText = (left: string | null | undefined, right: string | null | undefined) => fold(left) === fold(right);

/**
 * Seeded and partner-created rows store the name or the short description again as the long
 * description. Such a copy follows the field it mirrors; a description somebody wrote is kept.
 */
function mirroredDescription(stored: StoredTranslation, next: { name?: string; summary?: string }) {
  if (!fold(stored.description)) return undefined;
  if (next.name !== undefined && sameText(stored.description, stored.name)) return next.name;
  if (next.summary !== undefined && sameText(stored.description, stored.summary)) return next.summary;
  return undefined;
}

export function planTranslationUpdate(input: { stored: StoredTranslation[]; submitted: SubmittedTranslations; sourceLocale: SupportedLocale }): TranslationPlan {
  const writes: TranslationWrite[] = [];
  let source: TranslationPlan["source"] = null;
  for (const locale of SUPPORTED_LOCALES) {
    const value = input.submitted[locale];
    const name = value?.name?.trim();
    if (!name) continue;
    const summary = value?.summary?.trim();
    const stored = input.stored.find((row) => row.locale === locale);
    const changed: TranslationText = {};
    if (stored && !sameText(stored.name, name)) changed.name = name;
    if (stored && summary !== undefined && !sameText(stored.summary, summary)) changed.summary = summary;
    let description = value?.description?.trim();
    if (stored && description !== undefined && !sameText(stored.description, description)) changed.description = description;
    if (stored && description === undefined) description = mirroredDescription(stored, changed);
    writes.push({ locale, name, summary, description });
    if (locale === input.sourceLocale && Object.keys(changed).length) source = { locale, changed };
  }
  const staleLocales = source ? SUPPORTED_LOCALES.filter((locale) => !writes.some((write) => write.locale === locale)) : [];
  return { writes, source, staleLocales };
}

/** The rows of the languages the request did not carry, rewritten from the translated source fields. */
export function syncedTranslationWrites(input: { stored: StoredTranslation[]; plan: TranslationPlan; translated: SubmittedTranslations }): TranslationWrite[] {
  const writes: TranslationWrite[] = [];
  for (const locale of input.plan.staleLocales) {
    const translated = input.translated[locale];
    const stored = input.stored.find((row) => row.locale === locale);
    // name is NOT NULL: a language that has no row yet can only be created together with a name.
    const name = (translated?.name ?? stored?.name)?.trim().slice(0, 160);
    if (!translated || !name) continue;
    const summary = translated.summary?.trim();
    const description = translated.description?.trim()
      ?? (stored ? mirroredDescription(stored, { name: translated.name === undefined ? undefined : name, summary }) : summary);
    writes.push({ locale, name, summary, description });
  }
  return writes;
}
