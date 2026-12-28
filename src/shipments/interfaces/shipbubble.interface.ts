/** Typed shapes from shipbubble.md. Fields not documented remain typed placeholders. */

export interface ShipbubbleAddressValidationRequest {
  name: string;
  email: string;
  phone: string;
  address: string;
  latitude?: number;
  longitude?: number;
}

export interface ShipbubbleValidatedAddress {
  name: string;
  email: string;
  phone: string;
  formatted_address: string;
  country: string;
  country_code: string;
  city: string;
  city_code?: string;
  state: string;
  state_code?: string;
  postal_code?: string;
  latitude?: number;
  longitude?: number;
  address_code: number;
}

export interface ShipbubbleRateRequest {
  sender_address_code: number;
  reciever_address_code: number;
  pickup_date: string;
  category_id: number;
  package_items: Array<{
    name: string;
    description?: string;
    unit_weight: string;
    unit_amount: string;
    quantity: string;
  }>;
  package_dimension: { length: number; width: number; height: number };
  service_type?: 'pickup' | 'dropoff';
  delivery_instructions?: string;
}

export interface ShipbubbleInsuranceRate {
  code: string;
  insurer: string;
  currency: string;
  insure_percentage: number;
  amount: number;
  policy_condition: string;
}

export interface ShipbubbleRate {
  courier_id?: string | number;
  courier_name?: string;
  service_code: string;
  service_type?: string;
  rate_card_amount?: number | string;
  rate_card_currency?: string;
  total?: number | string;
  currency?: string;
  vat?: number | string;
  discount?: number | string;
  insurance?: { code: string; fee: number | string } | null;
  pickup_eta?: string;
  pickup_eta_time?: string;
  delivery_eta?: string;
  delivery_eta_time?: string;
  tracking_level?: string;
  waybill?: string | null;
  [key: string]: unknown;
}

export interface ShipbubbleRatesResponse {
  request_token: string;
  couriers: ShipbubbleRate[];
  fastest_courier?: ShipbubbleRate;
  cheapest_courier?: ShipbubbleRate;
  checkout_data?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface ShipbubbleCreateShipmentRequest {
  request_token: string;
  service_code: string;
  courier_id: string | number;
  insurance_code?: string;
  is_cod_label?: boolean;
}

export interface ShipbubbleShipment {
  order_id: string;
  status: string;
  courier?: Record<string, unknown>;
  ship_from?: Record<string, unknown>;
  ship_to?: Record<string, unknown>;
  payment?: Record<string, unknown>;
  items?: unknown[];
  tracking_url?: string;
  tracking_code?: string;
  waybill_document?: string | null;
  date?: string;
  [key: string]: unknown;
}

export interface ShipbubbleLabelRecord {
  order_id: string;
  status: string;
  courier?: { name?: string; tracking_code?: string; tracking_message?: string | null; rider_info?: unknown };
  package_status?: Array<{ status: string; datetime: string }>;
  events?: unknown[];
  tracking_url?: string;
  waybill_document?: string | null;
  date?: string;
  [key: string]: unknown;
}

export interface ShipbubbleWebhookPayload {
  event: string;
  order_id: string;
  status: string;
  courier?: Record<string, unknown>;
  package_status?: unknown[];
  events?: unknown[];
  [key: string]: unknown;
}
