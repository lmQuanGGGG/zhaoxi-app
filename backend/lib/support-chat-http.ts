import { authenticatedSession } from "@/lib/auth-request";
import { failure } from "@/lib/core/api-response";
import { SUPPORT_AGENT_ROLE, supportAgentService } from "@/lib/services/support-agent-service";
import { MAX_SUPPORT_ATTACHMENT_BYTES, SupportChatError, supportChatErrorResponse, type SupportUpload } from "@/lib/services/support-chat-service";

// Shared HTTP plumbing of the support chat routes (/api/support-chat for customers,
// /api/admin-support-chat for staff).

/**
 * `customer`: the app user. `admin`: admin sessions only (desk settings). `staff`: the support desk —
 * admins, and promoted support agents whose role is still active (re-checked on every request,
 * so a demoted agent loses access at once even with a live token).
 */
export async function sessionWithRole(request: Request, role: "customer" | "admin" | "staff") {
  const session = await authenticatedSession(request);
  if (!session) return { session: null, response: failure("Sign in required.", 401, undefined, "AUTH_REQUIRED") };
  if (role === "staff") {
    if (session.role === "admin") return { session, response: null };
    if (session.role === SUPPORT_AGENT_ROLE && (await supportAgentService.hasActiveRole(session.userId, SUPPORT_AGENT_ROLE))) return { session, response: null };
    return { session: null, response: failure("Support staff required.", 403, undefined, "SUPPORT_STAFF_REQUIRED") };
  }
  if (session.role !== role) return { session: null, response: failure(role === "admin" ? "Admin required." : "Customer required.", 403, undefined, role === "admin" ? "ADMIN_REQUIRED" : "CUSTOMER_REQUIRED") };
  return { session, response: null };
}

export function supportChatFailure(error: unknown, message = "Support chat request failed.") {
  const { status, code } = supportChatErrorResponse(error);
  return failure(message, status, undefined, code);
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  const body = await request.json().catch(() => null);
  return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
}

/**
 * A photo upload, either multipart `{ file, width?, height? }` (web, native app) or JSON
 * `{ base64, width?, height? }` (mini apps: `bridge.request` only sends JSON).
 */
export async function readSupportUpload(request: Request): Promise<SupportUpload> {
  const declared = Number(request.headers.get("content-length") || 0);
  // base64 is 4/3 of the bytes.
  if (declared > MAX_SUPPORT_ATTACHMENT_BYTES * 1.4 + 64 * 1024) throw new SupportChatError("IMAGE_TOO_LARGE", 413);
  const type = request.headers.get("content-type") || "";
  if (type.includes("multipart/form-data")) {
    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    if (!form || !(file instanceof Blob)) throw new SupportChatError("ATTACHMENT_REQUIRED");
    if (file.size > MAX_SUPPORT_ATTACHMENT_BYTES) throw new SupportChatError("IMAGE_TOO_LARGE", 413);
    return { bytes: new Uint8Array(await file.arrayBuffer()), width: form.get("width"), height: form.get("height") };
  }
  const body = await readJson(request);
  const base64 = String(body.base64 || "").replace(/^data:[^;]+;base64,/, "").replace(/\s/g, "");
  if (!base64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) throw new SupportChatError("ATTACHMENT_REQUIRED");
  const bytes = new Uint8Array(Buffer.from(base64, "base64"));
  if (bytes.length > MAX_SUPPORT_ATTACHMENT_BYTES) throw new SupportChatError("IMAGE_TOO_LARGE", 413);
  return { bytes, width: body.width, height: body.height };
}

export function photoResponse(photo: { mimeType: string; data: Buffer }) {
  return new Response(new Uint8Array(photo.data), {
    headers: {
      "content-type": photo.mimeType,
      "content-length": String(photo.data.length),
      "cache-control": "private, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
      "content-disposition": "inline",
    },
  });
}
