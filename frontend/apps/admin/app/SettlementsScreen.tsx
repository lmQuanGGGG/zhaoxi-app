"use client";
import { useState } from "react";
import { useZhaoXiLocale, type ZhaoXiLocale } from "@zhaoxi/i18n";
import PartnerRevenuePanel from "./PartnerRevenuePanel";
import SettlementPanel from "./SettlementPanel";
import { Segmented } from "./_components/panel-kit";

type Tab = "monthly" | "cycles";
const LABELS: Record<ZhaoXiLocale, { label: string; monthly: string; cycles: string }> = {
  "vi-VN": { label: "Đối soát", monthly: "Doanh thu tháng", cycles: "Kỳ đối soát nhà hàng" },
  "en-US": { label: "Settlements", monthly: "Monthly revenue", cycles: "Restaurant settlement periods" },
  "zh-CN": { label: "对账", monthly: "月度营收", cycles: "餐厅对账周期" },
  "zh-TW": { label: "對帳", monthly: "月度營收", cycles: "餐廳對帳週期" },
};

/** Monthly partner revenue and payouts first; the older per-period restaurant settlements sit in a second tab. */
export default function SettlementsScreen() {
  const { locale } = useZhaoXiLocale();
  const t = LABELS[locale] ?? LABELS["vi-VN"];
  const [tab, setTab] = useState<Tab>("monthly");
  const nav = <Segmented variant="underline" label={t.label} value={tab} onChange={setTab} options={[{ value: "monthly", label: t.monthly }, { value: "cycles", label: t.cycles }]} />;
  return tab === "monthly" ? <PartnerRevenuePanel nav={nav} /> : <SettlementPanel nav={nav} />;
}
