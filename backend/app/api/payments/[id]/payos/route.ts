import { failure, success } from "@/lib/core/api-response";
import { cancelOrderPayos, orderPayosState, startOrderPayosCheckout } from "@/lib/payments/payos";
import { mayAccessPayment, requireSession } from "@/lib/security/route-authorization";

export const dynamic = "force-dynamic";

// PayOS QR of one order payment (method "payos_qr").
//   POST   → the QR to pay (created at PayOS the first time, then reused until it expires)
//   GET    → current state; while the QR is open this also asks PayOS (throttled), so the app
//            sees the payment even if a webhook is late. Poll every few seconds.
//   DELETE → the customer cancels: the QR, the payment and the order are cancelled.

type Context = { params: Promise<{ id: string }> };

function errorStatus(code: string) {
  if (code === "PAYMENT_NOT_FOUND" || code === "REQUEST_NOT_FOUND") return 404;
  if (code === "PAYOS_NOT_CONFIGURED") return 503;
  if (code === "PAYOS_LINK_IN_PROGRESS") return 409;
  if (["PAYMENT_METHOD_NOT_PAYOS", "PAYOS_VND_REQUIRED", "PAYOS_AMOUNT_INVALID"].includes(code)) return 422;
  if (["ORDER_CLOSED", "PAYMENT_EXPIRED", "PAYMENT_NOT_CANCELLABLE", "PAYMENT_ALREADY_PAID"].includes(code)) return 409;
  return 502;
}

type Guard = { ok: false; response: Response } | { ok: true; id: string; userId: string };

async function guard(request: Request, context: Context, roles?: Array<"customer" | "partner" | "admin">): Promise<Guard> {
  const gate = await requireSession(request, roles);
  if (!gate.ok) return { ok: false, response: gate.response };
  const { id } = await context.params;
  const access = await mayAccessPayment(gate.session, id);
  if (!access.exists || !access.allowed) return { ok: false, response: failure("Payment not found.", 404, undefined, "PAYMENT_NOT_FOUND") };
  return { ok: true, id, userId: gate.session.userId };
}

function fail(error: unknown) {
  const code = error instanceof Error ? error.message : "PAYOS_FAILED";
  const status = errorStatus(code);
  if (status >= 500) console.error("[payos] order payment request failed", error);
  return failure(code, status, undefined, code);
}

export async function GET(request: Request, context: Context) {
  const checked = await guard(request, context);
  if (!checked.ok) return checked.response;
  try { return success(await orderPayosState(checked.id)); } catch (error) { return fail(error); }
}

export async function POST(request: Request, context: Context) {
  const checked = await guard(request, context, ["customer", "admin"]);
  if (!checked.ok) return checked.response;
  try { return success(await startOrderPayosCheckout(checked.id)); } catch (error) { return fail(error); }
}

export async function DELETE(request: Request, context: Context) {
  const checked = await guard(request, context, ["customer"]);
  if (!checked.ok) return checked.response;
  try { return success(await cancelOrderPayos(checked.id, checked.userId)); } catch (error) { return fail(error); }
}
