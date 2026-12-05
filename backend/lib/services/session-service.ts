import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { authSessions, organizationMembers, organizations, users } from "@/db/schema";
import type { WeChatRole } from "@/lib/services/wechat-auth-service";

const ACCESS_TTL_MS = 15 * 60 * 1000;
const refreshDays: Record<WeChatRole, number> = { customer: 30, partner: 14, admin: 1, driver: 7, support_agent: 7 };
const DAY = 24 * 60 * 60 * 1000;

function token() { return crypto.randomBytes(48).toString("base64url"); }
export function hashAuthToken(value: string) { return crypto.createHash("sha256").update(value).digest("hex"); }

export type PublicAuthSession = {
  sessionId: string; role: WeChatRole; userId: string; displayName: string; phone?: string; avatarUrl?: string;
  organizationId?: string; organizationName?: string; organizationCode?: string; organizationType?: string;
  authMethod: "guest"|"wechat"|"otp"|"qr"|"internal"; accessExpiresAt: string; refreshExpiresAt: string;
};

type IssueInput = { userId:string; role:WeChatRole; organizationId?:string; deviceId?:string; deviceName?:string };

async function resolvePartnerOrganizationId(userId: string, explicitOrgId?: string): Promise<string | undefined> {
  if (explicitOrgId) return explicitOrgId;
  const db = getDb();
  const member = (await db.select({ organizationId: organizationMembers.organizationId })
    .from(organizationMembers)
    .innerJoin(organizations, eq(organizationMembers.organizationId, organizations.id))
    .where(and(eq(organizationMembers.userId, userId), eq(organizationMembers.isActive, true), eq(organizations.status, "active")))
    .limit(1))[0];
  return member?.organizationId;
}

const userFields = { id: users.id, nickname: users.nickname, phone: users.phone, avatarUrl: users.avatarUrl, isGuest: users.isGuest, wechatOpenId: users.wechatOpenId };
const orgFields = { id: organizations.id, name: organizations.name, code: organizations.code, type: organizations.type };
type SessionUser = { id: string; nickname: string | null; phone: string | null; avatarUrl: string | null; isGuest: boolean; wechatOpenId: string | null };
type SessionOrganization = { id: string; name: string; code: string; type: string };

async function toPublicSession(row: typeof authSessions.$inferSelect, user: SessionUser | null | undefined, joinedOrg: SessionOrganization | null | undefined): Promise<PublicAuthSession> {
  if(!user) throw new Error("USER_NOT_FOUND");
  const db=getDb();
  let orgId = row.organizationId;
  if (!orgId && row.role === "partner") {
    orgId = (await resolvePartnerOrganizationId(user.id)) ?? null;
  }
  const org=joinedOrg || (orgId ? (await db.select(orgFields).from(organizations).where(eq(organizations.id,orgId)).limit(1))[0] : undefined);
  return {
    sessionId:row.id, role:row.role as WeChatRole, userId:user.id, displayName:user.nickname||"WeChat User",
    phone:user.phone||undefined, avatarUrl:user.avatarUrl||undefined, organizationId:org?.id, organizationName:org?.name,
    organizationCode:org?.code, organizationType:org?.type, authMethod:user.isGuest?"guest":(row.role==="admin"||row.role==="driver"||row.role==="support_agent"?"internal":((row.role==="customer"||row.role==="partner")&&user.wechatOpenId?"wechat":(row.role==="customer"||row.role==="partner")&&user.phone?"otp":"qr")),
    accessExpiresAt:row.accessExpiresAt.toISOString(), refreshExpiresAt:row.refreshExpiresAt.toISOString(),
  };
}

async function publicSession(row: typeof authSessions.$inferSelect): Promise<PublicAuthSession> {
  const db=getDb();
  const [userRows, orgRows] = await Promise.all([
    db.select(userFields).from(users).where(eq(users.id,row.userId)).limit(1),
    row.organizationId ? db.select(orgFields).from(organizations).where(eq(organizations.id,row.organizationId)).limit(1) : Promise.resolve([]),
  ]);
  return toPublicSession(row, userRows[0], orgRows[0]);
}

export class SessionService {
  async issue(input: IssueInput) {
    const db=getDb(); const accessToken=token(); const refreshToken=token(); const now=Date.now();
    let orgId = input.organizationId;
    if (!orgId && input.role === "partner") {
      orgId = await resolvePartnerOrganizationId(input.userId);
    }
    const [row]=await db.insert(authSessions).values({
      userId:input.userId, role:input.role, organizationId:orgId, accessTokenHash:hashAuthToken(accessToken),
      refreshTokenHash:hashAuthToken(refreshToken), deviceId:input.deviceId, deviceName:input.deviceName, status:"active",
      accessExpiresAt:new Date(now+ACCESS_TTL_MS), refreshExpiresAt:new Date(now+refreshDays[input.role]*DAY), lastSeenAt:new Date(),
    }).returning();
    return { accessToken, refreshToken, session:await publicSession(row) };
  }

  async authenticate(accessToken:string) {
    // Every authenticated request runs this, so load the session, its user and
    // its organization in one round trip instead of two sequential ones.
    const db=getDb(); const joined=(await db.select({session:authSessions,user:userFields,org:orgFields}).from(authSessions)
      .leftJoin(users,eq(users.id,authSessions.userId))
      .leftJoin(organizations,eq(organizations.id,authSessions.organizationId))
      .where(and(eq(authSessions.accessTokenHash,hashAuthToken(accessToken)),eq(authSessions.status,"active"))).limit(1))[0];
    const row=joined?.session;
    if(!row || row.accessExpiresAt.getTime()<=Date.now() || row.refreshExpiresAt.getTime()<=Date.now()) return null;
    // Keep validating expiry/revocation on every request, but do not write the
    // same session row for every background poll. This is activity, not expiry.
    const [session] = await Promise.all([
      toPublicSession(row,joined.user,joined.org),
      !row.lastSeenAt || Date.now() - row.lastSeenAt.getTime() >= 60_000
        ? db.update(authSessions).set({lastSeenAt:new Date(),updatedAt:new Date()}).where(eq(authSessions.id,row.id))
        : Promise.resolve(),
    ]);
    return session;
  }

  async refresh(refreshToken:string) {
    const db=getDb(); const row=(await db.select().from(authSessions).where(and(eq(authSessions.refreshTokenHash,hashAuthToken(refreshToken)),eq(authSessions.status,"active"))).limit(1))[0];
    if(!row || row.refreshExpiresAt.getTime()<=Date.now()) return null;
    const nextAccess=token(); const nextRefresh=token(); const now=Date.now();
    let orgId = row.organizationId;
    if (!orgId && row.role === "partner") {
      orgId = (await resolvePartnerOrganizationId(row.userId)) ?? null;
    }
    const [updated]=await db.update(authSessions).set({
      accessTokenHash:hashAuthToken(nextAccess), refreshTokenHash:hashAuthToken(nextRefresh), accessExpiresAt:new Date(now+ACCESS_TTL_MS),
      refreshExpiresAt:new Date(now+refreshDays[row.role as WeChatRole]*DAY), organizationId:orgId, lastSeenAt:new Date(), updatedAt:new Date(),
    }).where(and(
      eq(authSessions.id,row.id),
      eq(authSessions.status,"active"),
      eq(authSessions.refreshTokenHash,hashAuthToken(refreshToken)),
    )).returning();
    if(!updated) return null;
    return {accessToken:nextAccess,refreshToken:nextRefresh,session:await publicSession(updated)};
  }

  async logout(refreshToken:string) {
    const db=getDb();
    await db.update(authSessions).set({status:"revoked",revokedAt:new Date(),updatedAt:new Date()}).where(eq(authSessions.refreshTokenHash,hashAuthToken(refreshToken)));
  }

  async logoutAll(userId:string) {
    const db=getDb(); await db.update(authSessions).set({status:"revoked",revokedAt:new Date(),updatedAt:new Date()}).where(and(eq(authSessions.userId,userId),eq(authSessions.status,"active")));
  }

  async listDevices(userId:string,currentSessionId?:string) {
    const db=getDb(); const rows=await db.select().from(authSessions).where(and(eq(authSessions.userId,userId),eq(authSessions.status,"active")));
    return rows.filter(x=>x.refreshExpiresAt.getTime()>Date.now()).map(x=>({sessionId:x.id,role:x.role,deviceId:x.deviceId||undefined,deviceName:x.deviceName||undefined,lastSeenAt:x.lastSeenAt.toISOString(),createdAt:x.createdAt.toISOString(),refreshExpiresAt:x.refreshExpiresAt.toISOString(),isCurrent:currentSessionId===x.id}));
  }

  async revokeDevice(userId:string,sessionId:string) {
    const db=getDb();
    const row=(await db.select().from(authSessions).where(and(eq(authSessions.id,sessionId),eq(authSessions.userId,userId),eq(authSessions.status,"active"))).limit(1))[0];
    if(!row) return {revoked:false as const,reason:"SESSION_NOT_FOUND" as const};
    await db.update(authSessions).set({status:"revoked",revokedAt:new Date(),updatedAt:new Date()}).where(and(eq(authSessions.id,sessionId),eq(authSessions.userId,userId)));
    return {revoked:true as const,sessionId};
  }

  async switchOrganization(accessToken:string, targetOrganizationId:string) {
    const db = getDb();
    const tokenHash = hashAuthToken(accessToken);
    const row = (await db.select().from(authSessions).where(and(eq(authSessions.accessTokenHash, tokenHash), eq(authSessions.status, "active"))).limit(1))[0];
    if (!row || row.refreshExpiresAt.getTime() <= Date.now()) return null;

    if (row.role === "partner") {
      const membership = (await db.select().from(organizationMembers).where(and(
        eq(organizationMembers.organizationId, targetOrganizationId),
        eq(organizationMembers.userId, row.userId),
        eq(organizationMembers.isActive, true)
      )).limit(1))[0];
      if (!membership) throw new Error("ORGANIZATION_ACCESS_DENIED");
    }

    const [updated] = await db.update(authSessions).set({
      organizationId: targetOrganizationId,
      lastSeenAt: new Date(),
      updatedAt: new Date(),
    }).where(eq(authSessions.id, row.id)).returning();

    if (!updated) return null;
    return publicSession(updated);
  }
}
export const sessionService=new SessionService();
