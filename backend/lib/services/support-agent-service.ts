import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { adminSupportPushSubscriptions, authSessions, userRoles, users } from "@/db/schema";
import { customerPinService } from "@/lib/services/customer-pin-service";
import { operationsAuditService } from "@/lib/services/operations-audit-service";
import { sessionService } from "@/lib/services/session-service";

// Support agents: ZhaoXi accounts an admin promotes so they can answer the "Hỗ trợ ZhaoXi" chat
// with their own name. The grant is a `user_roles` row (role `support_agent`); revoking sets it
// inactive (history kept) and ends the account's agent sessions at once.
//
// Agents sign in on the admin web with their own account (phone or username + the 6-digit PIN
// they set in the ZhaoXi app) and get a session of role `support_agent`, which only the support
// chat desk API (/api/admin-support-chat) accepts.

export const SUPPORT_AGENT_ROLE = "support_agent";
/** Roles that can work the support inbox. */
export const SUPPORT_STAFF_ROLES = ["admin", SUPPORT_AGENT_ROLE] as const;

export class SupportAgentError extends Error {
  constructor(public code: string, public status = 422) {
    super(code);
  }
}

type UserRow = { id: string; nickname: string | null; username: string | null; email: string | null; phone: string | null; avatarUrl: string | null };
const userColumns = { id: users.id, nickname: users.nickname, username: users.username, email: users.email, phone: users.phone, avatarUrl: users.avatarUrl };

function person(u: UserRow) {
  return { id: u.id, name: u.nickname || u.username || u.phone || u.email || u.id, phone: u.phone, email: u.email, username: u.username, avatarUrl: u.avatarUrl };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** "0961 499 943", "+84 961…", "84961…" → "+84961499943"; other input is returned trimmed. */
export function normalizeAgentLogin(value: unknown) {
  const raw = String(value || "").trim();
  const digits = raw.replace(/[\s().-]/g, "");
  if (/^0\d{9,10}$/.test(digits)) return { phone: `+84${digits.slice(1)}` };
  if (/^84\d{9,10}$/.test(digits)) return { phone: `+${digits}` };
  if (/^\+[1-9]\d{7,14}$/.test(digits)) return { phone: digits };
  return { username: raw };
}

export class SupportAgentService {
  /** Whether the account currently holds an active role (checked on every support desk request). */
  async hasActiveRole(userId: string, role: string) {
    const [row] = await getDb().select({ userId: userRoles.userId }).from(userRoles)
      .where(and(eq(userRoles.userId, userId), eq(userRoles.role, role), eq(userRoles.isActive, true))).limit(1);
    return Boolean(row);
  }

  async list() {
    const db = getDb();
    const rows = await db.select({ ...userColumns, since: userRoles.createdAt }).from(userRoles)
      .innerJoin(users, eq(users.id, userRoles.userId))
      .where(and(eq(userRoles.role, SUPPORT_AGENT_ROLE), eq(userRoles.isActive, true)))
      .orderBy(asc(users.nickname));
    return rows.map((r) => ({ ...person(r), since: r.since.toISOString() }));
  }

  /** Accounts matching a phone, email, username or name (guests and disabled accounts excluded). */
  async search(query: unknown) {
    const q = String(query || "").trim().slice(0, 80);
    if (q.length < 2) return [];
    const db = getDb();
    const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const digits = q.replace(/\D/g, "");
    // Phones are stored as +84…; "0961 499" should still find them.
    const phoneLike = digits.length >= 3 ? `%${digits.replace(/^0/, "")}%` : null;
    const found = await db.select(userColumns).from(users).where(and(
      eq(users.isGuest, false),
      eq(users.status, "active"),
      or(
        sql`${users.nickname} ilike ${like}`,
        sql`${users.username} ilike ${like}`,
        sql`${users.email} ilike ${like}`,
        phoneLike ? sql`regexp_replace(coalesce(${users.phone}, ''), '\\D', '', 'g') like ${phoneLike}` : sql`false`,
        UUID.test(q) ? eq(users.id, q) : sql`false`,
      ),
    )).orderBy(asc(users.nickname)).limit(20);
    if (!found.length) return [];
    const roles = await db.select({ userId: userRoles.userId, role: userRoles.role }).from(userRoles)
      .where(and(inArray(userRoles.userId, found.map((u) => u.id)), eq(userRoles.isActive, true)));
    return found.map((u) => {
      const held = roles.filter((r) => r.userId === u.id).map((r) => r.role);
      return { ...person(u), isAgent: held.includes(SUPPORT_AGENT_ROLE), isAdmin: held.includes("admin") };
    });
  }

  async grant(actorUserId: string, userIdValue: unknown) {
    const userId = String(userIdValue || "");
    if (!UUID.test(userId)) throw new SupportAgentError("USER_NOT_FOUND", 404);
    const db = getDb();
    const [user] = await db.select({ ...userColumns, isGuest: users.isGuest, status: users.status }).from(users).where(eq(users.id, userId)).limit(1);
    if (!user) throw new SupportAgentError("USER_NOT_FOUND", 404);
    if (user.isGuest) throw new SupportAgentError("GUEST_CANNOT_BE_AGENT");
    if (user.status !== "active") throw new SupportAgentError("ACCOUNT_DISABLED");
    const wasActive = await this.hasActiveRole(userId, SUPPORT_AGENT_ROLE);
    if (!wasActive) {
      // Re-promoting an earlier agent reactivates the row; `created_at` then marks the new grant.
      await db.insert(userRoles).values({ userId, role: SUPPORT_AGENT_ROLE, isActive: true })
        .onConflictDoUpdate({ target: [userRoles.userId, userRoles.role], set: { isActive: true, createdAt: new Date() } });
      await operationsAuditService.log({
        actorUserId, area: "support-agents", action: "support-agent.grant", targetType: "user", targetId: userId,
        beforeState: { role: SUPPORT_AGENT_ROLE, active: false }, afterState: { role: SUPPORT_AGENT_ROLE, active: true },
        metadata: { name: person(user).name },
      });
    }
    return { agent: person(user), changed: !wasActive };
  }

  async revoke(actorUserId: string, userIdValue: unknown) {
    const userId = String(userIdValue || "");
    if (!UUID.test(userId)) throw new SupportAgentError("USER_NOT_FOUND", 404);
    const db = getDb();
    const changed = await db.update(userRoles).set({ isActive: false })
      .where(and(eq(userRoles.userId, userId), eq(userRoles.role, SUPPORT_AGENT_ROLE), eq(userRoles.isActive, true)))
      .returning({ userId: userRoles.userId });
    // End agent sessions now (the desk API also re-checks the role on every request).
    const ended = await db.update(authSessions).set({ status: "revoked", revokedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(authSessions.userId, userId), eq(authSessions.role, SUPPORT_AGENT_ROLE), eq(authSessions.status, "active")))
      .returning({ id: authSessions.id });
    // No more new-message pushes in that person's browser, unless they are also an admin.
    if (!(await this.hasActiveRole(userId, "admin"))) {
      await db.delete(adminSupportPushSubscriptions).where(eq(adminSupportPushSubscriptions.userId, userId));
    }
    if (changed.length) {
      const [user] = await db.select(userColumns).from(users).where(eq(users.id, userId)).limit(1);
      await operationsAuditService.log({
        actorUserId, area: "support-agents", action: "support-agent.revoke", targetType: "user", targetId: userId,
        beforeState: { role: SUPPORT_AGENT_ROLE, active: true }, afterState: { role: SUPPORT_AGENT_ROLE, active: false },
        metadata: { name: user ? person(user).name : userId, sessionsEnded: ended.length },
      });
    }
    return { changed: changed.length > 0, sessionsEnded: ended.length };
  }

  /**
   * Admin web sign-in for agents: phone/username + app PIN. The PIN is checked first (with its
   * lockout), so a wrong PIN never reveals whether the account is an agent.
   */
  async login(input: Record<string, unknown>) {
    const login = normalizeAgentLogin(input.login ?? input.phone ?? input.username);
    const user = await customerPinService.verify({ ...login, pin: input.pin });
    if (!(await this.hasActiveRole(user.id, SUPPORT_AGENT_ROLE))) throw new SupportAgentError("SUPPORT_AGENT_REQUIRED", 403);
    return sessionService.issue({
      userId: user.id,
      role: SUPPORT_AGENT_ROLE,
      deviceId: typeof input.deviceId === "string" ? input.deviceId.slice(0, 180) : undefined,
      deviceName: typeof input.deviceName === "string" ? input.deviceName.slice(0, 180) : undefined,
    });
  }
}

export const supportAgentService = new SupportAgentService();
