import type { NextRequest } from "next/server";
import { authHeaders, backendUrl, forwardJson } from "../proxy";

export const dynamic = "force-dynamic";

// POST multipart { file, width, height } → id ảnh để gửi kèm tin kế tiếp.
export async function POST(request: NextRequest) {
  const response = await fetch(`${backendUrl()}/api/support-chat/attachments`, {
    method: "POST",
    headers: authHeaders(request, request.headers.get("content-type")),
    body: await request.arrayBuffer(),
    cache: "no-store",
  });
  return forwardJson(response);
}
