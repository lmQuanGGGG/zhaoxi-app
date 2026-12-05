import { and, eq, gte, or, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { modules, moduleTranslations, organizations, serviceRequests, userRoles, users } from "@/db/schema";
import { TtlCache } from "@/lib/ttl-cache";
import { overviewWindows, summarizePlatformOverview, type OverviewPeriod, type PlatformOverview } from "@/lib/services/admin-overview";

// Only the money fields revenueLine() reads, not the whole order document.
const moneyDetails = sql<Record<string, unknown>>`jsonb_build_object(
  'deliveryCustomerFee', ${serviceRequests.details}->'deliveryCustomerFee',
  'deliveryFee', ${serviceRequests.details}->'deliveryFee',
  'unitPrice', ${serviceRequests.details}->'unitPrice',
  'quantity', ${serviceRequests.details}->'quantity',
  'totalAmount', ${serviceRequests.details}->'totalAmount',
  'itemSubtotal', ${serviceRequests.details}->'itemSubtotal',
  'quotedAmount', ${serviceRequests.details}->'quotedAmount',
  'completedAt', ${serviceRequests.details}->'completedAt',
  'autoCompletedAt', ${serviceRequests.details}->'autoCompletedAt')`;

export class AdminOverviewService {
  // Admins open the home page often; 30 s of reuse per instance keeps it cheap.
  private cache = new TtlCache<PlatformOverview>(30_000, 3);

  overview(days: OverviewPeriod): Promise<PlatformOverview> {
    return this.cache.get(String(days), () => this.load(days));
  }

  private async load(days: OverviewPeriod): Promise<PlatformOverview> {
    const db = getDb();
    const now = new Date();
    const windows = overviewWindows(days, now);
    const since = windows.previous.start;
    const customerRole = and(eq(userRoles.role, "customer"), eq(userRoles.isActive, true), eq(users.isGuest, false));
    // Independent reads run together.
    const [customerTotal, customers, orgs, orders, moduleRows, names] = await Promise.all([
      db.select({ count: sql<number>`count(*)::int` }).from(userRoles).innerJoin(users, eq(users.id, userRoles.userId)).where(customerRole),
      db.select({ createdAt: users.createdAt }).from(userRoles).innerJoin(users, eq(users.id, userRoles.userId)).where(and(customerRole, gte(users.createdAt, since))),
      db.select({ id: organizations.id, code: organizations.code, type: organizations.type, name: organizations.name, status: organizations.status, createdAt: organizations.createdAt }).from(organizations),
      db
        .select({
          id: serviceRequests.id,
          moduleId: serviceRequests.moduleId,
          organizationId: serviceRequests.assignedOrganizationId,
          status: serviceRequests.status,
          details: moneyDetails,
          createdAt: serviceRequests.createdAt,
          updatedAt: serviceRequests.updatedAt,
        })
        .from(serviceRequests)
        // A row completed inside the window was updated at or after its completion.
        .where(or(gte(serviceRequests.createdAt, since), and(eq(serviceRequests.status, "completed"), gte(serviceRequests.updatedAt, since)))),
      db.select({ id: modules.id, code: modules.code, sortOrder: modules.sortOrder }).from(modules),
      db.select({ moduleId: moduleTranslations.moduleId, locale: moduleTranslations.locale, name: moduleTranslations.name }).from(moduleTranslations),
    ]);
    const namesByModule = new Map<string, Record<string, string>>();
    for (const row of names) namesByModule.set(row.moduleId, { ...namesByModule.get(row.moduleId), [row.locale]: row.name });
    return summarizePlatformOverview({
      periodDays: days,
      windows,
      now,
      customerTotal: customerTotal[0]?.count ?? 0,
      customers,
      organizations: orgs,
      orders,
      modules: moduleRows.map((row) => ({ ...row, names: namesByModule.get(row.id) || {} })),
    });
  }
}
export const adminOverviewService = new AdminOverviewService();
