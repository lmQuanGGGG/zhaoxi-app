import type { NextRequest } from "next/server";
import { forward } from "../_proxy";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, { params }: { params: Promise<{ organizationId: string }> }) {
  const { organizationId } = await params;
  return forward(request, `/api/admin-partner-statements/${encodeURIComponent(organizationId)}`);
}
