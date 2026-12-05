"use client";
import { useEffect, useMemo, useState, type ChangeEvent } from "react";
import { useZhaoXiLocale } from "@zhaoxi/i18n";
import { getCached, setCached } from "./_lib/client-cache";
import { adminCopy, formatMoney } from "./_lib/admin-copy";
import { ErrorState, SkeletonRows } from "./_components/ui";
import { Badge, Button, Field, FormGrid, InlineStatus, KpiRow, Notice, Page, PageHeader, Section } from "./_components/panel-kit";

type Window = { start: string; end: string };
type LiveWeather = {
  source: string;
  temperature?: number;
  precipitationMm: number;
  weatherCode: number | null;
  rainLevel: "none" | "light" | "moderate" | "heavy";
  surcharge: number;
};
type Policy = {
  baseFee: number;
  baseDistanceKm: number;
  perKmFee: number;
  partnerSubsidyAmount: number;
  subsidyWindows: Window[];
  timezone: string;
  maxDeliveryRadiusKm: number;
  distanceProvider: string;
  allowGeoFallback: boolean;
  enabled: boolean;
  weatherSurchargeEnabled: boolean;
  weatherLightRainFee: number;
  weatherModerateRainFee: number;
  weatherHeavyRainFee: number;
  liveWeather?: LiveWeather;
};

const fallback: Policy = {
  baseFee: 15000,
  baseDistanceKm: 2,
  perKmFee: 8000,
  partnerSubsidyAmount: 20000,
  subsidyWindows: [
    { start: "07:00", end: "10:00" },
    { start: "13:00", end: "16:00" },
  ],
  timezone: "Asia/Ho_Chi_Minh",
  maxDeliveryRadiusKm: 12,
  distanceProvider: "google_routes",
  allowGeoFallback: true,
  enabled: true,
  weatherSurchargeEnabled: true,
  weatherLightRainFee: 4000,
  weatherModerateRainFee: 7000,
  weatherHeavyRainFee: 10000,
};

const copy = {
  "zh-CN": {
    title: "配送计价与天气附加费",
    hint: "统一管理赵喜餐饮配送费、商家补贴及 Open-Meteo 实时天气附加费。",
    base: "前段基础配送费 (VND)",
    baseKm: "基础距离 (km)",
    perKm: "超出后每公里 (VND)",
    subsidy: "商家配送补贴 (VND)",
    windows: "补贴时段",
    radius: "最大配送半径 (km)",
    provider: "距离来源",
    fallback: "Google 不可用时允许直线距离备用",
    enabled: "启用配送计价",
    weatherTitle: "Open-Meteo 实时天气联动",
    weatherHint: "系统自动抓取岘港当地降水与天气实况，雨天自动叠加运费补贴骑手。",
    weatherEnabled: "启用恶劣天气自动加价",
    lightRain: "小雨附加费 (VND)",
    moderateRain: "中雨附加费 (VND)",
    heavyRain: "大雨/雷暴附加费 (VND)",
    liveWeather: "岘港当前实况",
    temp: "气温",
    precip: "降雨量",
    currentSurcharge: "当前自动加价",
    save: "保存配置",
    saved: "配置已保存成功！",
    formula: "计价公式与试算",
    customer: "顾客实际配送费",
    timezone: "时区",
    courierNoticeTitle: "第三方即时配送模式（Xanh SM / Grab）已启用",
    courierNoticeDesc: "当前餐饮订单已切换为第三方即时配送。顾客下单时选择 Xanh SM 或 Grab，配送费由顾客在收货时直接线下支付给骑手。平台原有的自动计价配置已暂时隐藏。",
    showLegacyConfig: "展开旧版计价配置（暂隐）",
    hideLegacyConfig: "收起计价配置",
  },
  "zh-TW": {
    title: "配送計價與天氣附加費",
    hint: "統一管理趙喜餐飲配送費、商家補貼及 Open-Meteo 即時天氣附加費。",
    base: "前段基礎配送費 (VND)",
    baseKm: "基礎距離 (km)",
    perKm: "超出後每公里 (VND)",
    subsidy: "商家配送補貼 (VND)",
    windows: "補貼時段",
    radius: "最大配送半徑 (km)",
    provider: "距離來源",
    fallback: "Google 不可用時允許直線距離備援",
    enabled: "啟用配送計價",
    weatherTitle: "Open-Meteo 即時天氣聯動",
    weatherHint: "系統自動抓取峴港當地降水與天氣實況，雨天自動疊加運費補貼外送員。",
    weatherEnabled: "啟用惡劣天氣自動加價",
    lightRain: "小雨附加費 (VND)",
    moderateRain: "中雨附加費 (VND)",
    heavyRain: "大雨／雷暴附加費 (VND)",
    liveWeather: "峴港目前實況",
    temp: "氣溫",
    precip: "降雨量",
    currentSurcharge: "目前自動加價",
    save: "儲存設定",
    saved: "設定已儲存成功！",
    formula: "計價公式與試算",
    customer: "顧客實際配送費",
    timezone: "時區",
    courierNoticeTitle: "第三方即時配送模式（Xanh SM / Grab）已啟用",
    courierNoticeDesc: "目前餐飲訂單已切換為第三方即時配送。顧客下單時選擇 Xanh SM 或 Grab，配送費由顧客在收貨時直接線下支付給外送員。平台原有的自動計價設定已暫時隱藏。",
    showLegacyConfig: "展開舊版計價設定（暫隱）",
    hideLegacyConfig: "收起計價設定",
  },
  "vi-VN": {
    title: "Chính sách phí giao hàng & Phụ phí thời tiết",
    hint: "Phí giao đồ ăn, phần đối tác trợ giá và phụ phí khi trời mưa bão.",
    base: "Phí cơ bản đoạn đầu (VND)",
    baseKm: "Khoảng cách cơ bản (km)",
    perKm: "Phí mỗi km vượt mức (VND)",
    subsidy: "Nhà hàng trợ giá (VND)",
    windows: "Khung giờ trợ giá",
    radius: "Bán kính giao tối đa (km)",
    provider: "Nguồn khoảng cách",
    fallback: "Cho phép khoảng cách dự phòng khi Google không khả dụng",
    enabled: "Bật chính sách giao hàng",
    weatherTitle: "Tích hợp API Thời tiết Open-Meteo (Thời gian thực)",
    weatherHint: "Hệ thống tự động đồng bộ thời tiết tại Đà Nẵng. Khi trời mưa hoặc giông bão, phụ phí sẽ tự động được cộng vào để hỗ trợ tài xế.",
    weatherEnabled: "Tự động cộng phụ phí khi thời tiết xấu (mưa/bão)",
    lightRain: "Phụ phí mưa nhỏ (VND)",
    moderateRain: "Phụ phí mưa vừa (VND)",
    heavyRain: "Phụ phí mưa to / dông (VND)",
    liveWeather: "Thời tiết thực tế tại Đà Nẵng hiện tại",
    temp: "Nhiệt độ",
    precip: "Lượng mưa",
    currentSurcharge: "Phụ phí thời tiết đang áp dụng",
    save: "Lưu chính sách",
    saved: "Đã lưu chính sách thành công!",
    formula: "Công thức tính & Mô phỏng ví dụ",
    customer: "Phí khách hàng thực trả",
    timezone: "Múi giờ",
    courierNoticeTitle: "Chế độ giao hàng bên thứ 3 (Xanh SM / Grab) đang kích hoạt",
    courierNoticeDesc: "Hiện tại các đơn món ăn đã chuyển sang hình thức gọi xe bên thứ 3 (Xanh SM / Grab). Tiền giao hàng do khách tự thanh toán trực tiếp cho tài xế khi nhận hàng. Cấu hình tính phí giao hàng tự động của nền tảng tạm thời được ẩn.",
    showLegacyConfig: "Xem cấu hình tính phí cũ (Đang tạm ẩn)",
    hideLegacyConfig: "Thu gọn cấu hình tính phí",
  },
  "en-US": {
    title: "Delivery pricing & Weather surcharge",
    hint: "Centrally manage food delivery pricing, restaurant subsidy, and live Open-Meteo weather surcharge.",
    base: "Base delivery fee (VND)",
    baseKm: "Base distance (km)",
    perKm: "Fee per extra km (VND)",
    subsidy: "Restaurant subsidy (VND)",
    windows: "Subsidy windows",
    radius: "Maximum delivery radius (km)",
    provider: "Distance provider",
    fallback: "Allow geographic fallback when Google is unavailable",
    enabled: "Enable delivery pricing",
    weatherTitle: "Open-Meteo Live Weather Integration",
    weatherHint: "System dynamically fetches Da Nang precipitation. Bad weather triggers automated driver surcharges.",
    weatherEnabled: "Enable automated bad-weather surcharge",
    lightRain: "Light rain surcharge (VND)",
    moderateRain: "Moderate rain surcharge (VND)",
    heavyRain: "Heavy rain surcharge (VND)",
    liveWeather: "Current Da Nang weather status",
    temp: "Temperature",
    precip: "Precipitation",
    currentSurcharge: "Current active surcharge",
    save: "Save policy",
    saved: "Policy saved successfully!",
    formula: "Formula & Simulation",
    customer: "Customer delivery fee",
    timezone: "Timezone",
    courierNoticeTitle: "3rd-Party Delivery Mode (Xanh SM / Grab) Active",
    courierNoticeDesc: "Food orders currently use 3rd-party on-demand delivery (Xanh SM / Grab). Delivery fee is paid directly by the customer to the driver upon delivery. Automated platform pricing configuration is temporarily hidden.",
    showLegacyConfig: "View legacy delivery pricing settings (Paused)",
    hideLegacyConfig: "Collapse delivery pricing settings",
  },
} as const;


const EXTRA = {
  "vi-VN": { distanceTitle: "Cước theo khoảng cách", providerGoogle: "Google Maps (khuyến nghị)", providerGeo: "Đường chim bay", firstLeg: "{km} km đầu: {fee}", beyond: "Sau đó: thêm {fee} mỗi km", windowsLine: "Nhà hàng trợ giá tối đa {fee} trong khung {w}", weatherLine: "Mưa nhỏ +{a} · mưa vừa +{b} · mưa to +{c}", weatherOff: "Không cộng phụ phí thời tiết", example: "Ví dụ đơn 5 km lúc mưa vừa", distanceFee: "Cước 5 km", rainFee: "Phụ phí mưa vừa", courierPay: "Khách trả phí giao thẳng cho tài xế", noLive: "Chưa có số liệu thời tiết lúc này.", failed: "Không lưu được, thử lại sau.", windowN: "Khung {n}", from: "Từ", to: "Đến", weatherSource: "Số liệu thời tiết Đà Nẵng, cập nhật tự động", weatherTitle: "Phụ phí thời tiết" },
  "en-US": { distanceTitle: "Distance pricing", providerGoogle: "Google Maps (recommended)", providerGeo: "Straight-line distance", firstLeg: "First {km} km: {fee}", beyond: "After that: {fee} per extra km", windowsLine: "Restaurants cover up to {fee} during {w}", weatherLine: "Light rain +{a} · moderate +{b} · heavy +{c}", weatherOff: "No weather surcharge", example: "Example: 5 km order in moderate rain", distanceFee: "5 km fare", rainFee: "Moderate rain", courierPay: "Customers pay the rider directly", noLive: "No weather reading right now.", failed: "Could not save, try again later.", windowN: "Window {n}", from: "From", to: "To", weatherSource: "Da Nang weather, updated automatically", weatherTitle: "Weather surcharge" },
  "zh-CN": { distanceTitle: "按距离计费", providerGoogle: "Google 地图（推荐）", providerGeo: "直线距离", firstLeg: "前 {km} 公里：{fee}", beyond: "之后每公里加 {fee}", windowsLine: "{w} 期间商家最多补贴 {fee}", weatherLine: "小雨 +{a} · 中雨 +{b} · 大雨 +{c}", weatherOff: "不加天气附加费", example: "示例：中雨时 5 公里订单", distanceFee: "5 公里运费", rainFee: "中雨附加费", courierPay: "客户直接付配送费给骑手", noLive: "暂无天气数据。", failed: "保存失败，请稍后重试。", windowN: "时段 {n}", from: "从", to: "到", weatherSource: "岘港天气，自动更新", weatherTitle: "天气附加费" },
  "zh-TW": { distanceTitle: "按距離計費", providerGoogle: "Google 地圖（推薦）", providerGeo: "直線距離", firstLeg: "前 {km} 公里：{fee}", beyond: "之後每公里加 {fee}", windowsLine: "{w} 期間商家最多補貼 {fee}", weatherLine: "小雨 +{a} · 中雨 +{b} · 大雨 +{c}", weatherOff: "不加天氣附加費", example: "範例：中雨時 5 公里訂單", distanceFee: "5 公里運費", rainFee: "中雨附加費", courierPay: "客戶直接付配送費給騎手", noLive: "暫無天氣資料。", failed: "儲存失敗，請稍後重試。", windowN: "時段 {n}", from: "從", to: "到", weatherSource: "峴港天氣，自動更新", weatherTitle: "天氣附加費" },
} as const;
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ""));

/** Food delivery fee, restaurant subsidy and weather surcharge. Paused while third-party couriers deliver. */
export default function DeliveryPricingPanel() {
  const { locale } = useZhaoXiLocale();
  const t = copy[locale];
  const x = EXTRA[locale] ?? EXTRA["vi-VN"];
  const ui = adminCopy(locale);
  const money = (n: number) => formatMoney(Math.round(n), locale);
  const cacheKey = "admin_delivery_policy";
  const [policy, setPolicy] = useState<Policy>(() => getCached<Policy>(cacheKey) || fallback);
  const [showConfig, setShowConfig] = useState(false);
  const [result, setResult] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  // The form edits the stored policy only: the built-in defaults are never shown as if they were it.
  const [ready, setReady] = useState(() => getCached<Policy>(cacheKey) !== null);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    fetch("/api/delivery-pricing-policy", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (j?.ok && j?.data) {
          const loaded = { ...fallback, ...j.data };
          setPolicy(loaded);
          setCached(cacheKey, loaded);
          setReady(true);
          setLoadError(false);
        } else setLoadError(true);
      })
      .catch(() => setLoadError(true));
  }, [cacheKey, attempt]);

  const example = useMemo(() => {
    const d = 5;
    const distanceGross = policy.baseFee + Math.max(0, Math.ceil(d - policy.baseDistanceKm)) * policy.perKmFee;
    const weatherSurcharge = policy.weatherSurchargeEnabled ? policy.weatherModerateRainFee : 0;
    const subsidy = Math.min(distanceGross, policy.partnerSubsidyAmount);
    return { distanceGross, weatherSurcharge, subsidy, customer: Math.max(0, distanceGross + weatherSurcharge - subsidy) };
  }, [policy]);

  const set = (patch: Partial<Policy>) => { setPolicy((v) => ({ ...v, ...patch })); setResult(null); };
  const num = (key: keyof Policy) => (e: ChangeEvent<HTMLInputElement>) => set({ [key]: Number(e.target.value) } as Partial<Policy>);
  function setWindow(index: number, key: keyof Window, value: string) {
    setPolicy((v) => ({ ...v, subsidyWindows: v.subsidyWindows.map((w, i) => (i === index ? { ...w, [key]: value } : w)) }));
    setResult(null);
  }

  async function save() {
    setSaving(true);
    setResult(null);
    try {
      const r = await fetch("/api/delivery-pricing-policy", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(policy) });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.ok) throw new Error();
      const nextPolicy = { ...fallback, ...j.data };
      setPolicy(nextPolicy);
      setCached(cacheKey, nextPolicy);
      setResult(true);
    } catch {
      setResult(false);
    } finally {
      setSaving(false);
    }
  }

  const live = policy.liveWeather;
  const hasLive = live != null && live.temperature !== undefined;

  return (
    <Page>
      <PageHeader
        icon="delivery"
        title={t.title}
        purpose={t.hint}
        aside={<>{result !== null && <InlineStatus tone={result ? "ok" : "error"}>{result ? t.saved : x.failed}</InlineStatus>}<Button onClick={() => setShowConfig((v) => !v)} aria-expanded={showConfig}>{showConfig ? t.hideLegacyConfig : t.showLegacyConfig}</Button></>}
        primary={showConfig && ready ? <Button tone="primary" disabled={saving} onClick={() => void save()}>{t.save}</Button> : undefined}
      />
      <Notice tone="green">
        <b>{t.courierNoticeTitle}</b>
        <br />
        {t.courierNoticeDesc} <Badge tone="green">{x.courierPay}</Badge>
      </Notice>

      {showConfig && !ready && (
        <Section>
          {loadError ? (
            <ErrorState message={ui.loadError} retryLabel={ui.retry} onRetry={() => { setLoadError(false); setAttempt((n) => n + 1); }} />
          ) : (
            <SkeletonRows rows={4} />
          )}
        </Section>
      )}
      {showConfig && ready && (
        <>
          <KpiRow
            items={[
              { icon: "truck", label: x.distanceFee, value: money(example.distanceGross) },
              { icon: "rain", label: x.rainFee, value: `+${money(example.weatherSurcharge)}` },
              { icon: "store", label: t.subsidy.replace(/\s*\(VND\)/, ""), value: `−${money(example.subsidy)}` },
              { icon: "wallet", label: t.customer, value: money(example.customer), note: x.example },
            ]}
          />
          <Section title={x.distanceTitle} sub={`${fill(x.firstLeg, { km: policy.baseDistanceKm, fee: money(policy.baseFee) })} · ${fill(x.beyond, { fee: money(policy.perKmFee) })}`} aside={<label className="zx-check"><input type="checkbox" checked={policy.enabled} onChange={(e) => set({ enabled: e.target.checked })} /> {t.enabled}</label>}>
            <FormGrid>
              <Field label={t.base}><input type="number" min={0} step={1000} value={policy.baseFee} onChange={num("baseFee")} /></Field>
              <Field label={t.baseKm}><input type="number" min={0.1} step="0.5" value={policy.baseDistanceKm} onChange={num("baseDistanceKm")} /></Field>
              <Field label={t.perKm}><input type="number" min={0} step={500} value={policy.perKmFee} onChange={num("perKmFee")} /></Field>
              <Field label={t.radius}><input type="number" min={1} step="0.5" value={policy.maxDeliveryRadiusKm} onChange={num("maxDeliveryRadiusKm")} /></Field>
              <Field label={t.provider}>
                <select value={policy.distanceProvider} onChange={(e) => set({ distanceProvider: e.target.value })}>
                  <option value="google_routes">{x.providerGoogle}</option>
                  <option value="geo_fallback">{x.providerGeo}</option>
                </select>
              </Field>
              <Field label={t.timezone}><input value={policy.timezone} onChange={(e) => set({ timezone: e.target.value })} /></Field>
            </FormGrid>
            <label className="zx-check"><input type="checkbox" checked={policy.allowGeoFallback} onChange={(e) => set({ allowGeoFallback: e.target.checked })} /> {t.fallback}</label>
          </Section>
          <Section title={t.windows} sub={fill(x.windowsLine, { fee: money(policy.partnerSubsidyAmount), w: policy.subsidyWindows.map((w) => `${w.start}–${w.end}`).join(", ") })}>
            <FormGrid>
              <Field label={t.subsidy}><input type="number" min={0} step={1000} value={policy.partnerSubsidyAmount} onChange={num("partnerSubsidyAmount")} /></Field>
              {policy.subsidyWindows.slice(0, 2).map((w, i) => (
                <Field key={i} label={fill(x.windowN, { n: i + 1 })}>
                  <span style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                    <input type="time" aria-label={x.from} value={w.start} onChange={(e) => setWindow(i, "start", e.target.value)} />
                    <input type="time" aria-label={x.to} value={w.end} onChange={(e) => setWindow(i, "end", e.target.value)} />
                  </span>
                </Field>
              ))}
            </FormGrid>
          </Section>
          <Section
            title={x.weatherTitle}
            sub={policy.weatherSurchargeEnabled ? fill(x.weatherLine, { a: money(policy.weatherLightRainFee), b: money(policy.weatherModerateRainFee), c: money(policy.weatherHeavyRainFee) }) : x.weatherOff}
            aside={<label className="zx-check"><input type="checkbox" checked={policy.weatherSurchargeEnabled} onChange={(e) => set({ weatherSurchargeEnabled: e.target.checked })} /> {t.weatherEnabled}</label>}
          >
            {hasLive ? (
              <Notice tone={(live?.surcharge ?? 0) > 0 ? "amber" : "blue"}>
                {x.weatherSource}: {t.temp} <b>{live?.temperature}°C</b> · {t.precip} <b>{live?.precipitationMm} mm</b> · {t.currentSurcharge} <b>{money(live?.surcharge ?? 0)}</b>
              </Notice>
            ) : (
              <p className="zx-muted" style={{ margin: 0 }}>{x.noLive}</p>
            )}
            <FormGrid>
              <Field label={t.lightRain}><input type="number" min={0} step={1000} value={policy.weatherLightRainFee} onChange={num("weatherLightRainFee")} /></Field>
              <Field label={t.moderateRain}><input type="number" min={0} step={1000} value={policy.weatherModerateRainFee} onChange={num("weatherModerateRainFee")} /></Field>
              <Field label={t.heavyRain}><input type="number" min={0} step={1000} value={policy.weatherHeavyRainFee} onChange={num("weatherHeavyRainFee")} /></Field>
            </FormGrid>
          </Section>
        </>
      )}
    </Page>
  );
}
