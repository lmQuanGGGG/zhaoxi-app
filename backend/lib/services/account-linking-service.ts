import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { authIdentities, authSessions, trustedDeviceIdentities, userRoles, users } from "@/db/schema";
import { normalizeLocale } from "@/lib/locale";
import type { GoogleIdentityClaims } from "@/lib/services/google-id-token";
import { sessionService, type PublicAuthSession } from "@/lib/services/session-service";
import { trustedDeviceService } from "@/lib/services/trusted-device-service";

/**
 * One place decides which ZhaoXi user a verified identity belongs to, for both
 * phone OTP and Google:
 *
 *   - a verified phone (users.phone_verified_at) or a Google subject id is one user;
 *   - a Google email Google vouched for joins the user who already proved that email;
 *   - a guest who signs in keeps everything: if the identity is new the guest becomes the
 *     account, otherwise the guest's orders and other rows move to the existing account;
 *   - a signed-in user adds the identity to their own account, unless it already belongs
 *     to another account (no silent merge of two real accounts).
 *
 * users.phone without phone_verified_at is a delivery number typed into the profile: it
 * never signs anyone in, so a typo cannot hand one person's account to another.
 */

export type VerifiedIdentity =
  | { kind: "phone"; phone: string }
  | { kind: "google"; claims: GoogleIdentityClaims };

export type SignInInput = {
  session: PublicAuthSession | null;
  identity: VerifiedIdentity;
  role?: unknown;
  locale?: unknown;
  deviceId?: unknown;
  deviceName?: unknown;
};

export class AccountLinkError extends Error {
  constructor(public readonly code: string, public readonly status: number, message: string) {
    super(message);
  }
}

type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
type UserRow = typeof users.$inferSelect;

const DEFAULT_NAMES = new Set(["", "ZhaoXi Guest", "Người dùng ZhaoXi", "WeChat User", "ZhaoXi Partner"]);
const TRUSTED_DEVICE_DAYS = 180;
/** Rows that must not follow a guest into the account it signs in to. */
const MERGE_SKIP_TABLES = new Set(["users", "auth_sessions", "auth_otp_challenges"]);

function isDefaultName(name: string | null | undefined) {
  const value = String(name || "").trim();
  return DEFAULT_NAMES.has(value) || value.includes("Guest");
}

function pgErrorCode(error: unknown): string {
  const e = error as { code?: unknown; cause?: { code?: unknown } } | null;
  return String(e?.code || e?.cause?.code || "");
}

function lockKey(identity: VerifiedIdentity) {
  return identity.kind === "phone" ? `phone:${identity.phone}` : `google:${identity.claims.sub}`;
}

async function findTarget(tx: Tx, identity: VerifiedIdentity): Promise<UserRow | null> {
  if (identity.kind === "phone") {
    const [row] = await tx.select().from(users).where(and(
      eq(users.phone, identity.phone),
      isNotNull(users.phoneVerifiedAt),
      eq(users.isGuest, false),
      isNull(users.mergedIntoUserId),
    )).limit(1);
    return row ?? null;
  }

  const [linked] = await tx.select({ user: users }).from(authIdentities)
    .innerJoin(users, eq(users.id, authIdentities.userId))
    .where(and(eq(authIdentities.provider, "google"), eq(authIdentities.subject, identity.claims.sub)))
    .limit(1);
  if (linked) {
    if (!linked.user.mergedIntoUserId) return linked.user;
    const [merged] = await tx.select().from(users).where(eq(users.id, linked.user.mergedIntoUserId)).limit(1);
    return merged ?? null;
  }

  const email = identity.claims.emailVerified ? identity.claims.email : undefined;
  if (!email) return null;
  const [byEmail] = await tx.select().from(users).where(and(
    sql`lower(${users.email}) = ${email}`,
    isNotNull(users.emailVerifiedAt),
    eq(users.isGuest, false),
    isNull(users.mergedIntoUserId),
  )).limit(1);
  return byEmail ?? null;
}

/** Writes the verified identity onto a user; `promote` turns a guest into a real account. */
async function applyIdentity(tx: Tx, user: UserRow, identity: VerifiedIdentity, promote: boolean) {
  const now = new Date();
  const values: Partial<typeof users.$inferInsert> = { updatedAt: now };
  if (promote) {
    values.isGuest = false;
    values.guestExpiresAt = null;
    values.profileCompletedAt = user.profileCompletedAt ?? now;
  }
  if (identity.kind === "phone") {
    values.phone = identity.phone;
    values.phoneVerifiedAt = now;
  } else {
    const { claims } = identity;
    if (claims.emailVerified && claims.email && (!user.email || user.email.toLowerCase() === claims.email)) {
      values.email = claims.email;
      values.emailVerifiedAt = user.emailVerifiedAt ?? now;
    }
    if (claims.name && isDefaultName(user.nickname)) values.nickname = claims.name;
    if (claims.picture && !user.avatarUrl) values.avatarUrl = claims.picture;
  }
  await tx.update(users).set(values).where(eq(users.id, user.id));
  if (promote) {
    await tx.update(trustedDeviceIdentities)
      .set({ expiresAt: new Date(Date.now() + TRUSTED_DEVICE_DAYS * 24 * 60 * 60 * 1000), updatedAt: now })
      .where(and(eq(trustedDeviceIdentities.userId, user.id), eq(trustedDeviceIdentities.status, "active")));
  }
}

async function recordGoogleIdentity(tx: Tx, userId: string, claims: GoogleIdentityClaims) {
  await tx.insert(authIdentities).values({
    userId,
    provider: "google",
    subject: claims.sub,
    email: claims.email,
    emailVerified: claims.emailVerified,
    displayName: claims.name,
    avatarUrl: claims.picture,
  }).onConflictDoUpdate({
    target: [authIdentities.provider, authIdentities.subject],
    set: {
      email: claims.email,
      emailVerified: claims.emailVerified,
      displayName: claims.name,
      avatarUrl: claims.picture,
      lastLoginAt: new Date(),
    },
  });
}

/**
 * Moves every row that points at the guest (orders, addresses, messages, trusted
 * devices…) to the target account. Found from the foreign keys to users, so tables
 * added later follow without changes here. A row that would break a unique rule on
 * the target (the target already has one) stays with the guest.
 */
export async function mergeGuestInto(tx: Tx, guestId: string, targetId: string) {
  const refs = (await tx.execute(sql`
    select format('%I.%I', n.nspname, cl.relname) as tbl, cl.relname as name, quote_ident(a.attname) as col
    from pg_constraint c
    join pg_class cl on cl.oid = c.conrelid
    join pg_namespace n on n.oid = cl.relnamespace
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and c.confrelid = 'users'::regclass and cardinality(c.conkey) = 1
    order by 1, 3`)) as unknown as Array<{ tbl: string; name: string; col: string }>;

  let moved = 0;
  let kept = 0;
  for (const ref of refs) {
    if (MERGE_SKIP_TABLES.has(ref.name)) continue;
    const table = sql.raw(ref.tbl);
    const column = sql.raw(ref.col);
    // Nested transactions are savepoints: a unique clash undoes only that statement.
    // (Raw SAVEPOINT statements are not enough: postgres-js rethrows the caught error at COMMIT.)
    try {
      const result = await tx.transaction(async (savepoint) =>
        (await savepoint.execute(sql`update ${table} set ${column} = ${targetId} where ${column} = ${guestId}`)) as unknown as { count?: number });
      moved += Number(result.count || 0);
      continue;
    } catch (error) {
      if (!["23505", "23P01"].includes(pgErrorCode(error))) throw error;
    }
    const rows = (await tx.execute(sql`select ctid::text as ctid from ${table} where ${column} = ${guestId}`)) as unknown as Array<{ ctid: string }>;
    for (const row of rows) {
      try {
        await tx.transaction(async (savepoint) => {
          await savepoint.execute(sql`update ${table} set ${column} = ${targetId} where ctid = ${row.ctid}::tid`);
        });
        moved += 1;
      } catch (error) {
        if (!["23505", "23P01"].includes(pgErrorCode(error))) throw error;
        kept += 1;
      }
    }
  }

  const now = new Date();
  await tx.update(users).set({ mergedIntoUserId: targetId, status: "disabled", guestExpiresAt: now, updatedAt: now })
    .where(eq(users.id, guestId));
  await tx.update(authSessions).set({ status: "revoked", revokedAt: now, updatedAt: now })
    .where(and(eq(authSessions.userId, guestId), eq(authSessions.status, "active")));
  return { moved, kept };
}

export class AccountLinkingService {
  async signIn(input: SignInInput) {
    const sessionUsable = input.session && (input.session.role === "customer" || input.session.role === "partner");
    const session = sessionUsable ? input.session : null;
    const role: "customer" | "partner" =
      input.role === "partner" || input.role === "customer" ? input.role : session?.role === "partner" ? "partner" : "customer";
    const db = getDb();

    const outcome = await db.transaction(async (tx) => {
      // Two requests for the same phone or Google account wait for each other, so
      // they cannot both create a user.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${lockKey(input.identity)}))`);
      const target = await findTarget(tx, input.identity);
      if (target && target.status !== "active") {
        throw new AccountLinkError("ACCOUNT_DISABLED", 403, "This account is disabled.");
      }
      const [current] = session
        ? await tx.select().from(users).where(eq(users.id, session.userId)).limit(1)
        : [];

      if (current && !current.isGuest) {
        if (target && target.id !== current.id) {
          throw new AccountLinkError(
            "IDENTITY_IN_USE",
            409,
            input.identity.kind === "phone"
              ? "This phone number already belongs to another ZhaoXi account."
              : "This Google account already belongs to another ZhaoXi account.",
          );
        }
        await applyIdentity(tx, current, input.identity, false);
        if (input.identity.kind === "google") await recordGoogleIdentity(tx, current.id, input.identity.claims);
        return { userId: current.id, isNewUser: false, linked: !target, mergedGuest: false, guestId: null as string | null };
      }

      if (current && current.isGuest) {
        if (target) {
          await mergeGuestInto(tx, current.id, target.id);
          if (input.identity.kind === "google") {
            await applyIdentity(tx, target, input.identity, false);
            await recordGoogleIdentity(tx, target.id, input.identity.claims);
          }
          return { userId: target.id, isNewUser: false, linked: false, mergedGuest: true, guestId: current.id };
        }
        await applyIdentity(tx, current, input.identity, true);
        if (input.identity.kind === "google") await recordGoogleIdentity(tx, current.id, input.identity.claims);
        return { userId: current.id, isNewUser: true, linked: false, mergedGuest: false, guestId: null };
      }

      if (target) {
        if (input.identity.kind === "google") {
          await applyIdentity(tx, target, input.identity, false);
          await recordGoogleIdentity(tx, target.id, input.identity.claims);
        }
        return { userId: target.id, isNewUser: false, linked: false, mergedGuest: false, guestId: null };
      }

      const claims = input.identity.kind === "google" ? input.identity.claims : null;
      const now = new Date();
      const [created] = await tx.insert(users).values({
        nickname: claims?.name || "Người dùng ZhaoXi",
        avatarUrl: claims?.picture,
        phone: input.identity.kind === "phone" ? input.identity.phone : null,
        phoneVerifiedAt: input.identity.kind === "phone" ? now : null,
        email: claims?.emailVerified ? claims.email : null,
        emailVerifiedAt: claims?.emailVerified ? now : null,
        preferredLocale: normalizeLocale(String(input.locale || claims?.locale || "vi-VN")),
        isGuest: false,
        status: "active",
        profileCompletedAt: now,
      }).returning();
      if (claims) await recordGoogleIdentity(tx, created.id, claims);
      return { userId: created.id, isNewUser: true, linked: false, mergedGuest: false, guestId: null };
    });

    await db.insert(userRoles).values({ userId: outcome.userId, role, isActive: true }).onConflictDoNothing();
    if (session && !outcome.mergedGuest) await sessionService.revokeDevice(session.userId, session.sessionId);

    const deviceId = typeof input.deviceId === "string" && input.deviceId ? input.deviceId.slice(0, 128) : undefined;
    const deviceName = typeof input.deviceName === "string" && input.deviceName ? input.deviceName.slice(0, 180) : undefined;
    const issued = await sessionService.issue({ userId: outcome.userId, role, deviceId, deviceName });
    // Remember this device for the account (the same as the existing OTP flow) unless a
    // guest's trusted device already moved to it or became it.
    const trustedDeviceToken = session ? undefined : (await trustedDeviceService.createForUser(outcome.userId)).raw;
    const [user] = await db.select({ nickname: users.nickname }).from(users).where(eq(users.id, outcome.userId)).limit(1);

    return {
      ...issued,
      trustedDeviceToken,
      identityUpgraded: true,
      isNewUser: outcome.isNewUser,
      linked: outcome.linked,
      mergedGuest: outcome.mergedGuest,
      needsProfileCompletion: isDefaultName(user?.nickname),
    };
  }
}

export const accountLinkingService = new AccountLinkingService();

