"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useZhaoXiAppLocale } from "@zhaoxi/i18n";
import type { OrderPayosState } from "@zhaoxi/payment";

// Real PayOS VietQR of an order paid by "payos_qr" (same backend as the ZhaoXi app). The customer
// pays from this panel only (scan, screenshot or save the QR, or copy the account details): it never
// sends them to PayOS's web checkout.
// Polls every 4 s while the QR is open: the backend asks PayOS on each poll (throttled), and the
// PayOS webhook confirms payments, so nothing is confirmed by hand. `onSettled` lets the page
// reload the order once the payment is paid or cancelled.

const copy = {
  "vi-VN": { title: "Quét mã để thanh toán", creating: "Đang tạo mã QR…", hint: "Chụp màn hình hoặc bấm “Lưu ảnh QR”, rồi mở app ngân hàng → Quét QR → chọn ảnh vừa lưu. Có thể chuyển khoản tay theo thông tin trên. Giữ nguyên số tiền và nội dung chuyển khoản.", expires: "Mã hết hạn sau", checking: "Đang kiểm tra thanh toán…", bank: "Ngân hàng", accountName: "Chủ tài khoản", accountNumber: "Số tài khoản", amount: "Số tiền", content: "Nội dung CK", save: "Lưu ảnh QR", copy: "Sao chép", copied: "Đã chép", cancel: "Hủy đơn", confirmCancel: "Hủy đơn này? Nếu bạn đã chuyển khoản, đừng hủy: ZhaoXi sẽ tự xác nhận trong ít phút.", waiting: "Đang chờ thanh toán · tự cập nhật khi ZhaoXi nhận được tiền", paid: "Đã nhận thanh toán", closed: "Đơn đã hủy vì chưa được thanh toán", error: "Không tạo được mã QR", retry: "Thử lại" },
  "en-US": { title: "Scan to pay", creating: "Creating your QR code…", hint: "Take a screenshot or tap “Save QR image”, then open your banking app → Scan QR → pick the saved image. You can also transfer by hand with the details above. Keep the amount and transfer content unchanged.", expires: "Code expires in", checking: "Checking the payment…", bank: "Bank", accountName: "Account holder", accountNumber: "Account number", amount: "Amount", content: "Transfer content", save: "Save QR image", copy: "Copy", copied: "Copied", cancel: "Cancel order", confirmCancel: "Cancel this order? If you already transferred, don't cancel: ZhaoXi confirms it within minutes.", waiting: "Waiting for payment · updates as soon as ZhaoXi receives it", paid: "Payment received", closed: "The order was cancelled because it was not paid", error: "Could not create the QR code", retry: "Try again" },
  "zh-CN": { title: "扫码付款", creating: "正在生成二维码…", hint: "截图或点击“保存二维码”，然后打开银行 App → 扫码 → 选择刚保存的图片。也可以按上面的信息手动转账。请勿修改金额和转账内容。", expires: "二维码有效期剩余", checking: "正在确认付款…", bank: "银行", accountName: "户名", accountNumber: "账号", amount: "金额", content: "转账内容", save: "保存二维码", copy: "复制", copied: "已复制", cancel: "取消订单", confirmCancel: "取消此订单？如果您已经转账，请不要取消：赵喜会在几分钟内自动确认。", waiting: "等待付款 · 赵喜收到款项后自动更新", paid: "已收到付款", closed: "订单因未付款已取消", error: "无法生成二维码", retry: "重试" },
  "zh-TW": { title: "掃碼付款", creating: "正在產生 QR 碼…", hint: "截圖或點擊「儲存 QR 碼」，然後打開銀行 App → 掃碼 → 選擇剛儲存的圖片。也可以按上面的資訊手動轉帳。請勿修改金額和轉帳內容。", expires: "QR 碼有效期剩餘", checking: "正在確認付款…", bank: "銀行", accountName: "戶名", accountNumber: "帳號", amount: "金額", content: "轉帳內容", save: "儲存 QR 碼", copy: "複製", copied: "已複製", cancel: "取消訂單", confirmCancel: "取消此訂單？如果您已經轉帳，請不要取消：趙喜會在幾分鐘內自動確認。", waiting: "等待付款 · 趙喜收到款項後自動更新", paid: "已收到付款", closed: "訂單因未付款已取消", error: "無法產生 QR 碼", retry: "重試" },
  "ko-KR": { title: "QR로 결제하기", creating: "QR 코드를 만드는 중…", hint: "화면을 캡처하거나 “QR 이미지 저장”을 누른 뒤, 은행 앱 → QR 스캔 → 저장한 사진을 선택하세요. 위 정보로 직접 이체해도 돼요. 금액과 이체 내용은 바꾸지 마세요.", expires: "QR 만료까지", checking: "결제를 확인하는 중…", bank: "은행", accountName: "예금주", accountNumber: "계좌번호", amount: "금액", content: "이체 내용", save: "QR 이미지 저장", copy: "복사", copied: "복사됨", cancel: "주문 취소", confirmCancel: "이 주문을 취소할까요? 이미 이체했다면 취소하지 마세요. ZhaoXi가 몇 분 안에 자동으로 확인해요.", waiting: "결제 대기 중 · ZhaoXi가 입금을 확인하면 자동으로 업데이트돼요", paid: "결제가 확인됐어요", closed: "결제되지 않아 주문이 취소됐어요", error: "QR 코드를 만들지 못했어요", retry: "다시 시도" },
} as const;

const OPEN = new Set(["pending", "awaiting_payment"]);

async function call(paymentId: string, method: "GET" | "POST" | "DELETE"): Promise<OrderPayosState> {
  const response = await fetch(`/api/platform-payments/${encodeURIComponent(paymentId)}/payos`, { method, cache: "no-store" });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.data) throw new Error(body?.error?.code || body?.error?.message || `HTTP_${response.status}`);
  return body.data as OrderPayosState;
}

function clock(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

const box: React.CSSProperties = { display: "grid", gap: 10, padding: 14, borderRadius: 14, background: "var(--zx-surface, #fff)", border: "1px solid var(--zx-border, #e5e7eb)", textAlign: "center" };
const info: React.CSSProperties = { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "8px 10px", borderRadius: 10, background: "var(--zx-surface-soft, #f6f8f7)", textAlign: "left", fontSize: 13 };
const button: React.CSSProperties = { display: "grid", placeItems: "center", minHeight: 42, borderRadius: 11, border: 0, background: "var(--zx-brand, #07c160)", color: "#fff", fontWeight: 800, textDecoration: "none", cursor: "pointer" };
const secondary: React.CSSProperties = { ...button, background: "transparent", color: "var(--zx-text, #111827)", border: "1px solid var(--zx-border, #dfe5e1)" };

export default function PayosCheckoutPanel({ paymentId, onSettled }: { paymentId: string; onSettled?: (paymentStatus: string) => void }) {
  const { locale } = useZhaoXiAppLocale();
  const t = copy[locale as keyof typeof copy] || copy["vi-VN"];
  const [state, setState] = useState<OrderPayosState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [copied, setCopied] = useState("");
  const lastStatus = useRef<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      let next = await call(paymentId, "GET");
      if (OPEN.has(next.paymentStatus) && (!next.checkout || next.checkout.status === "failed")) next = await call(paymentId, "POST");
      setState(next);
      setError("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "PAYOS_FAILED");
    }
  }, [paymentId]);

  const open = !state || OPEN.has(state.paymentStatus);
  useEffect(() => {
    const first = window.setTimeout(() => void refresh(), 0);
    const timer = open ? window.setInterval(() => void refresh(), 4000) : undefined;
    return () => { window.clearTimeout(first); if (timer) window.clearInterval(timer); };
  }, [refresh, open]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    const status = state?.paymentStatus || null;
    if (status && lastStatus.current && lastStatus.current !== status) onSettled?.(status);
    lastStatus.current = status;
  }, [state?.paymentStatus, onSettled]);

  async function cancel() {
    if (busy || !window.confirm(t.confirmCancel)) return;
    setBusy(true);
    try { setState(await call(paymentId, "DELETE")); } catch { await refresh(); } finally { setBusy(false); }
  }

  const checkout = state?.checkout;
  if (state?.paymentStatus === "paid") return <div style={box}><strong style={{ color: "#07a856" }}>✓ {t.paid}</strong></div>;
  if (state && !OPEN.has(state.paymentStatus)) return <div style={box}><span style={{ color: "#b42318" }}>{t.closed}</span></div>;
  if (!checkout || checkout.status !== "pending" || !checkout.qrDataUrl) {
    return (
      <div style={box}>
        {error && !state ? <><span style={{ color: "#b42318" }}>{t.error} · {error}</span><button type="button" style={secondary} onClick={() => void refresh()}>{t.retry}</button></> : <span>{t.creating}</span>}
      </div>
    );
  }

  const left = new Date(checkout.expiresAt).getTime() - now;
  const amount = `${Math.round(checkout.amount).toLocaleString("vi-VN")} VND`;
  const rows: { label: string; value: string; copy?: string }[] = [
    ...(checkout.bankName ? [{ label: t.bank, value: checkout.bankName }] : []),
    ...(checkout.accountName ? [{ label: t.accountName, value: checkout.accountName }] : []),
    ...(checkout.accountNumber ? [{ label: t.accountNumber, value: checkout.accountNumber, copy: checkout.accountNumber }] : []),
    { label: t.amount, value: amount, copy: String(Math.round(checkout.amount)) },
    { label: t.content, value: checkout.description, copy: checkout.description },
  ];
  const copyText = (label: string, value: string) => {
    void navigator.clipboard?.writeText(value).then(() => { setCopied(label); window.setTimeout(() => setCopied(""), 1500); });
  };
  return (
    <div style={box}>
      <b>{t.title}</b>
      <strong style={{ fontSize: 24, color: "var(--zx-price, #e4572e)", margin: 0, letterSpacing: 0 }}>{amount}</strong>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={checkout.qrDataUrl} alt="VietQR" width={240} height={240} style={{ width: 240, height: 240, margin: "0 auto", borderRadius: 12, background: "#fff", padding: 8, boxSizing: "content-box" }} />
      <span style={{ fontWeight: 700, color: left > 60_000 ? "#087d43" : "#b42318", margin: 0, padding: 0, background: "none" }}>{left > 0 ? `${t.expires} ${clock(left)}` : t.checking}</span>
      <a style={button} href={checkout.qrDataUrl} download={`zhaoxi-qr-${checkout.orderCode}.png`}>{t.save}</a>
      <div style={{ display: "grid", gap: 6 }}>
        {rows.map((row) => (
          <div key={row.label} style={info}>
            <span style={{ display: "grid", minWidth: 0 }}>
              <small style={{ margin: 0, color: "var(--zx-text-secondary, #64748b)" }}>{row.label}</small>
              <b style={{ overflowWrap: "anywhere", letterSpacing: row.label === t.content ? 1 : 0 }}>{row.value}</b>
            </span>
            {row.copy ? <button type="button" style={{ ...secondary, minHeight: 30, padding: "0 10px", flexShrink: 0 }} onClick={() => copyText(row.label, row.copy!)}>{copied === row.label ? t.copied : t.copy}</button> : null}
          </div>
        ))}
      </div>
      <p style={{ margin: 0, fontSize: 12, color: "var(--zx-text-secondary, #64748b)" }}>{t.hint}</p>
      <small style={{ margin: 0, color: "var(--zx-text-secondary, #64748b)" }}>{t.waiting}</small>
      <button type="button" style={{ ...secondary, color: "#b42318" }} disabled={busy} onClick={() => void cancel()}>{t.cancel}</button>
    </div>
  );
}
