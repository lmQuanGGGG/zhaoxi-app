// "Tham gia nhóm hỗ trợ": community/support group links (Zalo group, Telegram group, others) that admins
// configure in web admin and customers see on the support home. Pure functions, no database: the settings
// service stores the normalized list in customer_support_settings.group_links (migration 0022).

export const GROUP_LINK_KINDS = ["zalo", "telegram", "other"] as const;
export type SupportGroupLinkKind = (typeof GROUP_LINK_KINDS)[number];

/** Stored form (admin sees all of them). */
export type SupportGroupLink = { id: string; kind: SupportGroupLinkKind; label: string; url: string; enabled: boolean; order: number };
/** What customers get: enabled links only, in display order. */
export type PublicSupportGroupLink = Pick<SupportGroupLink, "id" | "kind" | "label" | "url" | "order">;

export const MAX_GROUP_LINKS = 10;
export const MAX_GROUP_LINK_LABEL = 60;
const MAX_URL = 500;

/** Error codes: the admin web shows a message per code and highlights link `index`. */
export type GroupLinkErrorCode =
  | "GROUP_LINKS_INVALID"
  | "GROUP_LINKS_TOO_MANY"
  | "GROUP_LINK_KIND_INVALID"
  | "GROUP_LINK_LABEL_TOO_LONG"
  | "GROUP_LINK_URL_INVALID"
  | "GROUP_LINK_ZALO_URL_INVALID"
  | "GROUP_LINK_TELEGRAM_URL_INVALID";

export class GroupLinkError extends Error {
  constructor(public readonly code: GroupLinkErrorCode, public readonly index: number | null = null) {
    super(code);
  }
}

// zalo.me/g/<code>: Zalo's group invite links.
const ZALO_HOSTS = new Set(["zalo.me", "www.zalo.me"]);
const ZALO_GROUP_PATH = /^\/g\/[A-Za-z0-9_-]{4,64}\/?$/;
// t.me/+<invite>, t.me/joinchat/<invite> (old invite form) or t.me/<public group username>.
const TELEGRAM_HOSTS = new Set(["t.me"]);
const TELEGRAM_PATH = /^\/(?:\+[A-Za-z0-9_-]{5,64}|joinchat\/[A-Za-z0-9_-]{5,64}|[A-Za-z][A-Za-z0-9_]{3,31})\/?$/;

function parseHttps(value: unknown): URL | null {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw || raw.length > MAX_URL || /\s/.test(raw)) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  // A public host name: letters/digits/hyphens with at least one dot, not an IP address.
  const host = url.hostname.toLowerCase();
  if (!/^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)) return null;
  return url;
}

/**
 * Checks one link URL for its kind and returns the canonical form, or throws GroupLinkError.
 * https only; Zalo groups must be zalo.me/g/…, Telegram must be t.me/….
 */
export function normalizeGroupLinkUrl(kind: SupportGroupLinkKind, value: unknown, index: number | null = null): string {
  const url = parseHttps(value);
  if (kind === "zalo") {
    if (!url || !ZALO_HOSTS.has(url.hostname) || !ZALO_GROUP_PATH.test(url.pathname)) throw new GroupLinkError("GROUP_LINK_ZALO_URL_INVALID", index);
    return `https://zalo.me${url.pathname.replace(/\/$/, "")}`;
  }
  if (kind === "telegram") {
    if (!url || !TELEGRAM_HOSTS.has(url.hostname) || !TELEGRAM_PATH.test(url.pathname)) throw new GroupLinkError("GROUP_LINK_TELEGRAM_URL_INVALID", index);
    return `https://t.me${url.pathname.replace(/\/$/, "")}`;
  }
  if (!url) throw new GroupLinkError("GROUP_LINK_URL_INVALID", index);
  url.hash = "";
  return url.toString();
}

const isKind = (value: unknown): value is SupportGroupLinkKind => GROUP_LINK_KINDS.includes(value as SupportGroupLinkKind);
const cleanId = (value: unknown) => (typeof value === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(value) ? value : null);
const newId = () => `gl_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;

/**
 * Validates the list an admin saves and returns it normalized: trimmed labels, canonical URLs, unique ids,
 * `order` renumbered 0…n-1 following the given `order` (ties keep list position). Throws GroupLinkError.
 */
export function normalizeGroupLinks(input: unknown): SupportGroupLink[] {
  if (!Array.isArray(input)) throw new GroupLinkError("GROUP_LINKS_INVALID");
  if (input.length > MAX_GROUP_LINKS) throw new GroupLinkError("GROUP_LINKS_TOO_MANY");
  const seen = new Set<string>();
  const links = input.map((item, index) => {
    if (!item || typeof item !== "object") throw new GroupLinkError("GROUP_LINKS_INVALID", index);
    const raw = item as Record<string, unknown>;
    if (!isKind(raw.kind)) throw new GroupLinkError("GROUP_LINK_KIND_INVALID", index);
    const label = typeof raw.label === "string" ? raw.label.replace(/\s+/g, " ").trim() : "";
    if (label.length > MAX_GROUP_LINK_LABEL) throw new GroupLinkError("GROUP_LINK_LABEL_TOO_LONG", index);
    const url = normalizeGroupLinkUrl(raw.kind, raw.url, index);
    let id = cleanId(raw.id);
    if (!id || seen.has(id)) id = newId();
    seen.add(id);
    const order = Number(raw.order);
    return { link: { id, kind: raw.kind, label, url, enabled: raw.enabled !== false, order: 0 }, sort: Number.isFinite(order) ? order : index, index };
  });
  return links
    .sort((a, b) => a.sort - b.sort || a.index - b.index)
    .map(({ link }, order) => ({ ...link, order }));
}

/**
 * Reads what is stored without throwing: a row edited by hand or written by an older build loses only its
 * bad entries. Used on every read, so customers never get an unchecked URL.
 */
export function storedGroupLinks(value: unknown): SupportGroupLink[] {
  if (!Array.isArray(value)) return [];
  const valid = value.flatMap((item, index) => {
    try {
      return normalizeGroupLinks([item]).map((link) => ({ ...link, id: cleanId((item as Record<string, unknown>).id) || `gl_${index}`, order: Number((item as Record<string, unknown>).order) }));
    } catch {
      return [];
    }
  });
  return valid
    .map((link, index) => ({ link, sort: Number.isFinite(link.order) ? link.order : index, index }))
    .sort((a, b) => a.sort - b.sort || a.index - b.index)
    .slice(0, MAX_GROUP_LINKS)
    .map(({ link }, order) => ({ ...link, order }));
}

/** Customer view: enabled links only, in order. */
export function publicGroupLinks(value: unknown): PublicSupportGroupLink[] {
  return storedGroupLinks(value)
    .filter((link) => link.enabled)
    .map(({ id, kind, label, url, order }) => ({ id, kind, label, url, order }));
}
