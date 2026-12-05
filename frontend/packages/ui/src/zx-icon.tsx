import type { CSSProperties } from "react";
import { ZX_CART_MARKUP, ZX_ICON_PATHS, type ZxIconName } from "./zx-icon-data";

export type { ZxIconName };

type Props = { size?: number | string; strokeWidth?: number; className?: string; style?: CSSProperties; title?: string; /** Fill the shape too (a chosen heart, a given star). */ filled?: boolean };

/**
 * The app's stroke glyphs (customer-mobile `ZxIcon`) for the web: same paths, drawn in `currentColor`.
 * Without `size` the CSS of the caller decides the box (the web's existing icon slots keep working).
 */
export function ZxIcon({ name, size, strokeWidth = 1.85, className, style, title, filled }: Props & { name: ZxIconName }) {
  return (
    <svg className={className} style={style} width={size} height={size} viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true} focusable="false">
      {ZX_ICON_PATHS[name].map((d) => <path key={d} d={d} />)}
    </svg>
  );
}

/** The app's cart glyph. */
export function ZxCartIcon({ size, strokeWidth = 1.85, className, style }: Props) {
  return <svg className={className} style={style} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: ZX_CART_MARKUP }} />;
}
