// Registers ZhaoXi's webhook URL on the PayOS payment channel whose keys are in the environment.
//   node scripts/payos-confirm-webhook.mjs                 → https://<ZHAOXI_BACKEND_PUBLIC_URL>/api/payos/webhook
//   node scripts/payos-confirm-webhook.mjs https://x/api/payos/webhook
// PayOS sends a test delivery to the URL first, so deploy the backend before running this.
// A channel has ONE webhook URL: running this on a channel shared with another project replaces
// that project's webhook. Use a channel created for ZhaoXi (docs/PAYOS.md).
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });
dotenv.config();
const clientId = process.env.PAYOS_CLIENT_ID?.trim();
const apiKey = process.env.PAYOS_API_KEY?.trim();
if (!clientId || !apiKey) throw new Error("PAYOS_CLIENT_ID and PAYOS_API_KEY are required");
const origin = (process.env.ZHAOXI_BACKEND_PUBLIC_URL || "https://zhaoxi-app-puce.vercel.app").trim().replace(/\/+$/, "");
const webhookUrl = process.argv[2] || `${origin}/api/payos/webhook`;
const base = (process.env.PAYOS_API_BASE_URL || "https://api-merchant.payos.vn").replace(/\/+$/, "");
const response = await fetch(`${base}/confirm-webhook`, {
  method: "POST",
  headers: { "x-client-id": clientId, "x-api-key": apiKey, "content-type": "application/json" },
  body: JSON.stringify({ webhookUrl }),
});
const body = await response.json().catch(() => ({}));
if (body.code !== "00") {
  console.error(`PayOS refused ${webhookUrl}: ${body.code || response.status} ${body.desc || ""}`);
  process.exit(1);
}
console.log(`PayOS webhook set to ${webhookUrl}`);
