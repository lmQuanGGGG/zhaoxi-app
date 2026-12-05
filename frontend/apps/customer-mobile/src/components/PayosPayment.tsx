import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import { useEffect, useRef } from "react";
import { ActivityIndicator, Alert, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { ApiError } from "../api/client";
import { cancelOrderPayos, getOrderPayos, startOrderPayos } from "../api/endpoints";
import type { OrderPayosState } from "../api/types";
import { money } from "../format";
import { useNow } from "../hooks";
import { useI18n } from "../i18n";
import { keys } from "../query";
import { colors, font, radius, shadow } from "../theme";
import { AppImage, Button, GlassCard, Ionicons, haptic } from "../ui";
import { toast } from "../ui/toast";
import { QrSavePermissionError, saveQr } from "./PaymentMethods";

// Real PayOS VietQR for an order paid by "payos_qr". The QR comes from PayOS through the backend;
// the backend confirms the payment (PayOS webhook, or by asking PayOS while this screen polls),
// so the customer never confirms anything by hand. Push + polling refresh the order.
// The customer pays from this screen only: scan / screenshot / save the QR to Photos for their
// banking app, or copy the account details. It never opens PayOS's web checkout.

const copy = {
  "vi-VN": { title: "Quét mã để thanh toán", creating: "Đang tạo mã QR…", hint: "Chụp màn hình hoặc bấm “Lưu QR vào thư viện ảnh”, rồi mở app ngân hàng → Quét QR → chọn ảnh vừa lưu. Có thể chuyển khoản tay theo thông tin trên. Giữ nguyên số tiền và nội dung chuyển khoản.", expires: "Mã hết hạn sau", checking: "Đang kiểm tra thanh toán…", bank: "Ngân hàng", accountName: "Chủ tài khoản", accountNumber: "Số tài khoản", amount: "Số tiền", content: "Nội dung CK", save: "Lưu QR vào thư viện ảnh", saved: "Đã lưu QR vào thư viện ảnh", permission: "Chưa có quyền lưu ảnh. Hãy cho phép trong Cài đặt, hoặc chụp màn hình mã QR.", cancel: "Hủy đơn", cancelTitle: "Hủy đơn này?", cancelBody: "Mã QR sẽ không dùng được nữa. Nếu bạn đã chuyển khoản, đừng hủy: ZhaoXi sẽ tự xác nhận trong ít phút.", keep: "Giữ đơn", waiting: "Đang chờ thanh toán · tự cập nhật khi ZhaoXi nhận được tiền", paid: "Đã nhận thanh toán", closed: "Đơn đã hủy vì chưa được thanh toán", error: "Không tạo được mã QR", retry: "Thử lại", copied: "Đã sao chép", saveFailed: "Không lưu được ảnh QR" },
  "en-US": { title: "Scan to pay", creating: "Creating your QR code…", hint: "Take a screenshot or tap “Save QR to Photos”, then open your banking app → Scan QR → pick the saved image. You can also transfer by hand with the details above. Keep the amount and transfer content unchanged.", expires: "Code expires in", checking: "Checking the payment…", bank: "Bank", accountName: "Account holder", accountNumber: "Account number", amount: "Amount", content: "Transfer content", save: "Save QR to Photos", saved: "QR saved to your photos", permission: "No permission to save photos. Allow it in Settings, or take a screenshot of the QR.", cancel: "Cancel order", cancelTitle: "Cancel this order?", cancelBody: "The QR code will stop working. If you already transferred, don't cancel: ZhaoXi confirms it within minutes.", keep: "Keep order", waiting: "Waiting for payment · updates as soon as ZhaoXi receives it", paid: "Payment received", closed: "The order was cancelled because it was not paid", error: "Could not create the QR code", retry: "Try again", copied: "Copied", saveFailed: "Could not save the QR image" },
  "zh-CN": { title: "扫码付款", creating: "正在生成二维码…", hint: "截图或点击“保存二维码到相册”，然后打开银行 App → 扫码 → 选择刚保存的图片。也可以按上面的信息手动转账。请勿修改金额和转账内容。", expires: "二维码有效期剩余", checking: "正在确认付款…", bank: "银行", accountName: "户名", accountNumber: "账号", amount: "金额", content: "转账内容", save: "保存二维码到相册", saved: "二维码已保存到相册", permission: "没有保存照片的权限。请在设置中允许，或直接截图二维码。", cancel: "取消订单", cancelTitle: "取消此订单？", cancelBody: "二维码将失效。如果您已经转账，请不要取消：赵喜会在几分钟内自动确认。", keep: "保留订单", waiting: "等待付款 · 赵喜收到款项后自动更新", paid: "已收到付款", closed: "订单因未付款已取消", error: "无法生成二维码", retry: "重试", copied: "已复制", saveFailed: "无法保存二维码" },
  "zh-TW": { title: "掃碼付款", creating: "正在產生 QR 碼…", hint: "截圖或點擊「儲存 QR 到相簿」，然後打開銀行 App → 掃碼 → 選擇剛儲存的圖片。也可以按上面的資訊手動轉帳。請勿修改金額和轉帳內容。", expires: "QR 碼有效期剩餘", checking: "正在確認付款…", bank: "銀行", accountName: "戶名", accountNumber: "帳號", amount: "金額", content: "轉帳內容", save: "儲存 QR 到相簿", saved: "QR 已儲存到相簿", permission: "沒有儲存照片的權限。請在設定中允許，或直接截圖 QR 碼。", cancel: "取消訂單", cancelTitle: "取消此訂單？", cancelBody: "QR 碼將失效。如果您已經轉帳，請不要取消：趙喜會在幾分鐘內自動確認。", keep: "保留訂單", waiting: "等待付款 · 趙喜收到款項後自動更新", paid: "已收到付款", closed: "訂單因未付款已取消", error: "無法產生 QR 碼", retry: "重試", copied: "已複製", saveFailed: "無法儲存 QR 碼" },
  "ko-KR": { title: "QR로 결제하기", creating: "QR 코드를 만드는 중…", hint: "화면을 캡처하거나 “QR을 사진에 저장”을 누른 뒤, 은행 앱 → QR 스캔 → 저장한 사진을 선택하세요. 위 정보로 직접 이체해도 돼요. 금액과 이체 내용은 바꾸지 마세요.", expires: "QR 만료까지", checking: "결제를 확인하는 중…", bank: "은행", accountName: "예금주", accountNumber: "계좌번호", amount: "금액", content: "이체 내용", save: "QR을 사진에 저장", saved: "QR을 사진에 저장했어요", permission: "사진 저장 권한이 없어요. 설정에서 허용하거나 QR 화면을 캡처하세요.", cancel: "주문 취소", cancelTitle: "이 주문을 취소할까요?", cancelBody: "QR 코드를 더 이상 쓸 수 없어요. 이미 이체했다면 취소하지 마세요. ZhaoXi가 몇 분 안에 자동으로 확인해요.", keep: "주문 유지", waiting: "결제 대기 중 · ZhaoXi가 입금을 확인하면 자동으로 업데이트돼요", paid: "결제가 확인됐어요", closed: "결제되지 않아 주문이 취소됐어요", error: "QR 코드를 만들지 못했어요", retry: "다시 시도", copied: "복사했어요", saveFailed: "QR 이미지를 저장하지 못했어요" },
} as const;

const OPEN_PAYMENT = new Set(["pending", "awaiting_payment"]);

function clock(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

async function loadState(paymentId: string): Promise<OrderPayosState> {
  const current = await getOrderPayos(paymentId);
  // No QR yet, or the last attempt failed at PayOS: ask for one (the backend reuses an open QR).
  const needsQr = OPEN_PAYMENT.has(current.paymentStatus) && (!current.checkout || current.checkout.status === "failed");
  return needsQr ? startOrderPayos(paymentId) : current;
}

export function PayosPayment({ paymentId }: { paymentId: string }) {
  const { t, locale } = useI18n();
  const c = copy[locale];
  const client = useQueryClient();
  const now = useNow(1000);
  const state = useQuery({
    queryKey: keys.payos(paymentId),
    queryFn: () => loadState(paymentId),
    staleTime: 0,
    // Light polling while the QR is open; each poll lets the backend check with PayOS (throttled there).
    refetchInterval: (query) => (!query.state.data || OPEN_PAYMENT.has(query.state.data.paymentStatus) ? 4_000 : false),
    retry: (count, error) => count < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
  });
  const cancel = useMutation({
    mutationFn: () => cancelOrderPayos(paymentId),
    onSuccess: (next) => {
      client.setQueryData(keys.payos(paymentId), next);
      haptic.warn();
    },
    onError: () => { void state.refetch(); },
  });

  // The payment changed (paid / cancelled): refresh the order, the order list and the payments list.
  const lastStatus = useRef<string | null>(null);
  const paymentStatus = state.data?.paymentStatus || null;
  useEffect(() => {
    if (!paymentStatus) return;
    if (lastStatus.current && lastStatus.current !== paymentStatus) {
      if (paymentStatus === "paid") { haptic.success(); toast(c.paid); }
      for (const key of ["order", "orders", "payments"]) void client.invalidateQueries({ queryKey: [key] });
    }
    lastStatus.current = paymentStatus;
  }, [paymentStatus, client, c.paid]);

  const data = state.data;
  const checkout = data?.checkout;

  if (state.isError && !data) {
    return (
      <GlassCard style={styles.card}>
        <Text style={font.h3}>{c.error}</Text>
        {state.error instanceof Error ? <Text style={font.small}>{state.error.message}</Text> : null}
        <Button small variant="secondary" icon="refresh" title={c.retry} onPress={() => void state.refetch()} />
      </GlassCard>
    );
  }
  if (!data || (OPEN_PAYMENT.has(data.paymentStatus) && (!checkout || checkout.status !== "pending" || !checkout.qrDataUrl))) {
    return (
      <GlassCard style={[styles.card, styles.center]}>
        <ActivityIndicator color={colors.brand} />
        <Text style={font.small}>{c.creating}</Text>
      </GlassCard>
    );
  }
  if (data.paymentStatus === "paid") {
    return (
      <GlassCard style={[styles.card, styles.row]}>
        <Ionicons name="checkmark-circle" size={26} color={colors.brandStrong} />
        <Text style={[font.h3, { color: colors.brandStrong }]}>{c.paid}</Text>
      </GlassCard>
    );
  }
  if (!OPEN_PAYMENT.has(data.paymentStatus) || !checkout?.qrDataUrl) {
    return (
      <GlassCard style={[styles.card, styles.row]}>
        <Ionicons name="close-circle" size={24} color={colors.danger} />
        <Text style={[font.small, { flex: 1 }]}>{c.closed}</Text>
      </GlassCard>
    );
  }

  const left = new Date(checkout.expiresAt).getTime() - now;
  const qr = checkout.qrDataUrl;
  const confirmCancel = () => Alert.alert(c.cancelTitle, c.cancelBody, [
    { text: c.keep, style: "cancel" },
    { text: c.cancel, style: "destructive", onPress: () => cancel.mutate() },
  ]);
  const copyText = async (value: string) => {
    await Clipboard.setStringAsync(value);
    haptic.success();
    toast(c.copied);
  };
  const save = () => void saveQr(qr)
    .then(() => { haptic.success(); toast(c.saved); })
    .catch((error) => toast(error instanceof QrSavePermissionError ? c.permission : c.saveFailed, "error"));
  // Everything needed to pay by hand, each value copyable: no web page is ever opened.
  const rows: { label: string; value: string; copy?: string }[] = [
    ...(checkout.bankName ? [{ label: c.bank, value: checkout.bankName }] : []),
    ...(checkout.accountName ? [{ label: c.accountName, value: checkout.accountName }] : []),
    ...(checkout.accountNumber ? [{ label: c.accountNumber, value: checkout.accountNumber, copy: checkout.accountNumber }] : []),
    { label: c.amount, value: money(checkout.amount, "VND"), copy: String(Math.round(checkout.amount)) },
    { label: c.content, value: checkout.description, copy: checkout.description },
  ];

  return (
    <Animated.View entering={FadeInDown.duration(200)}>
      <GlassCard style={styles.card}>
        <Text style={font.h2}>{c.title}</Text>
        <Text style={styles.amount}>{money(checkout.amount, "VND")}</Text>
        <View style={styles.qrFrame}>
          <AppImage uri={qr} contentFit="contain" style={styles.qr} />
        </View>
        <View style={[styles.row, styles.timer]}>
          <Ionicons name="time-outline" size={16} color={left > 60_000 ? colors.brandStrong : colors.danger} />
          <Text style={[font.small, { fontWeight: "700", color: left > 60_000 ? colors.brandStrong : colors.danger }]}>
            {left > 0 ? `${c.expires} ${clock(left)}` : c.checking}
          </Text>
        </View>
        <Button icon="download-outline" title={c.save} onPress={save} style={{ alignSelf: "stretch" }} />
        <View style={styles.info}>
          {rows.map((row) => (
            <View key={row.label} style={[styles.row, styles.infoRow]}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={font.tiny}>{row.label}</Text>
                <Text style={[font.h3, row.label === c.content && { letterSpacing: 1 }]} selectable>{row.value}</Text>
              </View>
              {row.copy ? <Button small variant="soft" icon="copy-outline" title={t.common.copy} onPress={() => void copyText(row.copy!)} /> : null}
            </View>
          ))}
        </View>
        <Text style={[font.small, { textAlign: "center", lineHeight: 19 }]}>{c.hint}</Text>
        <View style={[styles.row, { justifyContent: "center" }]}>
          <ActivityIndicator size="small" color={colors.brand} />
          <Text style={[font.tiny, { flexShrink: 1 }]}>{c.waiting}</Text>
        </View>
        <Button small variant="danger" title={c.cancel} loading={cancel.isPending} onPress={confirmCancel} style={{ alignSelf: "center" }} />
      </GlassCard>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 12 },
  center: { alignItems: "center", paddingVertical: 28 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  amount: { fontSize: 26, fontWeight: "900", color: colors.price, textAlign: "center" },
  qrFrame: { alignSelf: "center", padding: 10, borderRadius: radius.lg, backgroundColor: colors.white, ...shadow("card") },
  qr: { width: 240, height: 240 },
  timer: { alignSelf: "center", paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: colors.brandSoft },
  info: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: radius.md, backgroundColor: colors.white },
  infoRow: { paddingVertical: 8 },
});
