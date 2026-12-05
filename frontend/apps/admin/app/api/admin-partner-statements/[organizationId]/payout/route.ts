import type { NextRequest } from "next/server";
import { forward } from "../../_proxy";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ organizationId: string }> };

export async function PUT(request: NextRequest, { params }: Context) {
  const { organizationId } = await params;
  return forward(request, `/api/admin-partner-statements/${encodeURIComponent(organizationId)}/payout`, "PUT");
}

export async function DELETE(request: NextRequest, { params }: Context) {
  const { organizationId } = await params;
  return forward(request, `/api/admin-partner-statements/${encodeURIComponent(organizationId)}/payout`, "DELETE");
}
