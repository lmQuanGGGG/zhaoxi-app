import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { organizationMembers, organizations, partnerMobilePushDevices } from "@/db/schema";
import { authenticatedSession } from "@/lib/auth-request";
import { errorResponse, json } from "@/lib/api";
import { mayManageOrganization } from "@/lib/security/route-authorization";

export const dynamic = "force-dynamic";

function validExpoToken(value: string) {
  return /^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]+\]$/.test(value);
}

/** First store the user is an active member of (a host registration has no store selected). */
async function firstActiveStore(userId: string) {
  const row = (await getDb()
    .select({ organizationId: organizationMembers.organizationId })
    .from(organizationMembers)
    .innerJoin(organizations, eq(organizationMembers.organizationId, organizations.id))
    .where(and(eq(organizationMembers.userId, userId), eq(organizationMembers.isActive, true), eq(organizations.status, "active")))
    .limit(1))[0];
  return row?.organizationId ?? null;
}

/**
 * Partner session (standalone Partner app, or the Partner mini app inside ZhaoXi): registers the device under the
 * store it has selected.
 * Any other signed-in session of a store member (the ZhaoXi host app itself): registers the host's own token, so
 * store alerts reach a member who signed in to ZhaoXi but has not opened the mini app on this phone yet. Alerts
 * are targeted by user and active membership (partner-mobile-push-targets.ts), so the store written here is only
 * informational; a row the mini app already registered keeps its store.
 */
export async function POST(request: Request) {
  const session = await authenticatedSession(request);
  if (!session) return errorResponse("Authentication required.", 401);
  const body = await request.json().catch(() => null);
  const expoPushToken = String(body?.expoPushToken || "");
  const platform = String(body?.platform || "");
  const deviceId = String(body?.deviceId || "").slice(0, 180) || null;
  if (!validExpoToken(expoPushToken) || !["ios", "android"].includes(platform)) {
    return errorResponse("Invalid mobile push registration.", 422);
  }
  if (session.role !== "partner") {
    if (session.authMethod === "guest") return errorResponse("Partner required.", 401);
    const organizationId = await firstActiveStore(session.userId);
    if (!organizationId) return errorResponse("Store membership required.", 403);
    await getDb().insert(partnerMobilePushDevices).values({ userId: session.userId, organizationId, expoPushToken, platform, deviceId }).onConflictDoUpdate({
      target: partnerMobilePushDevices.expoPushToken,
      set: { userId: session.userId, platform, deviceId, enabled: true, updatedAt: new Date() },
    });
    return json({ ok: true });
  }
  const organizationId = String(body?.organizationId || session.organizationId || "");
  if (!organizationId) return errorResponse("Invalid mobile push registration.", 422);
  if (!(await mayManageOrganization(session, organizationId))) return errorResponse("Organization not found.", 404);
  await getDb().insert(partnerMobilePushDevices).values({ userId: session.userId, organizationId, expoPushToken, platform, deviceId }).onConflictDoUpdate({
    target: partnerMobilePushDevices.expoPushToken,
    set: { userId: session.userId, organizationId, platform, deviceId, enabled: true, updatedAt: new Date() },
  });
  return json({ ok: true });
}

/**
 * Partner session: removes its own registration (standalone Partner app / mini app logout).
 * Any other signed-in session (the ZhaoXi host app, customer or guest): releases this device's own token from
 * every store, whoever registered it. The host calls this when its user signs out, switches account or stops
 * being a partner, because the partner session that registered the token lives inside the mini app.
 * Holding the token is the proof: Expo tokens are random, never listed by any API, and the only effect is that
 * this device stops receiving store alerts.
 */
export async function DELETE(request: Request) {
  const session = await authenticatedSession(request);
  if (!session) return errorResponse("Authentication required.", 401);
  const body = await request.json().catch(() => null);
  const expoPushToken = String(body?.expoPushToken || "");
  if (session.role !== "partner") {
    if (!validExpoToken(expoPushToken)) return errorResponse("Invalid mobile push registration.", 422);
    await getDb().delete(partnerMobilePushDevices).where(eq(partnerMobilePushDevices.expoPushToken, expoPushToken));
    return json({ ok: true });
  }
  if (expoPushToken) {
    await getDb().delete(partnerMobilePushDevices).where(and(
      eq(partnerMobilePushDevices.userId, session.userId),
      eq(partnerMobilePushDevices.expoPushToken, expoPushToken),
    ));
  }
  return json({ ok: true });
}
