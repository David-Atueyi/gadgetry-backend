/** Typed request/response shapes from bachs.md. Unknown provider fields remain typed placeholders. */

export interface BachsCheckoutSessionRequest {
  pricing: { currency: 'NGN'; amount: string };
  reference: string;
  customer: { email: string; name?: string; phone_number?: string };
  success_url: string;
  cancel_url: string;
  metadata?: Record<string, string>;
  expires_in_minutes?: number;
  payment_method_types: ['NGN_CARD'];
}

export interface BachsCheckoutSessionResponse {
  checkout_id: string;
  checkout_url: string;
  status: string;
  expires_at: string;
  created_at: string;
  reference: string;
}

export interface BachsPaymentResponse {
  id: string;
  status: string;
  amount?: string;
  currency?: string;
  reference?: string;
  is_refundable?: boolean;
  processing_fee?: string | null;
  processing_fee_currency?: string | null;
  payment_method_details?: Record<string, unknown> | null;
  [key: string]: unknown;
}

export interface BachsRefundRequest {
  charge_id: string;
  reference: string;
  amount?: string;
  reason?: string;
  idempotency_key?: string;
  simulated_outcome?: 'success' | 'failed';
}

export interface BachsRefundResponse {
  refund_id: string;
  charge_id: string;
  reference: string;
  status: string;
  requested_amount?: string;
  refunded_amount?: string | null;
  refund_fee_amount?: string | null;
  fee_bearer?: string;
  reason?: string;
  [key: string]: unknown;
}

export interface BachsTransferRequest {
  destination: string;
  amount: string;
  currency: 'NGN';
  transfer_group: string;
  description?: string;
  /** Acting as the seller for a take-back transfer: X-Account-Id header. */
  fromAccountId?: string;
}

export interface BachsTransferResponse {
  id: string;
  source?: string;
  destination: string;
  amount: string;
  currency: string;
  status: 'paid' | 'pending' | string;
  kind: 'manual' | string;
  [key: string]: unknown;
}

export interface BachsPayoutRequest {
  destination: string;
  amount: string;
  reference: string;
  /** The connected account we act as (X-Account-Id). */
  accountId: string;
}

export interface BachsPayoutResponse {
  id: string;
  status: 'pending' | 'processing' | 'completed' | 'failed' | string;
  amount: string;
  currency?: string;
  fee?: string;
  total_debited?: string;
  destination: string;
  reference: string;
  failure_reason?: string | null;
  created_at?: string;
  [key: string]: unknown;
}

export interface BachsBalance {
  currency: string;
  available_balance: string;
  pending_balance: string;
}

export interface BachsBalancesResponse {
  balances: BachsBalance[];
  total_balance_usd?: string;
  pending_settlements_by_day?: unknown;
}

export interface BachsBankResolveResponse {
  resolved: boolean;
  account_name: string | null;
  account_number: string;
  message: string | null;
}

export interface BachsBank {
  code?: string;
  name?: string;
  [key: string]: unknown;
}

export interface BachsCreateConnectedAccountRequest {
  contact_email: string;
  display_name: string;
  first_name: string;
  last_name: string;
  country: 'NG';
  entity_type: 'individual' | 'company';
  capabilities: { payouts: { requested: true } };
  responsibilities: { losses: { collector: 'platform' } };
  dashboard: 'none';
}

export interface BachsConnectedAccountResponse {
  id: string;
  capabilities?: {
    payouts?: { status?: string };
    platform_transfers?: { status?: string };
  };
  [key: string]: unknown;
}

export interface BachsWebhookEvent<T = Record<string, unknown>> {
  id: string;
  type: string;
  created_at: string;
  organization_id?: string;
  account?: string;
  data: T;
}
