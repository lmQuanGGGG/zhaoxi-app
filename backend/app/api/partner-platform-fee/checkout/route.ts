import { failure, success } from "@/lib/core/api-response";
import { platformFeePayosState, startPlatformFeePayos } from "@/lib/payments/payos";
import { mayManageOrganization, requireSession } from "@/lib/security/route-authorization";
import { PlatformFeeError } from "@/lib/services/platform-fee-service";

export const dynamic = "force-dynamic";

/*
 * The store's platform fee paid by PayOS VietQR (purpose "store_platform_fee", see
 * lib/payments/payos/purposes/store-platform-fee.ts). The Partner web/app draws `checkout.qrDataUrl`
 * itself and polls GET until `fee.status` is "paid"; the PayOS webhook records the payment.
 *   GET  ?organizationId=…   fee + current QR (asks PayOS about an open QR, throttled)
 *   POST { organizationId }  fee + QR, creating the QR when none is open
 * PayOS keys missing → 503 PLATFORM_FEE_PAYMENT_NOT_READY (the apps then say "contact ZhaoXi").
 */

const PAYOS_ERRORS: Record<string, [number, string]> = {
  PAYOS_NOT_CONFIGURED: [503, "PLATFORM_FEE_PAYMENT_NOT_READY"],
  PAYOS_LINK_IN_PROGRESS: [409, "PAYOS_LINK_IN_PROGRESS"],
};

async function store(request: Request, organizationId: string | null | undefined): Promise<{ organizationId: string; response?: undefined } | { organizationId?: undefined; response: Response }> {
  const gate = await requireSession(request, ["partner"]);
  if (!gate.ok) return { response: gate.response };
  const id = String(organizationId || gate.session.organizationId || "").trim();
  if (!id || !(await mayManageOrganization(gate.session, id))) return { response: failure("Store not found.", 404, undefined, "ORGANIZATION_NOT_FOUND") };
  return { organizationId: id };
}

function failed(error: unknown) {
  if (error instanceof PlatformFeeError) return failure(error.code, error.status, undefined, error.code);
  const code = error instanceof Error ? error.message : "";
  const known = PAYOS_ERRORS[code];
  if (known) return failure(known[1], known[0], undefined, known[1]);
  console.error("[payos] platform fee checkout failed", error);
  return failure("Could not create the payment QR.", 502, undefined, "PLATFORM_FEE_PAYOS_FAILED");
}

export async function GET(request: Request) {
  const target = await store(request, new URL(request.url).searchParams.get("organizationId"));
  if (target.response) return target.response;
  try {
    return success(await platformFeePayosState(target.organizationId), { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return failed(error);
  }
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { organizationId?: string };
  const target = await store(request, body.organizationId);
  if (target.response) return target.response;
  try {
    return success(await startPlatformFeePayos(target.organizationId), { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return failed(error);
  }
}
