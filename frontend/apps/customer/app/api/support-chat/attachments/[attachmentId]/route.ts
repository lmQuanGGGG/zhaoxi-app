import type { NextRequest } from "next/server";
import { authHeaders, backendUrl } from "../../proxy";

export const dynamic = "force-dynamic";

// GET → bytes ảnh; backend chỉ trả cho chủ thread nên phải đi kèm phiên của khách.
export async function GET(request: NextRequest, { params }: { params: Promise<{ attachmentId: string }> }) {
  const { attachmentId } = await params;
  const response = await fetch(`${backendUrl()}/api/support-chat/attachments/${encodeURIComponent(attachmentId)}`, { headers: authHeaders(request), cache: "no-store" });
  if (!response.ok) return new Response(null, { status: response.status, headers: { "cache-control": "no-store" } });
  return new Response(response.body, {
    headers: {
      "content-type": response.headers.get("content-type") || "image/jpeg",
      "cache-control": "private, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
    },
  });
}
