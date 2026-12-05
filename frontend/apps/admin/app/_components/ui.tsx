"use client";
import type { CSSProperties, ReactNode } from "react";
import { Art3D } from "@zhaoxi/ui";

// Small building blocks of the admin look: borderless cards on soft shadows, skeletons while
// loading, an error card with retry, an explicit empty state, sparklines from real series.

export function Card({ children, className = "", style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  return <section className={`zx-admin-card ${className}`} style={style}>{children}</section>;
}

export function Skeleton({ height = 14, width = "100%", radius = 10 }: { height?: number; width?: number | string; radius?: number }) {
  return <span className="zx-admin-skeleton" style={{ height, width, borderRadius: radius }} aria-hidden="true" />;
}

export function SkeletonRows({ rows = 4, height = 44 }: { rows?: number; height?: number }) {
  return (
    <div className="zx-admin-skeleton-rows" aria-busy="true">
      {Array.from({ length: rows }, (_, i) => <Skeleton key={i} height={height} radius={14} />)}
    </div>
  );
}

export function ErrorState({ message, retryLabel, onRetry }: { message: string; retryLabel: string; onRetry?: () => void }) {
  return (
    <div className="zx-admin-state zx-admin-state--error" role="alert">
      <Art3D kind="attention" size={40} />
      <p>{message}</p>
      {onRetry && <button type="button" className="zx-admin-pill" onClick={onRetry}>{retryLabel}</button>}
    </div>
  );
}

export function EmptyState({ message, icon = "clipboard" }: { message: string; icon?: Parameters<typeof Art3D>[0]["kind"] }) {
  return (
    <div className="zx-admin-state">
      <Art3D kind={icon} size={44} />
      <p>{message}</p>
    </div>
  );
}

/** Line of a daily series; flat when every value is 0, nothing when there is no series. */
export function Sparkline({ values, label }: { values: number[]; label?: string }) {
  if (values.length < 2) return null;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const points = values.map((v, i) => {
    const x = (i / (values.length - 1)) * 100;
    const y = max === min ? 22 : 26 - ((v - min) / span) * 22;
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  });
  return (
    <svg className="zx-admin-spark" viewBox="0 0 100 28" preserveAspectRatio="none" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <polyline points={`0,28 ${points.join(" ")} 100,28`} className="zx-admin-spark__area" />
      <polyline points={points.join(" ")} className="zx-admin-spark__line" />
    </svg>
  );
}

/**
 * Change against the previous period, or nothing when the base is too small to mean anything:
 * 1 → 23 orders is "+2200%", which reads as news but is noise. `minBase` is the smallest previous
 * value worth comparing with (10 by default; pass a money amount for revenue); changes beyond
 * ±500% are hidden for the same reason.
 */
export function Trend({ value, previous, title, minBase = 10 }: { value: number; previous: number; title: string; minBase?: number }) {
  if (previous <= 0 || previous < minBase) return null;
  const change = ((value - previous) / previous) * 100;
  if (Math.abs(change) >= 500) return null;
  const tone = change > 0.05 ? "up" : change < -0.05 ? "down" : "flat";
  const text = `${change > 0 ? "+" : ""}${change.toFixed(1)}%`;
  return <em className={`zx-admin-trend zx-admin-trend--${tone}`} title={title}>{tone === "up" ? "▲" : tone === "down" ? "▼" : "•"} {text}</em>;
}
