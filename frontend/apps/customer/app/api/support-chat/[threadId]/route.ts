import type { NextRequest } from "next/server";
import { authHeaders, backendUrl, forwardJson } from "../proxy";

export const dynamic = "force-dynamic";

// POST { message, attachmentIds, clientMessageId } → tin đã lưu. Web chỉ dùng cho tin chỉ có ảnh
// (xem support-api.ts); đọc và gửi chữ đi qua /api/customer-messages/support:<id>.
export async function POST(request: NextRequest, { params }: { params: Promise<{ threadId: string }> }) {
  const { threadId } = await params;
  const response = await fetch(`${backendUrl()}/api/support-chat/${encodeURIComponent(threadId)}`, {
    method: "POST",
    headers: authHeaders(request, "application/json"),
    body: await request.text(),
    cache: "no-store",
  });
  return forwardJson(response);
}
