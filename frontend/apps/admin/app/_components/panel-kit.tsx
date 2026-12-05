"use client";
import { useEffect, useMemo, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Art3D, ServiceArt3D, type Art3DKind, type ServiceArtCode } from "@zhaoxi/ui";
import { useZhaoXiLocale, type ZhaoXiLocale } from "@zhaoxi/i18n";
import { EmptyState, ErrorState, SkeletonRows } from "./ui";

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

/* ============================================================================================
 * One page pattern for every admin screen
 *
 *   <Page>
 *     <PageHeader title purpose primary? aside? />      title, one-line purpose, ≤ 1 primary action
 *     <KpiRow items />                                   ≤ 4 numbers the admin acts on
 *     <FilterBar search count total onClear>             search + selects, result count, clear
 *     <DataTable rows columns onRowClick rowActions />   sortable, dense, loading / error / empty
 *     <Drawer open onClose title>…</Drawer>              details and actions in a side panel
 *   </Page>
 * ========================================================================================== */

type KitCopy = {
  search: string;
  clear: string;
  results: string;
  resultsOf: string;
  close: string;
  loadError: string;
  retry: string;
  empty: string;
  noMatch: string;
  refresh: string;
  period: string;
  days: string;
  showMore: string;
  sortBy: string;
  actions: string;
};

const KIT: Record<ZhaoXiLocale, KitCopy> = {
  "vi-VN": {
    search: "Tìm kiếm",
    clear: "Xoá bộ lọc",
    results: "{n} kết quả",
    resultsOf: "{n} / {total}",
    close: "Đóng",
    loadError: "Không tải được dữ liệu. Kiểm tra mạng rồi thử lại.",
    retry: "Thử lại",
    empty: "Chưa có dữ liệu.",
    noMatch: "Không có kết quả khớp bộ lọc.",
    refresh: "Làm mới",
    period: "Khoảng thời gian",
    days: "{n} ngày",
    showMore: "Xem thêm {n}",
    sortBy: "Sắp xếp theo {c}",
    actions: "Thao tác",
  },
  "zh-CN": {
    search: "搜索",
    clear: "清除筛选",
    results: "{n} 条结果",
    resultsOf: "{n} / {total}",
    close: "关闭",
    loadError: "数据加载失败，请检查网络后重试。",
    retry: "重试",
    empty: "暂无数据。",
    noMatch: "没有符合筛选条件的结果。",
    refresh: "刷新",
    period: "时间范围",
    days: "{n} 天",
    showMore: "再显示 {n} 条",
    sortBy: "按{c}排序",
    actions: "操作",
  },
  "zh-TW": {
    search: "搜尋",
    clear: "清除篩選",
    results: "{n} 筆結果",
    resultsOf: "{n} / {total}",
    close: "關閉",
    loadError: "資料載入失敗，請檢查網路後重試。",
    retry: "重試",
    empty: "暫無資料。",
    noMatch: "沒有符合篩選條件的結果。",
    refresh: "重新整理",
    period: "時間範圍",
    days: "{n} 天",
    showMore: "再顯示 {n} 筆",
    sortBy: "依{c}排序",
    actions: "操作",
  },
  "en-US": {
    search: "Search",
    clear: "Clear filters",
    results: "{n} results",
    resultsOf: "{n} of {total}",
    close: "Close",
    loadError: "Could not load data. Check the connection and try again.",
    retry: "Retry",
    empty: "Nothing here yet.",
    noMatch: "Nothing matches these filters.",
    refresh: "Refresh",
    period: "Period",
    days: "{n} days",
    showMore: "Show {n} more",
    sortBy: "Sort by {c}",
    actions: "Actions",
  },
};

const fillKit = (template: string, values: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""));

/** The kit's own words in the current locale. */
export function useKitCopy(): KitCopy {
  const { locale } = useZhaoXiLocale();
  return KIT[locale] ?? KIT["vi-VN"];
}

/** Lower-case, without Vietnamese accents, so "nha hang" finds "Nhà hàng". */
export function foldText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

/** True when every word of the query appears in one of the fields (accent- and case-insensitive). */
export function matchesQuery(query: string, ...fields: Array<string | number | null | undefined>): boolean {
  const words = foldText(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const haystack = foldText(fields.filter((f) => f !== null && f !== undefined).join(" "));
  return words.every((w) => haystack.includes(w));
}

/** Screen wrapper: a single column with the page rhythm. */
export function Page({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`zx-page ${className}`}>{children}</div>;
}

/**
 * Page header: optional 3D icon, the title, one line on what the screen is for, then (on the right)
 * the period switch / refresh (`aside`) and at most one primary action.
 */
export function PageHeader({ icon, title, purpose, aside, primary }: { icon?: PanelIcon; title: ReactNode; purpose?: ReactNode; aside?: ReactNode; primary?: ReactNode }) {
  return (
    <header className="zx-page-head">
      {icon && <span className="zx-page-head__icon"><IconArt icon={icon} size={30} /></span>}
      <div className="zx-page-head__text">
        <h1>{title}</h1>
        {purpose && <p>{purpose}</p>}
      </div>
      {(aside || primary) && (
        <div className="zx-page-head__tools">
          {aside}
          {primary}
        </div>
      )}
    </header>
  );
}

export type Period = 7 | 30 | 90;

/** 7 / 30 / 90 days, the same switch on every screen that has a period. */
export function PeriodSwitch({ value, onChange }: { value: Period; onChange: (value: Period) => void }) {
  const k = useKitCopy();
  return (
    <Segmented<"7" | "30" | "90">
      label={k.period}
      value={String(value) as "7" | "30" | "90"}
      onChange={(v) => onChange(Number(v) as Period)}
      options={[7, 30, 90].map((n) => ({ value: String(n) as "7" | "30" | "90", label: fillKit(k.days, { n }) }))}
    />
  );
}

/** Round refresh button; spins while `busy`. */
export function RefreshButton({ onClick, busy = false }: { onClick: () => void; busy?: boolean }) {
  const k = useKitCopy();
  return (
    <button type="button" className="zx-admin-icon-button" onClick={onClick} aria-label={k.refresh} title={k.refresh} disabled={busy}>
      <span aria-hidden="true" className={busy ? "zx-admin-spin" : ""}>↻</span>
    </button>
  );
}

export type ButtonTone = "primary" | "secondary" | "danger" | "warning" | "quiet";

/** The one button of the admin: primary (green), secondary (white), danger, warning or quiet (text). */
export function Button({ tone = "secondary", size = "md", className = "", type = "button", ...rest }: { tone?: ButtonTone; size?: "sm" | "md" } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type={type} className={`zx-btn zx-btn--${tone} zx-btn--${size} ${className}`} {...rest} />;
}

export type KpiItem = {
  icon: PanelIcon;
  label: ReactNode;
  value: ReactNode;
  note?: ReactNode;
  /** Red value: something needs attention. */
  alert?: boolean;
  /** Clicking the tile applies a filter, e.g. shows only the overdue rows. */
  onClick?: () => void;
  active?: boolean;
};

/** At most four KPI tiles. Only numbers the admin acts on; a tile can filter the list below. */
export function KpiRow({ items }: { items: KpiItem[] }) {
  const shown = items.slice(0, 4);
  return (
    <div className="zx-kpis" style={{ ["--zx-kpi-count" as string]: String(shown.length) }}>
      {shown.map((item, i) => {
        const body = (
          <>
            <span className="zx-kpi__icon"><IconArt icon={item.icon} size={26} /></span>
            <span className="zx-kpi__body">
              <small>{item.label}</small>
              <b>{item.value}</b>
              {item.note && <em>{item.note}</em>}
            </span>
          </>
        );
        const cls = `zx-kpi${item.alert ? " zx-kpi--alert" : ""}${item.active ? " is-active" : ""}`;
        return item.onClick ? (
          <button key={i} type="button" className={cls} onClick={item.onClick} aria-pressed={item.active}>{body}</button>
        ) : (
          <div key={i} className={cls}>{body}</div>
        );
      })}
    </div>
  );
}

export type Option<T extends string = string> = { value: T; label: ReactNode };

/** A dropdown of the filter bar. The first option is "all" and makes the filter inactive. */
export function FilterSelect<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (value: T) => void; options: readonly Option<T>[] }) {
  return (
    <label className="zx-filter-select">
      <span className="zx-visually-hidden">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value as T)} aria-label={label}>
        {options.map((o) => <option key={o.value} value={o.value}>{typeof o.label === "string" ? o.label : o.value}</option>)}
      </select>
    </label>
  );
}

/**
 * Search box, the screen's filters (children), how many rows show and a clear-filters link.
 * `tabs` (optional) sits above as status tabs with counts, like a mail box.
 */
export function FilterBar({ query, onQuery, placeholder, children, count, total, onClear, tabs }: { query: string; onQuery: (value: string) => void; placeholder?: string; children?: ReactNode; count: number; total?: number; onClear?: () => void; tabs?: ReactNode }) {
  const k = useKitCopy();
  return (
    <div className="zx-filterbar">
      {tabs && <div className="zx-filterbar__tabs">{tabs}</div>}
      <div className="zx-filterbar__row">
        <label className="zx-filterbar__search">
          <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><circle cx="9" cy="9" r="6" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M14 14l4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
          <input type="search" value={query} onChange={(e) => onQuery(e.target.value)} placeholder={placeholder || k.search} aria-label={placeholder || k.search} />
        </label>
        {children}
        <span className="zx-filterbar__meta">
          <span className="zx-filterbar__count" aria-live="polite">{total != null && total !== count ? fillKit(k.resultsOf, { n: count, total }) : fillKit(k.results, { n: count })}</span>
          {onClear && <button type="button" className="zx-filterbar__clear" onClick={onClear}>{k.clear}</button>}
        </span>
      </div>
    </div>
  );
}

export type BadgeTone = "green" | "amber" | "red" | "grey" | "blue" | "violet";

/** Status pill. */
export function Badge({ tone = "grey", children, title }: { tone?: BadgeTone; children: ReactNode; title?: string }) {
  return <span className={`zx-badge zx-badge--${tone}`} title={title}>{children}</span>;
}

export type Column<T> = {
  key: string;
  header: ReactNode;
  /** Plain-text header, used for the sort button label and for the phone layout. */
  label?: string;
  render: (row: T) => ReactNode;
  /** Makes the column sortable. */
  sortValue?: (row: T) => string | number | null | undefined;
  align?: "start" | "end" | "center";
  width?: string;
  /** Leave out of the phone layout. */
  hideOnPhone?: boolean;
  /** The row's title: full width on phones. */
  primary?: boolean;
};

export type SortState = { key: string; dir: "asc" | "desc" };

/**
 * Dense, sortable table that becomes a card list on phones. Click a row to open its drawer;
 * `rowActions` renders on the right and does not open the drawer. Shows skeletons while loading,
 * an error with retry, or the empty message. Long lists show 50 rows and a "show more" button.
 */
export function DataTable<T>({
  rows,
  columns,
  rowKey,
  onRowClick,
  rowActions,
  selectedKey,
  initialSort,
  loading = false,
  error = false,
  onRetry,
  emptyMessage,
  emptyIcon = "clipboard",
  filtered = false,
  pageSize = 50,
  rowTone,
}: {
  rows: readonly T[];
  columns: readonly Column<T>[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  rowActions?: (row: T) => ReactNode;
  selectedKey?: string | null;
  initialSort?: SortState;
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
  emptyMessage?: string;
  emptyIcon?: Art3DKind;
  /** True when a filter is on, so the empty state says "nothing matches" instead of "nothing yet". */
  filtered?: boolean;
  pageSize?: number;
  rowTone?: (row: T) => "alert" | "muted" | undefined;
}) {
  const k = useKitCopy();
  const [sort, setSort] = useState<SortState | undefined>(initialSort);
  const [limit, setLimit] = useState(pageSize);

  const sorted = useMemo(() => {
    const column = sort && columns.find((c) => c.key === sort.key);
    if (!sort || !column?.sortValue) return rows;
    const value = column.sortValue;
    const factor = sort.dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const x = value(a);
      const y = value(b);
      if (x == null && y == null) return 0;
      if (x == null) return 1;
      if (y == null) return -1;
      if (typeof x === "number" && typeof y === "number") return (x - y) * factor;
      return String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: "base" }) * factor;
    });
  }, [rows, columns, sort]);

  const toggleSort = (key: string) =>
    setSort((s) => (s?.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "desc" }));

  if (loading && !rows.length) {
    return <div className="zx-table-card"><SkeletonRows rows={6} height={44} /></div>;
  }
  if (error && !rows.length) {
    return <div className="zx-table-card"><ErrorState message={k.loadError} retryLabel={k.retry} onRetry={onRetry} /></div>;
  }
  if (!rows.length) {
    return <div className="zx-table-card"><EmptyState message={filtered ? k.noMatch : emptyMessage || k.empty} icon={filtered ? "search" : emptyIcon} /></div>;
  }

  const visible = sorted.slice(0, limit);
  return (
    <div className="zx-table-card">
      <div className="zx-table-scroll">
        <table className={`zx-table${onRowClick ? " zx-table--clickable" : ""}`}>
          <thead>
            <tr>
              {columns.map((c) => {
                const active = sort?.key === c.key;
                return (
                  <th key={c.key} scope="col" style={{ width: c.width, textAlign: c.align === "end" ? "right" : c.align === "center" ? "center" : undefined }} aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : undefined} className={c.hideOnPhone ? "zx-hide-phone" : undefined}>
                    {c.sortValue ? (
                      <button type="button" className={`zx-table__sort${active ? " is-active" : ""}`} onClick={() => toggleSort(c.key)} title={fillKit(k.sortBy, { c: c.label || "" })}>
                        {c.header}
                        <i aria-hidden="true">{active ? (sort.dir === "asc" ? "↑" : "↓") : "↕"}</i>
                      </button>
                    ) : (
                      c.header
                    )}
                  </th>
                );
              })}
              {rowActions && <th scope="col" className="zx-table__actions-head"><span className="zx-visually-hidden">{k.actions}</span></th>}
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => {
              const key = rowKey(row);
              const tone = rowTone?.(row);
              return (
                <tr
                  key={key}
                  className={`${selectedKey === key ? "is-selected" : ""}${tone ? ` is-${tone}` : ""}`}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  onKeyDown={onRowClick ? (e) => { if (e.key === "Enter" && e.target === e.currentTarget) onRowClick(row); } : undefined}
                  tabIndex={onRowClick ? 0 : undefined}
                >
                  {columns.map((c) => (
                    <td key={c.key} data-label={c.label || (typeof c.header === "string" ? c.header : "")} className={`${c.primary ? "is-primary" : ""}${c.hideOnPhone ? " zx-hide-phone" : ""}${c.align === "end" ? " zx-num" : ""}`} style={{ textAlign: c.align === "end" ? "right" : c.align === "center" ? "center" : undefined }}>
                      {c.render(row)}
                    </td>
                  ))}
                  {rowActions && (
                    <td className="zx-table__actions" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                      {rowActions(row)}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {sorted.length > limit && (
        <div className="zx-table-more">
          <Button tone="quiet" onClick={() => setLimit((n) => n + pageSize)}>{fillKit(k.showMore, { n: Math.min(pageSize, sorted.length - limit) })}</Button>
        </div>
      )}
    </div>
  );
}

/** Name over a muted second line, the usual first cell of a row. */
export function CellTitle({ title, sub, badge }: { title: ReactNode; sub?: ReactNode; badge?: ReactNode }) {
  return (
    <span className="zx-cell-title">
      <b>{title}{badge && <> {badge}</>}</b>
      {sub && <small>{sub}</small>}
    </span>
  );
}

/**
 * Side panel for one record: details, history and its actions. Closes on Escape, on the backdrop
 * and on ×. The page behind stays where it was, so the admin keeps their place in the list.
 */
export function Drawer({ open, onClose, title, subtitle, badge, children, footer, wide = false }: { open: boolean; onClose: () => void; title: ReactNode; subtitle?: ReactNode; badge?: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const k = useKitCopy();
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);
  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div className="zx-drawer-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <aside className={`zx-drawer${wide ? " zx-drawer--wide" : ""}`} role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : undefined}>
        <header className="zx-drawer__head">
          <div className="zx-drawer__title">
            <h2>{title}{badge && <> {badge}</>}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button ref={closeRef} type="button" className="zx-drawer__close" onClick={onClose} aria-label={k.close} title={k.close}>×</button>
        </header>
        <div className="zx-drawer__body">{children}</div>
        {footer && <footer className="zx-drawer__foot">{footer}</footer>}
      </aside>
    </div>,
    // Inside the app root, so the admin's control styles (scoped to .zx-admin-app) still apply.
    document.querySelector(".zx-admin-app") ?? document.body,
  );
}

/** A titled block inside a drawer. */
export function DrawerSection({ title, aside, children }: { title: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="zx-dsection">
      <header><h3>{title}</h3>{aside}</header>
      {children}
    </section>
  );
}

/** Label / value pairs in two columns: the drawer's replacement for a wall of tiles. */
export function DetailList({ items }: { items: Array<[ReactNode, ReactNode] | null | false | undefined> }) {
  return (
    <dl className="zx-details">
      {items.filter(Boolean).map((item, i) => {
        const [label, value] = item as [ReactNode, ReactNode];
        return (
          <div key={i}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        );
      })}
    </dl>
  );
}

/** Form field: label above, optional hint below. */
export function Field({ label, hint, children, wide = false }: { label: ReactNode; hint?: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <label className={`zx-field${wide ? " zx-field--wide" : ""}`}>
      <span className="zx-field__label">{label}</span>
      {children}
      {hint && <small className="zx-field__hint">{hint}</small>}
    </label>
  );
}

export function FormGrid({ children }: { children: ReactNode }) {
  return <div className="zx-form-grid">{children}</div>;
}

/** One-line banner above a list, for something that needs attention now. */
export function Notice({ tone = "amber", children, action }: { tone?: "amber" | "red" | "green" | "blue"; children: ReactNode; action?: ReactNode }) {
  return (
    <div className={`zx-notice zx-notice--${tone}`} role={tone === "red" ? "alert" : "status"}>
      <Art3D kind={tone === "green" ? "check" : "attention"} size={22} />
      <div className="zx-notice__text">{children}</div>
      {action && <div className="zx-notice__action">{action}</div>}
    </div>
  );
}

/** White card with a small heading: a settings block or a secondary list on a page. */
export function Section({ title, sub, aside, children, className = "" }: { title?: ReactNode; sub?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`zx-section ${className}`}>
      {(title || aside) && (
        <header className="zx-section__head">
          <div>{title && <h2>{title}</h2>}{sub && <p>{sub}</p>}</div>
          {aside}
        </header>
      )}
      {children}
    </section>
  );
}

/** Short inline message after an action: saved / failed. */
export function InlineStatus({ tone, children }: { tone: "ok" | "error"; children: ReactNode }) {
  return <span role="status" className={`zx-inline-status zx-inline-status--${tone}`}>{children}</span>;
}
