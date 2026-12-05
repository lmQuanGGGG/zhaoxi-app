import { findPayosLinkByOrderCode, syncPayosLink } from "@/lib/payments/payos";

export const dynamic = "force-dynamic";

// Where PayOS's hosted checkout sends the customer back (returnUrl and cancelUrl).
// PayOS appends ?code=..&id=..&cancel=..&status=..&orderCode=..; those values are only hints:
// the state shown comes from PayOS itself (sync), never from the query string.
function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const requestId = (url.searchParams.get("requestId") || "").trim();
  const orderCode = Number(url.searchParams.get("orderCode"));
  let status = "pending";
  if (Number.isSafeInteger(orderCode) && orderCode > 0) {
    const link = await findPayosLinkByOrderCode(orderCode).catch(() => null);
    if (link && (!/^[0-9a-f-]{36}$/i.test(requestId) || String((link.metadata as Record<string, unknown>)?.requestId || "") === requestId)) {
      status = (await syncPayosLink(link, { force: true, source: "return" }).catch(() => link)).status;
    }
  }
  const validId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId);
  const appLink = validId ? `zhaoxi://order/${requestId}` : "zhaoxi://orders";
  const web = (process.env.ZHAOXI_CUSTOMER_PUBLIC_URL || "").trim().replace(/\/+$/, "");
  const webLink = web && validId ? `${web}/order/${requestId}` : web;
  const title = status === "paid" ? "Thanh toán thành công" : status === "cancelled" || status === "expired" ? "Đã hủy thanh toán" : "Đang chờ xác nhận thanh toán";
  const body = status === "paid"
    ? "ZhaoXi đã nhận tiền. Đơn của bạn đã được gửi đến cửa hàng."
    : status === "cancelled" || status === "expired"
      ? "Mã QR không còn hiệu lực và đơn đã được hủy."
      : "Nếu bạn đã chuyển khoản, trạng thái sẽ tự cập nhật trong ứng dụng sau vài giây.";
  const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)} · ZhaoXi</title>
<style>body{font-family:-apple-system,system-ui,sans-serif;background:#f6f4ef;color:#1d1b16;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;padding:24px;box-sizing:border-box}main{max-width:420px;text-align:center}h1{font-size:22px;margin:0 0 12px}p{line-height:1.5;color:#55504a}a{display:block;margin-top:14px;padding:14px 18px;border-radius:14px;background:#c8102e;color:#fff;text-decoration:none;font-weight:600}a.secondary{background:#fff;color:#1d1b16;border:1px solid #ddd6cc}</style>
</head><body><main><h1>${escapeHtml(title)}</h1><p>${escapeHtml(body)}</p>
<a href="${escapeHtml(appLink)}">Mở ứng dụng ZhaoXi</a>${webLink ? `<a class="secondary" href="${escapeHtml(webLink)}">Xem đơn trên web</a>` : ""}
</main><script>setTimeout(function(){location.href=${JSON.stringify(appLink)}},400)</script></body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}
