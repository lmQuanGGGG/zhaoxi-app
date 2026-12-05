"use client";
import type { ReactNode } from "react";
import { Art3D, ServiceArt3D, type Art3DKind, type ServiceArtCode } from "@zhaoxi/ui";

// Presentation pieces shared by the admin panels, in the look of the overview page:
// clay 3D icons instead of emoji, KPI tiles as borderless white cards on a soft shadow,
// a frosted "liquid glass" segmented control (or a thin underline) instead of pill rows,
// one accent colour (--zx-green). Logic stays in each panel; these only draw.

/** A clay pictogram (`"chart"`) or a service illustration (`{ service: "food" }`). */
export type PanelIcon = Art3DKind | { service: ServiceArtCode };

export function IconArt({ icon, size, title }: { icon: PanelIcon; size: number; title?: string }) {
  return typeof icon === "string" ? <Art3D kind={icon} size={size} title={title} /> : <ServiceArt3D code={icon.service} size={size} title={title} />;
}

/** Panel heading: a 3D icon on a soft tile, the title, then optional notes and actions on the right. */
export function PanelHead({ icon, title, sub, level = 1, actions, children }: { icon: PanelIcon; title: ReactNode; sub?: ReactNode; level?: 1 | 2; actions?: ReactNode; children?: ReactNode }) {
  const Heading = level === 1 ? "h1" : "h2";
  return (
    <header className={`zx-admin-phead zx-admin-phead--h${level}`}>
      <span className="zx-admin-phead__icon"><IconArt icon={icon} size={level === 1 ? 32 : 26} /></span>
      <div className="zx-admin-phead__text">
        <Heading>{title}</Heading>
        {sub && <p>{sub}</p>}
        {children}
      </div>
      {actions && <div className="zx-admin-phead__actions">{actions}</div>}
    </header>
  );
}

/** Title of a block inside a panel: small 3D icon + bold label (replaces "📋 Queue"). */
export function SectionTitle({ icon, children, className = "" }: { icon: PanelIcon; children: ReactNode; className?: string }) {
  return (
    <b className={`zx-admin-stitle ${className}`}>
      <IconArt icon={icon} size={22} />
      <span>{children}</span>
    </b>
  );
}

/** One KPI: white borderless tile, soft shadow, a small 3D icon, label and value. */
export function Stat({ icon, label, value, note, alert = false }: { icon: PanelIcon; label: ReactNode; value: ReactNode; note?: ReactNode; alert?: boolean }) {
  return (
    <div className={`zx-admin-stat${alert ? " zx-admin-stat--alert" : ""}`}>
      <span className="zx-admin-stat__icon"><IconArt icon={icon} size={24} /></span>
      <span className="zx-admin-stat__body">
        <small title={typeof label === "string" ? label : undefined}>{label}</small>
        <b>{value}</b>
        {note && <em>{note}</em>}
      </span>
    </div>
  );
}

/** Responsive row of `Stat` tiles. `min` is the narrowest a tile may get before the row wraps. */
export function StatGrid({ children, min = 150, className = "" }: { children: ReactNode; min?: number; className?: string }) {
  return <div className={`zx-admin-stats ${className}`} style={{ gridTemplateColumns: `repeat(auto-fit, minmax(min(${min}px, 100%), 1fr))` }}>{children}</div>;
}

export type SegmentOption<T extends string> = { value: T; label: ReactNode; icon?: PanelIcon; count?: number };

/**
 * View or filter switch. `glass` is the frosted segmented control of the overview (short sets);
 * `underline` is a row of plain tabs with a thin green line under the current one (longer sets).
 */
export function Segmented<T extends string>({ value, options, onChange, label, variant = "glass", className = "" }: { value: T; options: readonly SegmentOption<T>[]; onChange: (value: T) => void; label: string; variant?: "glass" | "underline"; className?: string }) {
  return (
    <div className={`${variant === "glass" ? "zx-admin-segment zx-admin-segment--panel" : "zx-admin-tabs"} ${className}`} role="tablist" aria-label={label}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button key={o.value} type="button" role="tab" aria-selected={on} className={on ? "is-active" : ""} onClick={() => onChange(o.value)}>
            {o.icon && <IconArt icon={o.icon} size={18} />}
            <span>{o.label}</span>
            {o.count != null && o.count > 0 && <em className="zx-admin-count">{o.count}</em>}
          </button>
        );
      })}
    </div>
  );
}

/** Small inline 3D mark in running text, in place of ✓ / ⚠ glyphs. */
export function Mark({ kind, size = 15, title }: { kind: Art3DKind; size?: number; title?: string }) {
  return <Art3D kind={kind} size={size} title={title} className="zx-admin-mark" />;
}
