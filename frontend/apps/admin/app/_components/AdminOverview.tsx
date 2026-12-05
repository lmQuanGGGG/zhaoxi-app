"use client";
import { useCallback, useState } from "react";
import { Art3D, ServiceArt3D, type Art3DKind, type ServiceArtCode } from "@zhaoxi/ui";
import { useZhaoXiLocale, type ZhaoXiLocale } from "@zhaoxi/i18n";
import { useZhaoXiSession } from "@zhaoxi/auth";
import { useClientSWR } from "../_lib/client-cache";
import { adminCopy, fill, formatMoney, formatMoneyShort, formatNumber, formatTime, type AdminCopy } from "../_lib/admin-copy";
import { Card, EmptyState, ErrorState, Skeleton, SkeletonRows, Sparkline, Trend } from "./ui";

type Metric = { value: number; previous: number; daily: number[] };
export type PlatformOverview = {
  generatedAt: string;
  periodDays: number;
  days: string[];
  customers: Metric & { total: number };
  partners: Metric & { total: number; pending: number };
  transactions: Metric & { completed: number };
  gmv: Metric;
  topPartners: { organizationId: string; code: string; name: string; type: string; gmv: number; orders: number }[];
  modules: { code: string; names: Record<string, string>; orders: number; previousOrders: number; gmv: number; previousGmv: number }[];
};

const PERIODS = [7, 30, 90] as const;
type Period = (typeof PERIODS)[number];
export const SERVICE_ART: readonly string[] = ["food", "housing", "visa", "car-rental", "translation", "travel", "payment", "community", "market", "emergency"];
const ORG_ART: Record<string, ServiceArtCode> = { restaurant: "food", food: "food", "real-estate": "housing", housing: "housing", travel: "travel", "car-rental": "car-rental", translation: "translation", visa: "visa", market: "market" };

export async function loadOverview(days: number): Promise<PlatformOverview> {
  const response = await fetch(`/api/admin-overview?days=${days}`, { cache: "no-store" });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.ok) throw new Error(body?.error?.code || `HTTP_${response.status}`);
  return body.data as PlatformOverview;
}

export function moduleName(m: { code: string; names: Record<string, string> }, locale: ZhaoXiLocale) {
  return m.names[locale] || m.names["en-US"] || m.names["zh-CN"] || m.code;
}

export function ModuleIcon({ code, size = 34 }: { code: string; size?: number }) {
  return SERVICE_ART.includes(code) ? <ServiceArt3D code={code as ServiceArtCode} size={size} /> : <Art3D kind="store" size={size} />;
}

export default function AdminOverview({ onOpenModule, onOpenServices }: { onOpenModule: (code: string) => void; onOpenServices: () => void }) {
  const { locale } = useZhaoXiLocale();
  const t = adminCopy(locale);
  const session = useZhaoXiSession();
  const [days, setDays] = useState<Period>(7);
  const fetcher = useCallback(() => loadOverview(days), [days]);
  const { data, loading, error, revalidate } = useClientSWR<PlatformOverview>(`admin-overview:${days}`, fetcher, { ttlMs: 30_000 });
  const showSkeleton = loading && !data;

  return (
    <div className="zx-admin-overview">
      <Card className="zx-admin-hero">
        <div className="zx-admin-hero__head">
          <div>
            <h1>{t.hello}{session?.displayName ? `, ${session.displayName}` : ""}</h1>
            <p>{t.sub}</p>
          </div>
          <div className="zx-admin-hero__tools">
            <div className="zx-admin-segment" role="radiogroup" aria-label={t.period}>
              {PERIODS.map((p) => (
                <button key={p} type="button" role="radio" aria-checked={days === p} className={days === p ? "is-active" : ""} onClick={() => setDays(p)}>
                  {p === 7 ? t.days7 : p === 30 ? t.days30 : t.days90}
                </button>
              ))}
            </div>
            <button type="button" className="zx-admin-icon-button" onClick={() => void revalidate()} aria-label={t.refresh} title={t.refresh} disabled={loading}>
              <span aria-hidden="true" className={loading ? "zx-admin-spin" : ""}>↻</span>
            </button>
          </div>
        </div>
        {error && !data ? (
          <ErrorState message={t.loadError} retryLabel={t.retry} onRetry={() => void revalidate()} />
        ) : (
          <div className="zx-admin-kpis">
            {showSkeleton || !data ? (
              Array.from({ length: 4 }, (_, i) => (
                <article key={i} className="zx-admin-kpi">
                  <Skeleton height={44} width={44} radius={14} />
                  <div className="zx-admin-kpi__body"><Skeleton width="55%" /><Skeleton height={28} width="70%" /><Skeleton height={26} /></div>
                </article>
              ))
            ) : (
              <Kpis data={data} t={t} locale={locale} />
            )}
          </div>
        )}
        {data && <small className="zx-admin-muted">{fill(t.updatedAt, { t: formatTime(data.generatedAt, locale) })}{error ? ` · ${t.loadError}` : ""}</small>}
      </Card>

      <div className="zx-admin-overview__grid">
        <Card>
          <header className="zx-admin-card__head"><h2>{t.topPartners}</h2></header>
          {showSkeleton ? <SkeletonRows rows={5} /> : !data ? null : data.topPartners.length === 0 ? (
            <EmptyState message={t.emptyPartners} icon="store" />
          ) : (
            <ol className="zx-admin-list">
              {data.topPartners.map((p, i) => (
                <li key={p.organizationId}>
                  <b className="zx-admin-rank">{i + 1}</b>
                  {ORG_ART[p.type] ? <ServiceArt3D code={ORG_ART[p.type]} size={34} /> : <Art3D kind="store" size={34} />}
                  <span className="zx-admin-list__main"><b>{p.name}</b><small>{p.code} · {fill(t.orders, { n: formatNumber(p.orders, locale) })}</small></span>
                  <strong title={formatMoney(p.gmv, locale)}>{formatMoneyShort(p.gmv, locale)}</strong>
                </li>
              ))}
            </ol>
          )}
        </Card>
        <Card>
          <header className="zx-admin-card__head">
            <h2>{t.serviceOverview}</h2>
            <button type="button" className="zx-admin-link" onClick={onOpenServices}>{t.seeAll} ›</button>
          </header>
          {showSkeleton ? <SkeletonRows rows={5} /> : !data ? null : data.modules.length === 0 ? (
            <EmptyState message={t.emptyServices} icon="orders" />
          ) : (
            <ul className="zx-admin-list">
              {data.modules.map((m) => (
                <li key={m.code}>
                  <button type="button" className="zx-admin-list__row" onClick={() => onOpenModule(m.code)}>
                    <ModuleIcon code={m.code} />
                    <span className="zx-admin-list__main"><b>{moduleName(m, locale)}</b><small>{fill(t.orders, { n: formatNumber(m.orders, locale) })}</small></span>
                    <span className="zx-admin-list__value">
                      <strong title={formatMoney(m.gmv, locale)}>{formatMoneyShort(m.gmv, locale)}</strong>
                      <Trend value={m.gmv} previous={m.previousGmv} title={t.vsPrevious} />
                    </span>
                    <i className="zx-admin-chevron" aria-hidden="true">›</i>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

function Kpis({ data, t, locale }: { data: PlatformOverview; t: AdminCopy; locale: ZhaoXiLocale }) {
  const n = (v: number) => formatNumber(v, locale);
  const cards: { icon: Art3DKind; tone: string; label: string; value: string; title?: string; metric: Metric; note: string }[] = [
    { icon: "people", tone: "green", label: t.customers, value: n(data.customers.total), metric: data.customers, note: `+${n(data.customers.value)} ${t.newInPeriod}` },
    { icon: "store", tone: "violet", label: t.partners, value: n(data.partners.total), metric: data.partners, note: `+${n(data.partners.value)} ${t.newInPeriod}${data.partners.pending ? ` · ${fill(t.pendingPartners, { n: n(data.partners.pending) })}` : ""}` },
    { icon: "orders", tone: "blue", label: t.transactions, value: n(data.transactions.value), metric: data.transactions, note: fill(t.completedOrders, { n: n(data.transactions.completed) }) },
    { icon: "wallet", tone: "amber", label: t.gmv, value: formatMoneyShort(data.gmv.value, locale), title: formatMoney(data.gmv.value, locale), metric: data.gmv, note: t.gmvNote },
  ];
  return (
    <>
      {cards.map((c) => (
        <article key={c.label} className={`zx-admin-kpi zx-admin-kpi--${c.tone}`}>
          <span className="zx-admin-kpi__icon"><Art3D kind={c.icon} size={30} /></span>
          <div className="zx-admin-kpi__body">
            <small>{c.label}</small>
            <p><b title={c.title}>{c.value}</b><Trend value={c.metric.value} previous={c.metric.previous} title={t.vsPrevious} /></p>
            <span className="zx-admin-kpi__note">{c.note}</span>
            <Sparkline values={c.metric.daily} />
          </div>
        </article>
      ))}
    </>
  );
}
