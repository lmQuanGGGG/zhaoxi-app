import { SERVICE_ART, SERVICE_PALETTES, type ServiceArtCode } from "./service-art-data";
import { GlowBox, Svg3D, type Art3DProps } from "./svg3d";

export type { ServiceArtCode };
export { SERVICE_PALETTES };

const BRAND = { tint: "#ECFDF5", accent: "#0FAF7A" };

function artFor(code?: string | null): string {
  return (code && (SERVICE_ART as Record<string, string>)[code]) || SERVICE_ART.default;
}

/** Tint + accent of a service module (brand green for unknown codes), as the app paints them. */
export function servicePalette(code?: string | null): { tint: string; accent: string } {
  return (code && (SERVICE_PALETTES as Record<string, { tint: string; accent: string }>)[code]) || BRAND;
}

/** A service illustration (food, housing, car-rental, visa, translation, travel, market…); unknown codes get the app's fallback art. */
export function ServiceArt3D({ code, ...rest }: Art3DProps & { code?: ServiceArtCode | string | null }) {
  return <Svg3D svg={artFor(code)} {...rest} />;
}

/** The app's `ServiceTile`: the illustration floating on a soft halo of its accent colour, no tile edge. */
export function ServiceTile3D({ code, size = 48, glow = true, className }: { code?: string | null; size?: number; glow?: boolean; className?: string }) {
  if (!glow || size < 30) return <ServiceArt3D code={code} size={size} className={className} />;
  return (
    <GlowBox color={servicePalette(code).accent} size={size} opacity={0.26} spread={1.3} className={className}>
      <ServiceArt3D code={code} size={Math.round(size * 0.9)} />
    </GlowBox>
  );
}
