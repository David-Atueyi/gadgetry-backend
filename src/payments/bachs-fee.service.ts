import { Injectable } from '@nestjs/common';
import { toKobo } from '../utils/money.js';

/**
 * Source of truth for processing fees is collection.succeeded.data.processing_fee
 * (bachs.md §5/§13). This fallback is ONLY for the confirmed Nigerian card
 * checkout method (NGN_CARD: 2%, capped at NGN 2,000). Unknown or unsupported
 * methods MUST NOT be estimated. No USD->NGN conversion or invented dispute fees.
 */
@Injectable()
export class BachsFeeService {
  estimateProcessingFeeKobo(amountKobo: number, method: string): number | null {
    const m = String(method ?? '').toLowerCase();
    if (!m.includes('ngn_card') && !m.includes('ngn-card') && !(m.includes('card') && !m.includes('bank') && !m.includes('opay') && !m.includes('international'))) {
      return null;
    }
    return Math.min(Math.round(amountKobo * 0.02), toKobo(2000));
  }
}
