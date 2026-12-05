import { handlePayosWebhook } from "@/lib/payments/payos";

export const dynamic = "force-dynamic";

// The single PayOS webhook of ZhaoXi: https://<backend>/api/payos/webhook
// Every purpose (orders, store platform fees, ...) is dispatched from here by the link's purpose.
// 2xx tells PayOS the delivery is done; anything else makes PayOS retry it.
export async function POST(request: Request) {
  const rawBody = await request.text();
  try {
    const result = await handlePayosWebhook(rawBody);
    return Response.json({ success: true, ...result });
  } catch (error) {
    const code = error instanceof Error ? error.message : "PAYOS_WEBHOOK_FAILED";
    if (code === "PAYOS_WEBHOOK_SIGNATURE_INVALID" || code === "PAYOS_WEBHOOK_INVALID_JSON") {
      console.warn("[payos] webhook rejected", code);
      return Response.json({ success: false, code }, { status: 400 });
    }
    if (code === "PAYOS_NOT_CONFIGURED") return Response.json({ success: false, code }, { status: 503 });
    console.error("[payos] webhook processing failed", error);
    return Response.json({ success: false, code: "PAYOS_WEBHOOK_FAILED" }, { status: 500 });
  }
}

// Lets a browser or uptime check confirm the URL is deployed.
export async function GET() {
  return Response.json({ success: true, endpoint: "payos-webhook" });
}
