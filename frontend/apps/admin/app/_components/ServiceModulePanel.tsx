"use client";
import { useCallback } from "react";
import { useZhaoXiLocale } from "@zhaoxi/i18n";
import { useClientSWR } from "../_lib/client-cache";
import { adminCopy, fill, formatMoney, formatMoneyShort, formatNumber, formatTime } from "../_lib/admin-copy";
import { loadOverview, moduleName, ModuleIcon, type PlatformOverview } from "./AdminOverview";
import { Card, EmptyState, ErrorState, Skeleton, SkeletonRows, Trend } from "./ui";
import { Stat } from "./panel-kit";

type RequestRow = {
  id: string;
  requestCode: string;
  status: string;
  title: string;
  customerName: string;
  organizationName: string | null;
  moduleCode: string;
  details: Record<string, unknown> | null;
  createdAt: string;
};

/** Modules that have a page of their own in the admin; the rest are listed under "other services". */
export const MODULES_WITH_PAGE = ["food", "housing", "travel", "car-rental", "visa", "translation"];

function amountOf(details: Record<string, unknown> | null) {
  const d = details || {};
  for (const key of ["totalAmount", "quotedAmount", "itemSubtotal"]) {
    const v = Number(d[key]);
    if (d[key] !== undefined && d[key] !== null && d[key] !== "" && Number.isFinite(v)) return v;
  }
  return null;
}

async function loadRequests(code: string, locale: string): Promise<RequestRow[]> {
  const response = await fetch(`/api/platform-requests?module=${encodeURIComponent(code)}&locale=${locale}`, { cache: "no-store" });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.ok) throw new Error(body?.error?.code || `HTTP_${response.status}`);
  return (body.data || []) as RequestRow[];
}

/** One service module (car rental, visa, interpretation…): 30-day figures and its latest requests. */
export default function ServiceModulePanel({ code, title, onOpenModule }: { code: string | null; title: string; onOpenModule?: (code: string) => void }) {
  const { locale } = useZhaoXiLocale();
  const t = adminCopy(locale);
  // Same cache key as the 30-day overview, so switching between them costs no request.
  const overview = useClientSWR<PlatformOverview>("admin-overview:30", useCallback(() => loadOverview(30), []), { ttlMs: 30_000 });
  const requests = useClientSWR<RequestRow[]>(code ? `admin-module-requests:${code}:${locale}` : null, useCallback(() => loadRequests(code || "", locale), [code, locale]), { ttlMs: 20_000 });
  const stats = code ? overview.data?.modules.find((m) => m.code === code) : undefined;
  const others = overview.data?.modules.filter((m) => !MODULES_WITH_PAGE.includes(m.code)) || [];

  return (
    <div className="zx-admin-stack">
      <Card className="zx-admin-module-head">
        <ModuleIcon code={code || "market"} size={52} />
        <div>
          <h1>{stats ? moduleName(stats, locale) : title}</h1>
          <p>{code ? t.moduleSub : t.otherModulesHint}</p>
        </div>
      </Card>

      {code ? (
        <>
          <div className="zx-admin-mini-kpis">
            {overview.loading && !overview.data ? (
              <><Card><Skeleton width="50%" /><Skeleton height={28} width="60%" /></Card><Card><Skeleton width="50%" /><Skeleton height={28} width="60%" /></Card></>
            ) : overview.error && !overview.data ? (
              <Card><ErrorState message={t.loadError} retryLabel={t.retry} onRetry={() => void overview.revalidate()} /></Card>
            ) : (
              <>
                <Stat icon="orders" label={t.moduleOrders} value={formatNumber(stats?.orders ?? 0, locale)} note={<Trend value={stats?.orders ?? 0} previous={stats?.previousOrders ?? 0} title={t.vsPrevious} />} />
                <Stat icon="wallet" label={t.moduleGmv} value={<span title={formatMoney(stats?.gmv ?? 0, locale)}>{formatMoneyShort(stats?.gmv ?? 0, locale)}</span>} note={<Trend value={stats?.gmv ?? 0} previous={stats?.previousGmv ?? 0} title={t.vsPrevious} />} />
              </>
            )}
          </div>
          <Card>
            <header className="zx-admin-card__head"><h2>{t.recentRequests}</h2></header>
            {requests.loading && !requests.data ? <SkeletonRows rows={5} /> : requests.error && !requests.data ? (
              <ErrorState message={t.loadError} retryLabel={t.retry} onRetry={() => void requests.revalidate()} />
            ) : !requests.data?.length ? (
              <EmptyState message={t.emptyRequests} />
            ) : (
              <ul className="zx-admin-list">
                {requests.data.slice(0, 30).map((r) => {
                  const amount = amountOf(r.details);
                  return (
                    <li key={r.id}>
                      <span className="zx-admin-list__main">
                        <b>{r.title}</b>
                        <small>{r.requestCode} · {r.customerName} · {r.organizationName || t.unassigned} · {formatTime(r.createdAt, locale)}</small>
                      </span>
                      <span className="zx-admin-list__value">
                        {amount !== null && <strong>{formatMoney(amount, locale)}</strong>}
                        <span className={`zx-admin-status zx-admin-status--${r.status}`}>{t.status[r.status] || r.status}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </>
      ) : (
        <Card>
          {overview.loading && !overview.data ? <SkeletonRows rows={4} /> : overview.error && !overview.data ? (
            <ErrorState message={t.loadError} retryLabel={t.retry} onRetry={() => void overview.revalidate()} />
          ) : others.length === 0 ? (
            <EmptyState message={t.emptyServices} />
          ) : (
            <ul className="zx-admin-list">
              {others.map((m) => (
                <li key={m.code}>
                  <button type="button" className="zx-admin-list__row" onClick={() => onOpenModule?.(m.code)} disabled={!onOpenModule}>
                    <ModuleIcon code={m.code} />
                    <span className="zx-admin-list__main"><b>{moduleName(m, locale)}</b><small>{fill(t.orders, { n: formatNumber(m.orders, locale) })}</small></span>
                    <span className="zx-admin-list__value"><strong>{formatMoneyShort(m.gmv, locale)}</strong><Trend value={m.gmv} previous={m.previousGmv} title={t.vsPrevious} /></span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}
