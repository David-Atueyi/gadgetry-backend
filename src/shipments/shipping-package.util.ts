import { ConflictException, Logger } from '@nestjs/common';
import config from '../config/keys.js';
import { fromKobo, toKobo } from '../utils/money.js';
import type { ShipbubbleRateRequest } from './interfaces/shipbubble.interface.js';

const log = new Logger('ShippingPackage');

export interface ShippingLine {
  name: string;
  description?: string | null;
  /** Per-unit declared amount in NGN (decimal string or number). */
  unitAmountNgn: string | number;
  /** Per-unit weight in kg from OrderItem/Product snapshot. */
  weightKg?: number | null;
  /** Per-unit dimensions in cm from OrderItem/Product snapshot. */
  lengthCm?: number | null;
  widthCm?: number | null;
  heightCm?: number | null;
  quantity: number;
}

export interface BuildRatePayloadInput {
  senderAddressCode: number;
  receiverAddressCode: number;
  pickupDate: string;
  lines: ShippingLine[];
  deliveryInstructions?: string;
}

function positiveOrLegacy(value: number | null | undefined, legacy: number | undefined, label: string): number {
  if (value != null && Number.isFinite(value) && value > 0) return value;
  if (legacy != null && Number.isFinite(legacy) && legacy > 0) {
    log.warn(`Missing shipping snapshot for ${label}; using legacy SHIPBUBBLE_DEFAULT_* fallback`);
    return legacy;
  }
  throw new ConflictException(
    `Missing shipping snapshot (${label}) and no legacy fallback is configured; cannot request a ShipBubble rate`,
  );
}

/**
 * shipbubble.md §4 + §11 + addendum D/H:
 * - `unit_weight` is ONE unit's weight in kg (never multiplied by quantity).
 * - Package dimensions: max length, max width, sum(height * quantity).
 * - Values are NGN decimal strings; no invented `declared_value` request field.
 * - Legacy SHIPBUBBLE_DEFAULT_* values are used ONLY for missing historical snapshots, with a warning.
 * - Category is never auto-selected (no electronics default); it must be configured explicitly.
 */
export function buildRatePayload(input: BuildRatePayloadInput): ShipbubbleRateRequest {
  if (config.shipbubbleCategoryId == null || !Number.isFinite(config.shipbubbleCategoryId) || config.shipbubbleCategoryId <= 0) {
    throw new ConflictException('SHIPBUBBLE_CATEGORY_ID must be configured for ShipBubble rate requests');
  }
  if (!input.lines.length) {
    throw new ConflictException('No shipping lines available for rate request');
  }

  let maxLength = 0;
  let maxWidth = 0;
  let totalHeight = 0;

  const packageItems = input.lines.map((line) => {
    const quantity = Number(line.quantity);
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new ConflictException('Invalid shipping line quantity');
    }
    const weightKg = positiveOrLegacy(line.weightKg, config.shipbubbleDefaultWeightKg, 'weightKg');
    const lengthCm = positiveOrLegacy(line.lengthCm, config.shipbubbleDefaultLengthCm, 'lengthCm');
    const widthCm = positiveOrLegacy(line.widthCm, config.shipbubbleDefaultWidthCm, 'widthCm');
    const heightCm = positiveOrLegacy(line.heightCm, config.shipbubbleDefaultHeightCm, 'heightCm');
    maxLength = Math.max(maxLength, lengthCm);
    maxWidth = Math.max(maxWidth, widthCm);
    totalHeight += heightCm * quantity;
    return {
      name: line.name,
      description: line.description?.slice(0, 120) ?? line.name,
      unit_weight: String(weightKg),
      unit_amount: fromKobo(toKobo(line.unitAmountNgn)).toFixed(2),
      quantity: String(quantity),
    };
  });

  return {
    sender_address_code: input.senderAddressCode,
    reciever_address_code: input.receiverAddressCode,
    pickup_date: input.pickupDate,
    category_id: config.shipbubbleCategoryId,
    service_type: 'pickup',
    package_items: packageItems,
    package_dimension: {
      length: maxLength,
      width: maxWidth,
      height: Math.round(totalHeight * 100) / 100,
    },
    ...(input.deliveryInstructions ? { delivery_instructions: input.deliveryInstructions } : {}),
  };
}
