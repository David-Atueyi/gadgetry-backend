import { BadRequestException, Injectable, Logger, InternalServerErrorException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import config from '../config/keys.js';
import { koboToBachsAmount } from '../utils/money.js';
import type {
  BachsConnectedAccountResponse,
  BachsCreateConnectedAccountRequest,
  BachsBalancesResponse,
  BachsBank,
  BachsBankResolveResponse,
  BachsCheckoutSessionRequest,
  BachsCheckoutSessionResponse,
  BachsPaymentResponse,
  BachsPayoutRequest,
  BachsPayoutResponse,
  BachsRefundRequest,
  BachsRefundResponse,
  BachsTransferRequest,
  BachsTransferResponse,
} from './interfaces/bachs.interface.js';

@Injectable()
export class BachsService {
  private readonly log = new Logger(BachsService.name);

  private get baseUrl() {
    if (!config.bachsApiBaseUrl) throw new Error('BACHS_API_BASE_URL is not configured');
    return config.bachsApiBaseUrl.replace(/\/+$/, '');
  }

  private get secret() {
    if (!config.bachsSecretKey) throw new Error('BACHS_SECRET_KEY is not configured');
    return config.bachsSecretKey;
  }

  private async request<T>(
    path: string,
    init: RequestInit & { idempotencyKey?: string; accountId?: string } = {},
  ): Promise<T> {
    const { idempotencyKey, accountId, ...fetchInit } = init;
    const method = (fetchInit.method ?? 'GET').toUpperCase();
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.secret}`,
      'Content-Type': 'application/json',
      ...((fetchInit.headers as Record<string, string>) ?? {}),
    };
    if (accountId) headers['X-Account-Id'] = accountId;
    // Bachs docs section 1: send Idempotency-Key on every POST and PATCH.
    if (method === 'POST' || method === 'PATCH') {
      if (!idempotencyKey) throw new Error('Bachs write requests require an idempotencyKey');
      headers['Idempotency-Key'] = idempotencyKey;
    }
    const res = await fetch(`${this.baseUrl}${path}`, { ...fetchInit, headers });
    const text = await res.text();
    let body: any = null;
    try { body = text ? JSON.parse(text) : null; } catch { body = text; }
    if (!res.ok) {
      const code = body?.error_code ?? 'UNKNOWN';
      this.log.warn(`Bachs ${method} ${path} failed: ${res.status} ${code} ${text}`);
      const err: any = new Error(`Bachs request failed (${res.status} ${code})`);
      err.status = res.status;
      err.code = code;
      err.body = body;
      err.retryAfter = res.headers.get('Retry-After');
      throw err;
    }
    return body as T;
  }

  /** bachs.md §4: POST /v1/checkout-sessions; NGN_CARD only; never send transfer_data/X-Account-Id. */
  async createCheckoutSession(
    input: Omit<BachsCheckoutSessionRequest, 'payment_method_types'>,
    idempotencyKey: string,
  ): Promise<BachsCheckoutSessionResponse> {
    const payload: BachsCheckoutSessionRequest = {
      ...input,
      payment_method_types: ['NGN_CARD'],
    };
    return this.request<BachsCheckoutSessionResponse>('/v1/checkout-sessions', {
      method: 'POST',
      body: JSON.stringify(payload),
      idempotencyKey,
    });
  }

  async getCheckoutSession(checkoutId: string) {
    return this.request<BachsCheckoutSessionResponse>(
      `/v1/checkout-sessions/${encodeURIComponent(checkoutId)}`,
    );
  }

  /** bachs.md §5: GET /v1/payments/{payment_id}. */
  async getPayment(paymentId: string): Promise<BachsPaymentResponse> {
    return this.request<BachsPaymentResponse>(`/v1/payments/${encodeURIComponent(paymentId)}`);
  }

  /** bachs.md §8: POST /v1/refunds (one refund per payment assumed). */
  async refund(input: BachsRefundRequest, idempotencyKey?: string): Promise<BachsRefundResponse> {
    return this.request<BachsRefundResponse>('/v1/refunds', {
      method: 'POST',
      body: JSON.stringify(input),
      idempotencyKey: idempotencyKey ?? input.idempotency_key,
    });
  }

  /** bachs.md §8: GET /v1/refunds/by-charge/{payment_id} before retrying uncertain refunds. */
  async getRefundsByCharge(chargeId: string): Promise<unknown> {
    return this.request(`/v1/refunds/by-charge/${encodeURIComponent(chargeId)}`);
  }

  /** bachs.md §6: POST /v1/transfers (platform -> connected account, or seller -> self). */
  async transfer(input: BachsTransferRequest, idempotencyKey: string): Promise<BachsTransferResponse> {
    const { fromAccountId, ...body } = input;
    return this.request<BachsTransferResponse>('/v1/transfers', {
      method: 'POST',
      body: JSON.stringify(body),
      idempotencyKey,
      accountId: fromAccountId,
    });
  }

  /** bachs.md §7: POST /v1/payouts with X-Account-Id and Idempotency-Key. */
  async createPayout(input: BachsPayoutRequest, idempotencyKey: string): Promise<BachsPayoutResponse> {
    const { accountId, ...body } = input;
    return this.request<BachsPayoutResponse>('/v1/payouts', {
      method: 'POST',
      body: JSON.stringify(body),
      idempotencyKey,
      accountId,
    });
  }

  async getPayout(payoutId: string, accountId?: string): Promise<BachsPayoutResponse> {
    return this.request<BachsPayoutResponse>(`/v1/payouts/${encodeURIComponent(payoutId)}`, { accountId });
  }

  /** bachs.md §10: GET /v1/balances (optionally with X-Account-Id). */
  async getBalances(accountId?: string): Promise<BachsBalancesResponse> {
    return this.request<BachsBalancesResponse>('/v1/balances', { accountId });
  }

  async getNgnAvailableBalance(accountId?: string): Promise<number> {
    const res = await this.getBalances(accountId);
    const ngn = res.balances?.find((b) => b.currency === 'NGN');
    return ngn ? koboToBachsAmountToKobo(ngn.available_balance) : 0;
  }

  /** bachs.md §3: POST /v1/misc/bank-accounts/resolve. */
  async resolveBankAccount(input: { account_number: string; bank_code: string; country: 'NG' | 'GH' }, idempotencyKey = `bank-resolve-${input.bank_code}-${input.account_number}`): Promise<BachsBankResolveResponse> {
    return this.request<BachsBankResolveResponse>('/v1/misc/bank-accounts/resolve', {
      method: 'POST',
      body: JSON.stringify(input),
      idempotencyKey,
    });
  }

  async listBanks(): Promise<BachsBank[]> {
    return this.request<BachsBank[]>('/v1/reference/banks');
  }

  /** bachs.md §3: POST /v1/accounts with Idempotency-Key seller-<sellerId>. Gate on capabilities.payouts.status === 'active'. */
  async createConnectedAccount(
    input: BachsCreateConnectedAccountRequest,
    idempotencyKey: string,
  ): Promise<BachsConnectedAccountResponse> {
    return this.request<BachsConnectedAccountResponse>('/v1/accounts', {
      method: 'POST',
      body: JSON.stringify(input),
      idempotencyKey,
    });
  }

  /** bachs.md §3 Option B: POST /v1/accounts/{account_id} to attach a bank payout destination. */
  async upsertPayoutDestination(
    accountId: string,
    input: { account_number: string; account_name: string; bank_code: string },
    idempotencyKey: string,
  ): Promise<unknown> {
    return this.request(`/v1/accounts/${encodeURIComponent(accountId)}`, {
      method: 'POST',
      body: JSON.stringify({
        fields: {
          payout_destination: {
            currency: 'NGN',
            type: 'bank_account',
            ...input,
          },
        },
      }),
      idempotencyKey,
    });
  }

  /** bachs.md §3: POST /v1/payouts/destinations with X-Account-Id once the account is live. */
  async createPayoutDestination(
    accountId: string,
    input: { currency: 'NGN'; type: 'bank_account'; account_number: string; account_name: string; bank_code: string },
    idempotencyKey: string,
  ): Promise<{ id?: string; is_usable?: boolean; [key: string]: unknown }> {
    return this.request('/v1/payouts/destinations', {
      method: 'POST',
      body: JSON.stringify(input),
      idempotencyKey,
      accountId,
    });
  }

  /** bachs.md §11: HMAC-SHA256 over "{timestamp}.{raw_body}", hex, constant-time compare, 300s skew. */
  verifyWebhookSignature(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): void {
    const secrets = [...new Set([config.bachsWebhookSecret, ...(config.bachsWebhookSecrets ?? [])].filter(Boolean) as string[])];
    if (!secrets.length) {
      this.log.error('BACHS_WEBHOOK_SECRET is not configured; rejecting webhook (fail-closed)');
      throw new InternalServerErrorException('Webhook signature verification is not configured');
    }

    const h = (name: string) => {
      const v = headers[name.toLowerCase()] ?? headers[name];
      return Array.isArray(v) ? v[0] : v;
    };

    const v2 = h('x-bachs-signature-v2');
    const v1 = h('x-bachs-signature');
    const tsHeader = h('x-bachs-timestamp');

    if (v2) {
      const parts = Object.fromEntries(
        v2.split(',').map((p) => {
          const idx = p.indexOf('=');
          return idx === -1 ? [p, ''] : [p.slice(0, idx).trim(), p.slice(idx + 1).trim()];
        }),
      );
      const timestamp = Number(parts.t);
      if (!Number.isFinite(timestamp)) throw new BadRequestException('Invalid webhook timestamp');
      this.assertFresh(timestamp);
      const sigs = v2
        .split(',')
        .map((p) => p.trim())
        .filter((p) => p.startsWith('v1='))
        .map((p) => p.slice(3));
      const ok = sigs.some((sig) =>
        secrets.some((secret) => safeHexEqual(this.sign(timestamp, rawBody, secret), sig)),
      );
      if (!ok) throw new BadRequestException('Invalid webhook signature');
      return;
    }

    if (v1 && tsHeader) {
      const timestamp = Number(tsHeader);
      if (!Number.isFinite(timestamp)) throw new BadRequestException('Invalid webhook timestamp');
      this.assertFresh(timestamp);
      const ok = secrets.some((secret) => safeHexEqual(this.sign(timestamp, rawBody, secret), v1));
      if (!ok) throw new BadRequestException('Invalid webhook signature');
      return;
    }

    throw new BadRequestException('Missing webhook signature');
  }

  private sign(timestamp: number, rawBody: Buffer, secret: string): string {
    const message = Buffer.concat([Buffer.from(`${timestamp}.`, 'utf8'), rawBody]);
    return createHmac('sha256', secret).update(message).digest('hex');
  }

  private assertFresh(timestampSeconds: number, toleranceSeconds = 300) {
    const age = Math.abs(Date.now() / 1000 - timestampSeconds);
    if (age > toleranceSeconds) throw new BadRequestException('Stale webhook timestamp');
  }
}

function koboToBachsAmountToKobo(decimal: string): number {
  // Use string parsing, never floats.
  const [naira, kobo = ''] = decimal.split('.');
  return Number(naira) * 100 + Number(kobo.padEnd(2, '0').slice(0, 2));
}

function safeHexEqual(expectedHex: string, actualHex: string): boolean {
  try {
    const a = Buffer.from(expectedHex, 'hex');
    const b = Buffer.from(actualHex, 'hex');
    if (a.length !== b.length || a.length === 0) return false;
    return timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
