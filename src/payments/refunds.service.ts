import { BadRequestException, ConflictException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Payment } from './entities/payment.entity.js';
import { PaymentStatus } from './enums/payment-status.enum.js';
import { BachsService } from './bachs.service.js';
import { fromKobo } from '../utils/money.js';

export interface RefundOutcome {
  refunded: boolean;
  refundId?: string;
  skipped?: string;
  error?: string;
}

/**
 * bachs.md §2.1.3 + §8: one refund per payment until sandbox proves otherwise,
 * and refunds are asynchronous. All provider calls happen outside DB transactions.
 * A failed refund NEVER marks the order refunded; only refund.paid (or a verified
 * provider status) changes final order state.
 */
@Injectable()
export class RefundsService {
  private readonly log = new Logger(RefundsService.name);

  constructor(
    @InjectRepository(Payment) private readonly payments: Repository<Payment>,
    private readonly bachs: BachsService,
  ) {}

  async initiate(
    paymentId: string,
    amountKobo: number,
    reason: string,
    idempotencyKey: string,
  ): Promise<RefundOutcome> {
    const payment = await this.payments.findOne({ where: { id: paymentId } });
    if (!payment) throw new BadRequestException('Payment not found');
    if (payment.status !== PaymentStatus.Paid) {
      return { refunded: false, skipped: 'payment_not_paid' };
    }
    if (!payment.chargeId) {
      throw new BadRequestException('No Bachs charge on this payment');
    }
    if (amountKobo <= 0 || !Number.isFinite(amountKobo)) {
      throw new BadRequestException('Refund amount must be positive');
    }
    if (
      payment.refundStatus === 'paid' ||
      payment.refundStatus === 'success' ||
      payment.refundStatus === 'processing'
    ) {
      // Bachs §8.2: assume one refund per payment; separate seller checkouts
      // isolate the allowance between sellers, not within one seller order.
      return { refunded: false, skipped: 'refund_already_initiated' };
    }

    // bachs.md §8.1: check is_refundable before requesting a refund. Only a
    // definitive false blocks; provider lookup errors are non-fatal.
    try {
      const providerPayment = await this.bachs.getPayment(payment.chargeId);
      if (providerPayment?.is_refundable === false) {
        throw new ConflictException('This payment is not refundable through Bachs');
      }
    } catch (e: any) {
      if (e instanceof ConflictException) throw e;
      this.log.warn(`Could not check refundability for charge ${payment.chargeId}: ${e?.message ?? e}`);
    }

    // bachs.md §8.6: after a previous failed/uncertain attempt, check existing
    // refunds by charge before issuing another POST /v1/refunds.
    if (payment.refundAttempts > 0) {
      try {
        const existing: any = await this.bachs.getRefundsByCharge(payment.chargeId);
        const items = Array.isArray(existing?.items)
          ? existing.items
          : Array.isArray(existing?.refunds)
            ? existing.refunds
            : Array.isArray(existing)
              ? existing
              : [];
        if (items.length > 0) {
          const status = String(items[0]?.status ?? 'processing');
          await this.payments.update(payment.id, {
            refundReference: items[0]?.refund_id ? String(items[0].refund_id) : payment.refundReference,
            refundStatus: status === 'success' || status === 'paid' ? 'paid' : status,
            failureReason: null,
          });
          return { refunded: false, skipped: 'refund_already_exists_at_provider' };
        }
      } catch (e: any) {
        this.log.warn(`Could not check refunds by charge ${payment.chargeId}: ${e?.message ?? e}`);
      }
    }

    try {
      const result = await this.bachs.refund(
        {
          charge_id: payment.chargeId,
          reference: `ref_${payment.orderId?.replace(/-/g, '') ?? payment.id.replace(/-/g, '')}_${idempotencyKey.replace(/[^a-zA-Z0-9]/g, '').slice(-24)}`,
          amount: fromKobo(amountKobo).toFixed(2),
          reason: reason.slice(0, 200),
          idempotency_key: idempotencyKey,
        },
        idempotencyKey,
      );
      await this.payments.update(payment.id, {
        refundReference: result?.refund_id ?? null,
        refundStatus: result?.status ?? 'processing',
        refundAttempts: (payment.refundAttempts ?? 0) + 1,
        failureReason: null,
      });
      return { refunded: true, refundId: result?.refund_id };
    } catch (e: any) {
      this.log.error(`Bachs refund failed for payment ${payment.id}: ${e?.message ?? e}`);
      await this.payments.update(payment.id, {
        refundStatus: 'failed',
        refundAttempts: (payment.refundAttempts ?? 0) + 1,
        failureReason: String(e?.message ?? e).slice(0, 255),
      });
      return { refunded: false, error: String(e?.message ?? e) };
    }
  }
}
