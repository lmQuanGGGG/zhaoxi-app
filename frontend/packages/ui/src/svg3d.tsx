import { useId, type CSSProperties, type ReactNode } from "react";

const base: CSSProperties = { display: "inline-block", flex: "0 0 auto", width: "1.3em", height: "1.3em", lineHeight: 0, verticalAlign: "-0.28em" };

export type Art3DProps = { size?: number; title?: string; style?: CSSProperties; className?: string };

/**
 * Inline SVG markup from the generated *-data.ts files (no image request, crisp at any size).
 * Sized in em by default so an icon matches the text it sits in; `size` (px) fixes it. Decorative unless `title` is given.
 */
export function Svg3D({ svg, size, title, style, className }: Art3DProps & { svg: string }) {
  const box = size ? { width: size, height: size, verticalAlign: "middle" } : null;
  // Gradient ids are shared by every copy of an icon. When the first copy sits in a hidden
  // element (a collapsed sidebar, an inactive tab), browsers resolve url(#id) to it and the
  // visible copies lose their fills, so each copy gets ids of its own.
  const scope = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const html = svg.replace(/zx3d-/g, `zx3d-${scope}-`).replace("<svg ", '<svg width="100%" height="100%" ');
  return (
    <span
      className={className ? `zx-art3d ${className}` : "zx-art3d"}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      style={{ ...base, ...box, ...style }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

/**
 * The app's borderless "SoftGlow": a blurred halo of `color` behind an illustration instead of a hard tile.
 * Pure CSS (radial gradient), so it costs nothing to paint.
 */
export function GlowBox({ color, size, opacity = 0.32, spread = 1.32, className, children }: { color: string; size: number; opacity?: number; spread?: number; className?: string; children: ReactNode }) {
  const a = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, "0");
  const halo = `radial-gradient(circle at 50% 52%, ${color}${a(opacity)} 0%, ${color}${a(opacity * 0.45)} 27%, ${color}00 50%)`;
  const inset = `${(-(spread - 1) / 2) * 100}%`;
  return (
    <span className={className ? `zx-glow ${className}` : "zx-glow"} style={{ position: "relative", display: "inline-flex", alignItems: "center", justifyContent: "center", width: size, height: size, flex: "0 0 auto" }}>
      <span aria-hidden="true" style={{ position: "absolute", inset, background: halo, pointerEvents: "none" }} />
      <span style={{ position: "relative", display: "inline-flex" }}>{children}</span>
    </span>
  );
}
