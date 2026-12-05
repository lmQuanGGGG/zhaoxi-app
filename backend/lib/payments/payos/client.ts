import type { PayosConfig } from "@/lib/payments/payos/config";
import { signPayosPaymentRequest, verifyPayosDataSignature } from "@/lib/payments/payos/signature";

// Thin HTTP client for the PayOS merchant API (v2). Every call is authenticated with
// x-client-id / x-api-key; PayOS answers HTTP 200 with { code, desc, data, signature },
// where code "00" means success.

export type PayosLinkStatus = "PENDING" | "PROCESSING" | "UNDERPAID" | "PAID" | "CANCELLED" | "EXPIRED" | "FAILED";

export type PayosCreatedLink = {
  bin: string;
  accountNumber: string;
  accountName: string;
  amount: number;
  description: string;
  orderCode: number;
  currency: string;
  paymentLinkId: string;
  status: PayosLinkStatus;
  checkoutUrl: string;
  /** VietQR payload: render it as a QR code; any Vietnamese banking app can scan it. */
  qrCode: string;
  expiredAt?: number | null;
};

export type PayosLinkInfo = {
  id: string;
  orderCode: number;
  amount: number;
  amountPaid: number;
  amountRemaining: number;
  status: PayosLinkStatus;
  createdAt: string;
  transactions: Array<Record<string, unknown>>;
  canceledAt?: string | null;
  cancellationReason?: string | null;
};

export type PayosCreateInput = {
  orderCode: number;
  amount: number;
  description: string;
  returnUrl: string;
  cancelUrl: string;
  /** Unix seconds. */
  expiredAt: number;
  buyerName?: string;
  buyerPhone?: string;
  items?: Array<{ name: string; quantity: number; price: number }>;
};

export class PayosApiError extends Error {
  constructor(readonly payosCode: string, readonly payosDesc: string, readonly httpStatus: number) {
    super(`PAYOS_API_${payosCode || httpStatus}`);
  }
  /** PayOS code 231: the orderCode is already used on this payment channel. */
  get orderCodeTaken() {
    return this.payosCode === "231";
  }
}

/** The request reached PayOS (or not) without a definite answer: the outcome is unknown. */
export class PayosNetworkError extends Error {
  constructor(cause: unknown) {
    super(`PAYOS_NETWORK_${cause instanceof Error ? cause.message : String(cause)}`.slice(0, 300));
  }
}

type Envelope<T> = { code?: string; desc?: string; data?: T | null; signature?: string };

export class PayosClient {
  constructor(private readonly config: PayosConfig, private readonly fetchImpl: typeof fetch = (...args) => fetch(...args)) {}

  private async call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<{ data: T; signature?: string }> {
    let response: Response;
    try {
      response = await this.fetchImpl(`${this.config.apiBaseUrl}${path}`, {
        method,
        headers: {
          "x-client-id": this.config.clientId,
          "x-api-key": this.config.apiKey,
          "content-type": "application/json",
          accept: "application/json",
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      throw new PayosNetworkError(error);
    }
    const text = await response.text();
    let envelope: Envelope<T> = {};
    try { envelope = JSON.parse(text) as Envelope<T>; } catch {}
    if (response.status >= 500) throw new PayosNetworkError(`HTTP_${response.status}`);
    if (!response.ok || envelope.code !== "00" || !envelope.data) {
      throw new PayosApiError(String(envelope.code || ""), String(envelope.desc || text.slice(0, 200)), response.status);
    }
    return { data: envelope.data, signature: envelope.signature };
  }

  private checkResponseSignature(data: unknown, signature: string | undefined, what: string) {
    // The response already came over TLS from PayOS for our API key; a mismatch is logged, not fatal,
    // so a new field PayOS adds to `data` cannot take payments down. Webhooks are enforced strictly.
    if (signature && !verifyPayosDataSignature(data, signature, this.config.checksumKey)) {
      console.warn(`[payos] ${what} response signature did not verify`);
    }
  }

  async createPaymentLink(input: PayosCreateInput): Promise<PayosCreatedLink> {
    const signature = signPayosPaymentRequest(input, this.config.checksumKey);
    const { data, signature: responseSignature } = await this.call<PayosCreatedLink>("POST", "/v2/payment-requests", { ...input, signature });
    this.checkResponseSignature(data, responseSignature, "create");
    return { ...data, orderCode: Number(data.orderCode), amount: Number(data.amount) };
  }

  async getPaymentLink(orderCode: number): Promise<PayosLinkInfo> {
    const { data, signature } = await this.call<PayosLinkInfo>("GET", `/v2/payment-requests/${encodeURIComponent(String(orderCode))}`);
    this.checkResponseSignature(data, signature, "get");
    return { ...data, orderCode: Number(data.orderCode), amount: Number(data.amount), amountPaid: Number(data.amountPaid || 0) };
  }

  async cancelPaymentLink(orderCode: number, cancellationReason?: string): Promise<PayosLinkInfo> {
    const { data, signature } = await this.call<PayosLinkInfo>(
      "POST",
      `/v2/payment-requests/${encodeURIComponent(String(orderCode))}/cancel`,
      cancellationReason ? { cancellationReason: cancellationReason.slice(0, 120) } : {},
    );
    this.checkResponseSignature(data, signature, "cancel");
    return { ...data, orderCode: Number(data.orderCode), amount: Number(data.amount), amountPaid: Number(data.amountPaid || 0) };
  }

  /** Registers the channel's webhook URL. PayOS calls it once with a test payload before accepting it. */
  async confirmWebhook(webhookUrl: string) {
    return (await this.call<Record<string, unknown>>("POST", "/confirm-webhook", { webhookUrl })).data;
  }
}
