import { File, Paths } from "expo-file-system";
import * as MediaLibrary from "expo-media-library";
import { StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown, LinearTransition } from "react-native-reanimated";
import type { PaymentCapabilities, PaymentMethod } from "../api/types";
import { useI18n } from "../i18n";
import { paymentMethodLabels } from "../order-copy";
import { colors, shadow } from "../theme";
import { ArtLabel, AppImage, Button, PressableScale, haptic } from "../ui";
import { toast } from "../ui/toast";

// Copy from the PWA ServiceRequestForm payment section.
const descriptions: Record<string, Record<PaymentMethod, string>> = {
  "vi-VN": { cash_on_delivery: "Trả tiền mặt khi nhận hàng", payos_qr: "Bấm đặt đơn để hiện mã VietQR, quét bằng app ngân hàng bất kỳ, xác nhận tự động", bank_transfer: "Chuyển khoản trực tiếp qua ngân hàng", wechat_pay: "Thanh toán trực tuyến bằng WeChat Pay" },
  "zh-CN": { cash_on_delivery: "送达时支付现金", payos_qr: "下单后显示 VietQR，用任意越南银行 App 扫码付款，自动确认", bank_transfer: "银行转账付款", wechat_pay: "微信跨境在线支付" },
  "zh-TW": { cash_on_delivery: "送達時支付現金", payos_qr: "下單後顯示 VietQR，用任一越南銀行 App 掃碼付款，自動確認", bank_transfer: "銀行轉帳付款", wechat_pay: "微信跨境線上支付" },
  "en-US": { cash_on_delivery: "Pay cash on delivery", payos_qr: "Place the order to get a VietQR code, scan it with any Vietnamese banking app, confirmed automatically", bank_transfer: "Bank transfer payment", wechat_pay: "Online payment via WeChat Pay" },
  "ko-KR": { cash_on_delivery: "받을 때 현금으로 결제", payos_qr: "주문하면 VietQR이 표시되고, 베트남 은행 앱으로 스캔하면 자동으로 확인돼요", bank_transfer: "계좌이체 결제", wechat_pay: "WeChat Pay 온라인 결제" },
};
const copy = {
  "vi-VN": { disabled: "Chưa kích hoạt", title: "Chuyển khoản cho quán", instruction: "Lưu QR rồi mở bằng app ngân hàng để chuyển khoản. Chuyển xong hãy bấm nút bên dưới để mở khóa đặt đơn.", save: "Lưu QR vào thư viện ảnh", confirm: "Tôi đã chuyển khoản", confirmed: "Đã xác nhận chuyển khoản", saveFailed: "Không lưu được ảnh QR", saved: "Đã lưu QR vào thư viện ảnh", permission: "Chưa có quyền lưu ảnh. Hãy cho phép trong Cài đặt, hoặc chụp màn hình mã QR." },
  "en-US": { disabled: "Not enabled", title: "Transfer to the store", instruction: "Save the QR and open it in your banking app to transfer, then confirm below to unlock order placement.", save: "Save QR to Photos", confirm: "I have transferred", confirmed: "Transfer confirmed", saveFailed: "Could not save the QR image", saved: "QR saved to your photos", permission: "No permission to save photos. Allow it in Settings, or take a screenshot of the QR." },
  "zh-CN": { disabled: "尚未启用", title: "向商家转账", instruction: "保存二维码后用银行 App 扫码转账，完成后点击下方按钮以解锁下单。", save: "保存二维码到相册", confirm: "我已转账", confirmed: "已确认转账", saveFailed: "无法保存二维码", saved: "二维码已保存到相册", permission: "没有保存照片的权限。请在设置中允许，或直接截图二维码。" },
  "zh-TW": { disabled: "尚未啟用", title: "向商家轉帳", instruction: "儲存 QR 後用銀行 App 掃碼轉帳，完成後點擊下方按鈕以解鎖下單。", save: "儲存 QR 到相簿", confirm: "我已轉帳", confirmed: "已確認轉帳", saveFailed: "無法儲存 QR", saved: "QR 已儲存到相簿", permission: "沒有儲存照片的權限。請在設定中允許，或直接截圖 QR 碼。" },
  "ko-KR": { disabled: "사용 안 함", title: "매장 계좌로 이체", instruction: "QR을 저장한 뒤 은행 앱에서 열어 이체하고, 아래에서 확인을 누르면 주문할 수 있어요.", save: "QR을 사진에 저장", confirm: "이체 완료했어요", confirmed: "이체 확인됨", saveFailed: "QR 이미지를 저장하지 못했어요", saved: "QR을 사진에 저장했어요", permission: "사진 저장 권한이 없어요. 설정에서 허용하거나 QR 화면을 캡처하세요." },
} as const;

/** Two choices only: cash, or a bank transfer — the PayOS VietQR when the backend has PayOS, else the store's own QR. */
const transferLabel: Record<string, string> = { "vi-VN": "Chuyển khoản (quét QR)", "en-US": "Bank transfer (QR)", "zh-CN": "银行转账（扫码）", "zh-TW": "銀行轉帳（掃碼）", "ko-KR": "계좌이체 (QR)" };
export function shownPaymentMethods(capabilities?: PaymentCapabilities): PaymentMethod[] {
  return ["cash_on_delivery", capabilities?.payosQr === true ? "payos_qr" : "bank_transfer"];
}

/** The user refused the "save photos" permission: the caller tells them to take a screenshot instead. */
export class QrSavePermissionError extends Error {
  constructor() { super("PHOTOS_PERMISSION_DENIED"); }
}

/**
 * Save a payment QR (a `data:image/...;base64,` image, or an https image a partner uploaded) straight
 * into the phone's photo library, so the customer can pick it from their banking app's "scan from
 * image". Nothing leaves the app: no browser, no share sheet.
 */
export async function saveQr(qr: string) {
  const permission = await MediaLibrary.requestPermissionsAsync(true, ["photo"]);
  if (!permission.granted) throw new QrSavePermissionError();
  const match = /^data:image\/(\w+);base64,(.+)$/.exec(qr);
  const extension = match ? (match[1] === "jpeg" ? "jpg" : match[1]) : "png";
  const file = new File(Paths.cache, `zhaoxi-payment-qr-${Date.now()}.${extension}`);
  if (match) {
    file.create();
    file.write(match[2]!, { encoding: "base64" });
  } else {
    await File.downloadFileAsync(qr, file);
  }
  await MediaLibrary.Asset.create(file.uri);
}

export function PaymentMethods({ value, onChange, qr, capabilities, confirmed, onConfirm }: {
  value: PaymentMethod;
  onChange: (method: PaymentMethod) => void;
  qr?: string;
  capabilities?: PaymentCapabilities;
  confirmed: boolean;
  onConfirm: () => void;
}) {
  const { locale } = useI18n();
  const c = copy[locale];
  // WeChat Pay needs the WeChat Open SDK (not in this build), so it stays visible but disabled like on the PWA when unconfigured.
  const enabled = (method: PaymentMethod) => method === "cash_on_delivery" || (method === "payos_qr" ? capabilities?.payosQr === true : method === "bank_transfer" ? Boolean(qr) && capabilities?.bankTransfer !== false : false);
  return (
    <View style={{ gap: 8 }}>
      {/* The PayOS QR itself comes after the order is placed (order screen). */}
      {shownPaymentMethods(capabilities).map((method) => {
        const on = enabled(method);
        const selected = value === method;
        return (
          <PressableScale key={method} disabled={!on} hapticOnPress={false} onPress={() => { haptic.select(); onChange(method); }} scaleTo={0.985} style={[styles.card, selected ? styles.cardActive : shadow("card"), !on && styles.cardDisabled]}>
            <View style={[styles.radio, selected && styles.radioActive]}>{selected ? <View style={styles.radioInner} /> : null}</View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.name}>{method === "cash_on_delivery" ? paymentMethodLabels[locale][method] : transferLabel[locale] || transferLabel["vi-VN"]}</Text>
              <Text style={styles.desc}>{descriptions[locale]?.[method]}</Text>
            </View>
            {!on ? <View style={styles.badge}><Text style={styles.badgeText}>{c.disabled}</Text></View> : null}
          </PressableScale>
        );
      })}
      {value === "bank_transfer" && qr ? (
        <Animated.View entering={FadeInDown.duration(200)} layout={LinearTransition.duration(180)} style={styles.panel}>
          <ArtLabel kind="card" size={20} style={styles.panelTitle}>{c.title}</ArtLabel>
          <AppImage uri={qr} contentFit="contain" style={styles.qr} />
          <Button small variant="secondary" title={c.save} onPress={() => void saveQr(qr).then(() => { haptic.success(); toast(c.saved); }).catch((error) => toast(error instanceof QrSavePermissionError ? c.permission : c.saveFailed, "error"))} style={{ alignSelf: "stretch" }} />
          <Text style={styles.instruction}>{c.instruction}</Text>
          <Button title={confirmed ? `✓ ${c.confirmed}` : c.confirm} variant={confirmed ? "dark" : "primary"} onPress={() => { haptic.success(); onConfirm(); }} style={{ alignSelf: "stretch" }} />
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 14, backgroundColor: colors.white },
  cardActive: { backgroundColor: "#F0FDF4", shadowColor: "#059669", shadowOpacity: 0.16, shadowRadius: 7, shadowOffset: { width: 0, height: 4 } },
  cardDisabled: { opacity: 0.55, backgroundColor: colors.surfaceMuted },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: "#CBD5E1", alignItems: "center", justifyContent: "center" },
  radioActive: { borderColor: "#059669" },
  radioInner: { width: 10, height: 10, borderRadius: 5, backgroundColor: "#059669" },
  name: { fontSize: 13, fontWeight: "700", color: colors.ink },
  desc: { fontSize: 11, color: colors.slate, marginTop: 2 },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: "#F1F5F9" },
  badgeText: { fontSize: 11, fontWeight: "600", color: colors.slate },
  panel: { alignItems: "center", gap: 10, marginTop: 4, padding: 16, borderRadius: 16, backgroundColor: "#F0FDF4", ...shadow("card") },
  panelTitle: { alignSelf: "flex-start", fontSize: 14, fontWeight: "800", color: colors.ink },
  qr: { width: 220, height: 220, borderRadius: 14, backgroundColor: colors.white },
  instruction: { fontSize: 13, color: "#475569", textAlign: "center", lineHeight: 18 },
});
