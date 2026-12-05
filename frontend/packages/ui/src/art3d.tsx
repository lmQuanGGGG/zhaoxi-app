import { ART3D, MENU_GLOW, STATUS_GLOW, type Art3DKind } from "./art3d-data";
import { GlowBox, Svg3D, type Art3DProps } from "./svg3d";

export type { Art3DKind };
export type MenuArtKind = keyof typeof MENU_GLOW;
export type StatusArtKind = keyof typeof STATUS_GLOW;
export { ServiceArt3D, ServiceTile3D, servicePalette, type ServiceArtCode } from "./service-art";

/** A clay pictogram (bell, pin, card, wallet, store…), the same set the app uses instead of emoji. */
export function Art3D({ kind, ...rest }: Art3DProps & { kind: Art3DKind }) {
  return <Svg3D svg={ART3D[kind]} {...rest} />;
}

/** The app's `MenuArt`: a menu illustration on its blurred colour halo (profile / settings rows). */
export function MenuArt3D({ kind, size = 40, className }: { kind: MenuArtKind; size?: number; className?: string }) {
  return (
    <GlowBox color={MENU_GLOW[kind]} size={size} spread={1.35} className={className}>
      <Art3D kind={kind} size={Math.round(size * 0.86)} />
    </GlowBox>
  );
}

/** An order-status illustration (hourglass, cooking, delivery, medal…) on its halo, as on the app's order cards. */
export function StatusArt3D({ kind, size = 40, className }: { kind: StatusArtKind; size?: number; className?: string }) {
  return (
    <GlowBox color={STATUS_GLOW[kind]} size={size} opacity={0.3} spread={1.35} className={className}>
      <Art3D kind={kind} size={Math.round(size * 0.86)} />
    </GlowBox>
  );
}

const STAGE_ART: Record<string, StatusArtKind> = {
  preparing: "cooking", ready_for_pickup: "gift", courier_booked: "delivery", handed_off: "delivery", delivered: "medal", cancelled: "cancel",
};
const NOTE_ART: Record<string, StatusArtKind> = {
  PARTNER_ACCEPTED_FOOD_ORDER: "cooking", FOOD_PREPARING: "cooking", FOOD_READY_FOR_PICKUP: "gift", AUTO_READY_FOR_EXTERNAL_PICKUP: "gift",
  EXTERNAL_COURIER_BOOKED: "delivery", FOOD_HANDED_TO_COURIER: "delivery", EXTERNAL_DELIVERY_DELIVERED: "medal", FOOD_ORDER_CANCELLED: "cancel",
};
const DELIVERED_MODULES = new Set(["food", "market"]);
const UNPAID = new Set(["pending", "awaiting_payment"]);

/**
 * Which status illustration an order shows: fulfillment stage first, then the request status.
 * Same rules as the app (customer-mobile src/components/order-progress.tsx `statusArt`).
 */
export function orderStatusArt({ status, stage, note, moduleCode, paymentStatus }: { status: string; stage?: string; note?: string | null; moduleCode?: string | null; paymentStatus?: string }): StatusArtKind {
  if (status === "cancelled" || status === "rejected") return "cancel";
  if (status === "completed") return "medal";
  const fromStage = (stage && STAGE_ART[stage]) || (note && NOTE_ART[note]);
  if (fromStage) return fromStage;
  const food = moduleCode === "food";
  switch (status) {
    case "accepted": return food ? "cooking" : "gift";
    case "in_progress": return food ? "cooking" : moduleCode && DELIVERED_MODULES.has(moduleCode) ? "delivery" : "clipboard";
    case "waiting_customer": return paymentStatus && UNPAID.has(paymentStatus) ? "wallet" : "attention";
    default: return "hourglass";
  }
}
