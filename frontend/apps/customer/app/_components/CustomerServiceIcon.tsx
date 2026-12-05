import { ServiceArt3D } from "@zhaoxi/ui/service-art";

/**
 * A service module's clay 3D illustration, drawn from the ZhaoXi app's own SVG art
 * (frontend/packages/ui, generated from customer-mobile/src/ui/service-icons.tsx). Inline SVG: no image request.
 */
export function CustomerServiceIcon({
  serviceId,
  className,
  size = 48,
}: {
  serviceId?: string;
  className?: string;
  size?: number;
}) {
  return <ServiceArt3D code={serviceId} size={size} className={className} />;
}
