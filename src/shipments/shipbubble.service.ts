import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import config from '../config/keys.js';
import type {
  ShipbubbleAddressValidationRequest,
  ShipbubbleCreateShipmentRequest,
  ShipbubbleInsuranceRate,
  ShipbubbleLabelRecord,
  ShipbubbleRateRequest,
  ShipbubbleRatesResponse,
  ShipbubbleShipment,
  ShipbubbleValidatedAddress,
} from './interfaces/shipbubble.interface.js';

@Injectable()
export class ShipbubbleService {
  private readonly log = new Logger(ShipbubbleService.name);

  private get baseUrl() {
    if (!config.shipbubbleApiBaseUrl) throw new Error('SHIPBUBBLE_API_BASE_URL is not set');
    return config.shipbubbleApiBaseUrl.replace(/\/+$/, '');
  }

  private get apiKey() {
    if (!config.shipbubbleApiKey)
      throw new Error('SHIPBUBBLE_API_KEY is not configured');
    return config.shipbubbleApiKey;
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
        ...((init.headers as Record<string, string> | undefined) ?? {}),
      },
    });
    const text = await res.text();
    let body: any = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text;
    }
    if (!res.ok) {
      this.log.warn(
        `ShipBubble ${init.method ?? 'GET'} ${path} failed: ${res.status} ${text}`,
      );
      const err: any = new Error(`ShipBubble request failed (${res.status}): ${body?.message ?? text}`);
      err.status = res.status;
      err.body = body;
      throw err;
    }
    return (body?.data ?? body) as T;
  }

  /** shipbubble.md §3: POST /shipping/address/validate */
  async validateAddress(
    payload: ShipbubbleAddressValidationRequest,
  ): Promise<ShipbubbleValidatedAddress> {
    return this.request<ShipbubbleValidatedAddress>('/shipping/address/validate', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  /** shipbubble.md §3: GET /shipping/address/{address_code} */
  async getAddress(addressCode: number | string) {
    return this.request<ShipbubbleValidatedAddress>(
      `/shipping/address/${encodeURIComponent(String(addressCode))}`,
    );
  }

  /** shipbubble.md §4: POST /shipping/fetch_rates */
  async getRates(payload: ShipbubbleRateRequest): Promise<ShipbubbleRatesResponse> {
    return this.request<ShipbubbleRatesResponse>('/shipping/fetch_rates', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  /** shipbubble.md §4: POST /shipping/fetch_rates/{service_codes} */
  async getSelectedCourierRates(
    serviceCodes: string[],
    payload: ShipbubbleRateRequest,
  ) {
    return this.request<ShipbubbleRatesResponse>(
      `/shipping/fetch_rates/${encodeURIComponent(serviceCodes.join(','))}`,
      { method: 'POST', body: JSON.stringify(payload) },
    );
  }

  /** shipbubble.md §4: PATCH /shipping/fetch_rates/request_token */
  async editRequestTokenContactDetails(payload: {
    request_token: string;
    sender_name: string;
    sender_phone: string;
    reciever_name: string;
    reciever_phone: string;
  }) {
    return this.request<unknown>('/shipping/fetch_rates/request_token', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  }

  /** shipbubble.md §10: GET /shipping/insurance_rates?request_token=... */
  async getInsuranceRates(requestToken: string): Promise<ShipbubbleInsuranceRate[]> {
    return this.request<ShipbubbleInsuranceRate[]>(
      `/shipping/insurance_rates?request_token=${encodeURIComponent(requestToken)}`,
    );
  }

  /** shipbubble.md §5: POST /shipping/labels */
  async createShipment(
    payload: ShipbubbleCreateShipmentRequest,
  ): Promise<ShipbubbleShipment> {
    return this.request<ShipbubbleShipment>('/shipping/labels', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  /** shipbubble.md §6: POST /shipping/labels/cancel/{order_id} (scheduled only) */
  async cancelShipment(orderId: string) {
    return this.request<{ status: string; message: string }>(
      `/shipping/labels/cancel/${encodeURIComponent(orderId)}`,
      { method: 'POST' },
    );
  }

  /** shipbubble.md §7: GET /shipping/labels (paginated). Kept for admin/debug use; stale poll uses list endpoint. */
  async listShipments(params?: Record<string, string | number | undefined>) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params ?? {})) {
      if (v !== undefined && v !== null) qs.set(k, String(v));
    }
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return this.request<{ results: ShipbubbleLabelRecord[]; pagination?: Record<string, number> }>(
      `/shipping/labels${suffix}`,
    );
  }

  /**
   * Addendum A / shipbubble.md: GET /shipping/labels/list/{order_ids}
   * Comma-separated SB IDs, max 50 per request. Use for lookups, stale polling,
   * and uncertain-create reconciliation. Do not page through /shipping/labels.
   */
  async listShipmentsByOrderIds(orderIds: string[]): Promise<ShipbubbleLabelRecord[]> {
    const ids = [...new Set(orderIds.filter(Boolean))];
    if (!ids.length) return [];
    const out: ShipbubbleLabelRecord[] = [];
    for (let i = 0; i < ids.length; i += 50) {
      const batch = ids.slice(i, i + 50);
      const res = await this.request<{ results: ShipbubbleLabelRecord[] } | ShipbubbleLabelRecord[]>(
        `/shipping/labels/list/${batch.map(encodeURIComponent).join(',')}`,
      );
      const results = Array.isArray(res) ? res : (res?.results ?? []);
      out.push(...results);
    }
    return out;
  }

  /** Single shipment lookup via documented list/{order_ids} endpoint (max 50, we pass 1). */
  async findShipment(orderId: string): Promise<ShipbubbleLabelRecord | null> {
    const results = await this.listShipmentsByOrderIds([orderId]);
    return results.find((s) => String(s.order_id) === String(orderId)) ?? null;
  }

  /**
   * shipbubble.md §9 + addendum F: POST /shipping/labels/webhooks/{order_id}
   * Sandbox-only simulator. Posts to the Test Webhook URL configured in the
   * ShipBubble dashboard; it must still pass normal signature verification and
   * webhook processing (no separate state-update path).
   */
  async simulateWebhook(orderId: string, statusCode: string) {
    const allowed = ['pending', 'confirmed', 'picked_up', 'in_transit', 'completed', 'cancelled'];
    if (!allowed.includes(statusCode)) {
      throw new Error(`Unsupported ShipBubble simulator status: ${statusCode}`);
    }
    return this.request<unknown>(
      `/shipping/labels/webhooks/${encodeURIComponent(orderId)}`,
      { method: 'POST', body: JSON.stringify({ status_code: statusCode }) },
    );
  }

  /**
   * shipbubble.md §9 + addendum C: x-ship-signature is HMAC-SHA512 of the RAW
   * request body using SHIPBUBBLE_API_KEY as key. No separate webhook secret.
   * Encoding is unconfirmed: accept hex first, then base64, constant-time compare.
   * Fail closed (401) when the API key is missing or signature is invalid.
   * Lock to the confirmed encoding after sandbox simulator verification.
   */
  verifyWebhookSignature(
    rawBody: Buffer,
    headers: Record<string, string | string[] | undefined>,
  ): void {
    const secret = config.shipbubbleApiKey;
    if (!secret) {
      this.log.error(
        'SHIPBUBBLE_API_KEY is not configured; rejecting webhook (fail-closed)',
      );
      throw new UnauthorizedException(
        'Webhook signature verification is not configured',
      );
    }
    const h = (name: string) => {
      const v = headers[name.toLowerCase()] ?? headers[name];
      return Array.isArray(v) ? v[0] : v;
    };
    const sig = h('x-ship-signature')?.trim();
    if (!sig)
      throw new UnauthorizedException('Missing ShipBubble webhook signature');

    const expectedHex = createHmac('sha512', secret).update(rawBody).digest('hex');
    const expectedBase64 = createHmac('sha512', secret).update(rawBody).digest('base64');
    // Accept common provider forms: plain hex, plain base64, optional sha512= prefix.
    const candidates = [sig, sig.replace(/^sha512=/i, '')];
    const ok = candidates.some(
      (candidate) =>
        safeBufferEqual(expectedHex, candidate, 'hex') ||
        safeBufferEqual(expectedBase64, candidate, 'base64'),
    );
    if (!ok) throw new UnauthorizedException('Invalid ShipBubble webhook signature');
  }
}

function safeBufferEqual(expected: string, actual: string, encoding: 'hex' | 'base64'): boolean {
  try {
    const a = Buffer.from(expected, encoding);
    const b = Buffer.from(actual, encoding);
    if (a.length !== b.length || a.length === 0) return false;
    return timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
