import { and, eq, notInArray } from "drizzle-orm";
import { translateServiceFields } from "@/lib/services/auto-translate";
import { planTranslationUpdate, serviceSourceLocale, syncedTranslationWrites, type SubmittedTranslations } from "@/lib/services/service-translation-sync";
import { getDb } from "@/db";
import { modules, organizations, services, serviceTranslations } from "@/db/schema";
import { errorResponse, json } from "@/lib/api";
import { publicCacheHeaders } from "@/lib/core/api-response";
import { contentLocaleFromRequest } from "@/lib/locale";
import { mayManageOrganization, requireSession } from "@/lib/security/route-authorization";
import { publicOrganizationMetadata } from "@/lib/services/organization-metadata-projection";
import { serviceTranslationFor } from "@/lib/services/catalog-translation";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
const LOCALES = ["zh-CN", "zh-TW", "vi-VN", "en-US"] as const;
export async function GET(request: Request, context: Context) {
  try {
    const { id } = await context.params; const locale = contentLocaleFromRequest(request);
    const rows = await getDb().select({ id:services.id, code:services.code, moduleCode:modules.code, priceFrom:services.priceFrom, currency:services.currency, metadata:services.metadata, name:serviceTranslations.name, summary:serviceTranslations.summary, description:serviceTranslations.description,
      organization:{ id:organizations.id, code:organizations.code, name:organizations.name, description:organizations.description, phone:organizations.phone, address:organizations.addressText, metadata:publicOrganizationMetadata(request.url) },
    }).from(services).innerJoin(modules,eq(services.moduleId,modules.id)).leftJoin(organizations,eq(services.organizationId,organizations.id)).leftJoin(serviceTranslations,serviceTranslationFor(locale)).where(and(eq(services.id,id),eq(services.isEnabled,true))).limit(1);
    if(!rows[0])return errorResponse("Service not found.",404); return json({ok:true,locale,data:rows[0]},{headers:publicCacheHeaders(30)});
  } catch(error){console.error(error);return errorResponse("Unable to load service.",500)}
}
export async function PATCH(request: Request, context: Context) {
  try {
    const gate = await requireSession(request, ["admin", "partner"]);
    if (!gate.ok) return gate.response;
    const { id } = await context.params;
    const body = await request.json() as { organizationId?:string; price?:number|string; currency?:string; isEnabled?:boolean; metadata?:Record<string,unknown>; translations?:SubmittedTranslations };
    const db=getDb(); const [current]=await db.select().from(services).where(eq(services.id,id)).limit(1); if(!current)return errorResponse("Service not found.",404);
    if(!current.organizationId || !(await mayManageOrganization(gate.session,current.organizationId)))return errorResponse("Service not found.",404);
    if(body.organizationId&&body.organizationId!==current.organizationId)return errorResponse("Organization mismatch.",403);
    // An edit of the language the item is written in also rewrites the languages the request does
    // not carry (lib/services/service-translation-sync.ts): they would otherwise keep naming the
    // item this row used to be. Translating comes first so nothing is half-written if it is slow.
    const submitted = body.translations ?? {};
    const edited = LOCALES.some((locale) => submitted[locale]?.name?.trim());
    const stored = edited ? await db.select({ locale: serviceTranslations.locale, name: serviceTranslations.name, summary: serviceTranslations.summary, description: serviceTranslations.description }).from(serviceTranslations).where(eq(serviceTranslations.serviceId, id)) : [];
    const plan = planTranslationUpdate({ stored, submitted, sourceLocale: serviceSourceLocale(current.metadata) });
    const translated = plan.source && plan.staleLocales.length ? await translateServiceFields(plan.source.changed, plan.source.locale, plan.staleLocales) : {};
    const writes = [...plan.writes, ...syncedTranslationWrites({ stored, plan, translated })];
    const [updated]=await db.update(services).set({priceFrom:body.price!==undefined?String(Math.max(0,Number(body.price))):current.priceFrom,currency:body.currency||current.currency,isEnabled:body.isEnabled??current.isEnabled,metadata:body.metadata?{...(current.metadata||{}),...body.metadata}:current.metadata,updatedAt:new Date()}).where(eq(services.id,id)).returning();
    for (const row of writes) {
      const text = { name: row.name, summary: row.summary, description: row.description };
      await db.insert(serviceTranslations).values({ serviceId: id, locale: row.locale, ...text }).onConflictDoUpdate({ target: [serviceTranslations.serviceId, serviceTranslations.locale], set: text });
    }
    // Languages outside the editable four (Korean catalog rows) cannot be edited or machine
    // translated here: drop them so their readers fall back to the English row just rewritten.
    if (plan.source) await db.delete(serviceTranslations).where(and(eq(serviceTranslations.serviceId, id), notInArray(serviceTranslations.locale, [...LOCALES])));
    return json({ok:true,data:updated});
  }catch(error){console.error(error);return errorResponse("Unable to update service.",500)}
}

export async function DELETE(request: Request, context: Context) {
  try {
    const gate = await requireSession(request, ["admin", "partner"]);
    if (!gate.ok) return gate.response;
    const { id } = await context.params;
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId");
    const db = getDb();
    const [current] = await db.select().from(services).where(eq(services.id, id)).limit(1);
    if (!current) return errorResponse("Service not found.", 404);
    if (!current.organizationId || !(await mayManageOrganization(gate.session, current.organizationId))) return errorResponse("Service not found.", 404);
    if (!organizationId || organizationId !== current.organizationId) return errorResponse("Organization mismatch.", 403);
    const [updated] = await db.update(services).set({ isEnabled: false, updatedAt: new Date() }).where(eq(services.id, id)).returning();
    return json({ ok: true, data: updated });
  } catch (error) {
    console.error(error);
    return errorResponse("Unable to delete service.", 500);
  }
}
