import { sql } from "drizzle-orm";
import { serviceRequests } from "@/db/schema";

/**
 * A PayOS QR order reaches the store only once it is paid: until then it is the
 * customer's checkout, not an order. Every partner-facing list of orders filters
 * with this (orders list, kitchen queue, order chats); the store is alerted when
 * the payment lands (purposes/order-payment).
 */
export const visibleToStore = () =>
  sql`(coalesce(${serviceRequests.details}->>'paymentMethod', '') <> 'payos_qr' or coalesce(${serviceRequests.details}->>'paymentStatus', '') in ('paid', 'refunded'))`;
