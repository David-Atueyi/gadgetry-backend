import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, LessThanOrEqual, Repository } from 'typeorm';
import { ReturnRequest } from './entities/return-request.entity.js';
import { ReturnFaultParty, ReturnStatus } from './enums/return.enum.js';
import { Order } from '../orders/entities/order.entity.js';
import { OrderItem } from '../orders/entities/order-item.entity.js';
import type { AuthUser } from '../auth/interfaces/auth-user.interface.js';
import { canReturn } from './return-policy.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { safeNotify, safeNotifyRole } from '../utils/safe-notify.js';
import { formatNgn } from '../utils/money.js';
import config from '../config/keys.js';
import { LedgerEntry } from '../ledger/entities/ledger-entry.entity.js';
import { LedgerEntryStatus, LedgerEntryType } from '../ledger/enums/ledger.enum.js';
import { Payment } from '../payments/entities/payment.entity.js';
import { RefundsService } from '../payments/refunds.service.js';
import { ShipbubbleService } from '../shipments/shipbubble.service.js';
import { ReturnShipmentService } from '../shipments/return-shipment.service.js';
import { Shipment } from '../shipments/entities/shipment.entity.js';
import { ShipmentStatus } from '../shipments/enums/shipment.enum.js';
import { OrderStatus } from '../orders/enums/order-status.enum.js';
import type { NotifyInput } from '../notifications/interfaces/notification.interface.js';
import type { Role } from '../users/entities/user.entity.js';

type NotifyTask =
  | { kind: 'user'; userId: string; input: NotifyInput }
  | { kind: 'role'; role: Role; input: NotifyInput };

interface RefundPlan {
  rr: ReturnRequest;
  item: OrderItem;
  order: Order;
  payment: Payment;
  grossRefund: number;
  processingFeeShare: number;
  platformFeeAbsorbed: number;
  returnShippingKobo: number;
  returnShippingPaidBy: string | null;
  faultParty: ReturnFaultParty;
  refundKobo: number;
}

@Injectable()
export class ReturnsService {
  private readonly log = new Logger(ReturnsService.name);

  constructor(
    @InjectRepository(ReturnRequest) private readonly returns: Repository<ReturnRequest>,
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    @InjectRepository(OrderItem) private readonly items: Repository<OrderItem>,
    @InjectRepository(Payment) private readonly payments: Repository<Payment>,
    @InjectRepository(Shipment) private readonly shipments: Repository<Shipment>,
    @InjectRepository(LedgerEntry) private readonly ledger: Repository<LedgerEntry>,
    private readonly ds: DataSource,
    private readonly notifications: NotificationsService,
    private readonly refunds: RefundsService,
    private readonly shipbubble: ShipbubbleService,
    private readonly returnShipments: ReturnShipmentService,
  ) {}

  async createReturn(
    user: AuthUser,
    input: {
      orderItemId: string;
      reason: any;
      quantity: number;
      description?: string;
      photos: string[];
      unusedConfirmed: boolean;
    },
  ) {
    if (!input.photos?.length) throw new BadRequestException('At least one photo is required');
    if (input.photos.length > 6) throw new BadRequestException('Maximum 6 photos allowed');
    if (input.reason === 'changed_mind' && !input.unusedConfirmed) {
      throw new BadRequestException('You must confirm the item is unused and in original packaging');
    }

    const notifyTasks: NotifyTask[] = [];
    const saved = await this.ds.transaction(async (m) => {
      const item = await m.getRepository(OrderItem).findOne({
        where: { id: input.orderItemId },
        relations: { order: true },
      });
      if (!item) throw new NotFoundException('Order item not found');
      if (item.order.buyerId !== user.id) throw new ForbiddenException();
      if (
        item.order.status !== OrderStatus.Delivered &&
        item.order.status !== OrderStatus.Completed &&
        item.order.status !== OrderStatus.PartiallyRefunded
      ) {
        throw new BadRequestException('Order has not been delivered yet.');
      }
      const open = await m.getRepository(ReturnRequest).createQueryBuilder('r')
        .where('r.orderItemId = :id', { id: item.id })
        .andWhere('r.status NOT IN (:...closed)', {
          closed: [ReturnStatus.Rejected, ReturnStatus.Closed, ReturnStatus.Refunded],
        })
        .getOne();
      if (open) throw new BadRequestException('A return request already exists for this item');

      const eligibility = canReturn(
        {
          deliveredAt: item.order.deliveredAt,
          returnPolicy: item.returnPolicy as any,
          refundedQuantity: item.refundedQuantity,
          quantity: item.quantity,
        },
        input.reason,
        new Date(),
        input.quantity,
      );
      if (!eligibility.ok) throw new BadRequestException(eligibility.reason);

      const isFault = input.reason !== 'changed_mind';
      const lowValue =
        Number(item.unitPriceKobo) * input.quantity < config.lowValueReturnThresholdKobo;
      const status = lowValue && isFault ? ReturnStatus.AwaitingSeller : ReturnStatus.Requested;
      const sellerRespondBy =
        status === ReturnStatus.AwaitingSeller
          ? new Date(Date.now() + config.sellerDecisionDefaultHours * 60 * 60 * 1000)
          : null;

      const rr = m.getRepository(ReturnRequest).create({
        orderItemId: item.id,
        buyerId: user.id,
        sellerId: item.order.sellerId,
        reason: input.reason,
        faultParty: isFault ? ReturnFaultParty.Seller : ReturnFaultParty.Buyer,
        photos: input.photos,
        status,
        decisionNote: null,
        adminId: null,
        returnShipmentId: null,
        refundKobo: '0',
        returnShippingKobo: '0',
        returnShippingPaidBy: null,
        lostProcessingFeeKobo: '0',
        unusedConfirmed: !!input.unusedConfirmed,
        quantity: input.quantity,
        description: input.description ?? null,
        sellerRespondBy,
        appealCount: 0,
        refundFailureReason: null,
      });
      const created = await m.getRepository(ReturnRequest).save(rr);

      notifyTasks.push({
        kind: 'role',
        role: 'admin',
        input: {
          type: 'return.requested',
          title: 'New return request',
          body: 'A return needs review.'.slice(0, 120),
          data: { returnId: created.id, orderId: item.orderId, url: `/admin/returns/${created.id}` },
        },
      });
      notifyTasks.push({
        kind: 'user',
        userId: item.order.sellerId,
        input: {
          type: status === ReturnStatus.AwaitingSeller ? 'return.seller_input' : 'return.requested',
          title: status === ReturnStatus.AwaitingSeller ? 'Action needed' : 'Return requested',
          body: (
            status === ReturnStatus.AwaitingSeller
              ? `Do you want this item back? Reply within ${config.sellerDecisionDefaultHours} hours.`
              : `A buyer requested a return on order #${item.orderId.slice(0, 8)}.`
          ).slice(0, 120),
          data: { returnId: created.id, orderId: item.orderId, url: `/seller/returns/${created.id}` },
        },
      });
      return created;
    });

    await this.dispatchNotifications(notifyTasks);
    return saved;
  }

  async listForBuyer(userId: string) {
    return this.returns.find({ where: { buyerId: userId }, order: { createdAt: 'DESC' } });
  }

  async listForSeller(sellerId: string) {
    return this.returns.find({ where: { sellerId }, order: { createdAt: 'DESC' } });
  }

  async listForAdmin(status?: ReturnStatus) {
    return this.returns.find({ where: status ? { status } : {}, order: { createdAt: 'DESC' } });
  }

  async getById(user: AuthUser, id: string) {
    const rr = await this.returns.findOne({ where: { id } });
    if (!rr) throw new NotFoundException('Return not found');
    if (user.role !== 'admin' && rr.buyerId !== user.id && rr.sellerId !== user.id) {
      throw new ForbiddenException();
    }
    return rr;
  }

  /** Low-value seller decision: want item back (transport) or refund_only. */
  async sellerDecision(user: AuthUser, id: string, wantItemBack: boolean) {
    const rr = await this.ds.transaction(async (m) => {
      const fresh = await m.getRepository(ReturnRequest).findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!fresh) throw new NotFoundException('Return not found');
      if (fresh.sellerId !== user.id) throw new ForbiddenException();
      if (fresh.status !== ReturnStatus.AwaitingSeller) {
        throw new BadRequestException('Return is not awaiting seller decision');
      }
      if (wantItemBack) {
        fresh.status = ReturnStatus.Approved;
        fresh.decisionNote = 'Seller requested item back';
      } else {
        fresh.decisionNote = 'Seller chose refund only';
      }
      return m.getRepository(ReturnRequest).save(fresh);
    });

    if (wantItemBack) {
      await this.setupReturnShipment(rr.id, 'seller');
    } else {
      await this.finalizeRefund(rr.id, {
        faultParty: ReturnFaultParty.Seller,
        returnShippingKobo: 0,
        returnShippingPaidBy: null,
      });
    }
    return this.returns.findOne({ where: { id } });
  }

  async adminDecision(user: AuthUser, id: string, action: 'approve' | 'reject', note?: string) {
    const rr = await this.ds.transaction(async (m) => {
      const fresh = await m.getRepository(ReturnRequest).findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!fresh) throw new NotFoundException('Return not found');
      if (fresh.status !== ReturnStatus.Requested && fresh.status !== ReturnStatus.AwaitingSeller) {
        throw new BadRequestException('Return is not reviewable');
      }
      fresh.adminId = user.id;
      if (action === 'reject') {
        if (!note) throw new BadRequestException('Decision note is required');
        fresh.status = ReturnStatus.Rejected;
        fresh.decisionNote = note;
        fresh.resolvedAt = new Date();
        return m.getRepository(ReturnRequest).save(fresh);
      }
      fresh.status = ReturnStatus.Approved;
      fresh.decisionNote = note ?? 'Approved';
      fresh.faultParty =
        fresh.reason === 'changed_mind' ? ReturnFaultParty.Buyer : ReturnFaultParty.Seller;
      return m.getRepository(ReturnRequest).save(fresh);
    });

    if (action === 'reject') {
      await safeNotify(this.notifications, rr.buyerId, {
        type: 'return.rejected',
        title: 'Return not approved',
        body: 'See the reason in your return details. You can appeal once.'.slice(0, 120),
        data: { returnId: rr.id, url: `/returns/${rr.id}` },
      });
    }

    if (action === 'approve') {
      const payer =
        rr.faultParty === ReturnFaultParty.Buyer
          ? 'buyer'
          : rr.faultParty === ReturnFaultParty.Seller
            ? 'seller'
            : 'platform';
      await this.setupReturnShipment(rr.id, payer as 'seller' | 'buyer' | 'platform');
    }
    return this.returns.findOne({ where: { id } });
  }

  /** One appeal on a rejected return; an admin makes the final decision. */
  async appeal(user: AuthUser, id: string, note: string) {
    if (!note?.trim()) throw new BadRequestException('Appeal reason is required');
    const notifyTasks: NotifyTask[] = [];
    const rr = await this.ds.transaction(async (m) => {
      const fresh = await m.getRepository(ReturnRequest).findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!fresh) throw new NotFoundException('Return not found');
      if (fresh.buyerId !== user.id) throw new ForbiddenException();
      if (fresh.status !== ReturnStatus.Rejected || fresh.appealCount >= 1) {
        throw new BadRequestException('Only one appeal is allowed on a rejected return');
      }
      fresh.appealCount = 1;
      fresh.appealNote = note.slice(0, 1000);
      fresh.status = ReturnStatus.Requested;
      fresh.decisionNote = null;
      fresh.resolvedAt = null;
      fresh.adminId = null;
      const saved = await m.getRepository(ReturnRequest).save(fresh);
      notifyTasks.push({
        kind: 'role',
        role: 'admin',
        input: {
          type: 'return.requested',
          title: 'Return appeal submitted',
          body: `Buyer appealed return #${fresh.id.slice(0, 8)}. Final decision required.`.slice(0, 120),
          data: { returnId: fresh.id, url: `/admin/returns/${fresh.id}` },
        },
      });
      return saved;
    });
    await this.dispatchNotifications(notifyTasks);
    return rr;
  }

  async adminAppealDecision(
    user: AuthUser,
    id: string,
    action: 'approve' | 'reject',
    note?: string,
  ) {
    if (action === 'reject' && !note?.trim()) {
      throw new BadRequestException('Decision note is required');
    }
    const rr = await this.ds.transaction(async (m) => {
      const fresh = await m.getRepository(ReturnRequest).findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!fresh) throw new NotFoundException('Return not found');
      if (fresh.appealCount !== 1 || fresh.status !== ReturnStatus.Requested || fresh.appealDecision) {
        throw new BadRequestException('Return is not awaiting a final appeal decision');
      }
      fresh.adminId = user.id;
      fresh.appealDecision = action;
      fresh.appealDecisionNote = note ?? null;
      fresh.appealResolvedAt = new Date();
      if (action === 'reject') {
        fresh.status = ReturnStatus.Rejected;
        fresh.decisionNote = note!;
        fresh.resolvedAt = new Date();
        return m.getRepository(ReturnRequest).save(fresh);
      }
      fresh.status = ReturnStatus.Approved;
      fresh.decisionNote = note ?? 'Appeal approved';
      fresh.faultParty =
        fresh.reason === 'changed_mind' ? ReturnFaultParty.Buyer : ReturnFaultParty.Seller;
      return m.getRepository(ReturnRequest).save(fresh);
    });
    if (action === 'reject') {
      await safeNotify(this.notifications, rr.buyerId, {
        type: 'return.rejected',
        title: 'Return appeal declined',
        body: 'See the reason in your return details.'.slice(0, 120),
        data: { returnId: rr.id, url: `/returns/${rr.id}` },
      });
    }
    if (action === 'approve') {
      const payer =
        rr.faultParty === ReturnFaultParty.Buyer
          ? 'buyer'
          : rr.faultParty === ReturnFaultParty.Seller
            ? 'seller'
            : 'platform';
      await this.setupReturnShipment(rr.id, payer as 'seller' | 'buyer' | 'platform');
    }
    return this.returns.findOne({ where: { id } });
  }

  async adminInspect(user: AuthUser, id: string, conditionOk: boolean, notes?: string) {
    const rr = await this.ds.transaction(async (m) => {
      const fresh = await m.getRepository(ReturnRequest).findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!fresh) throw new NotFoundException('Return not found');
      // No refund without confirmed receipt of the returned item (shipbubble `completed`).
      if (fresh.status !== ReturnStatus.Received) {
        throw new BadRequestException('Return must be received before inspection');
      }
      fresh.adminId = user.id;
      if (!conditionOk) {
        fresh.status = ReturnStatus.Closed;
        fresh.decisionNote = notes ?? 'Item did not match return claim';
        fresh.resolvedAt = new Date();
        return m.getRepository(ReturnRequest).save(fresh);
      }
      fresh.status = ReturnStatus.Inspected;
      fresh.decisionNote = notes ?? 'Item condition approved';
      return m.getRepository(ReturnRequest).save(fresh);
    });
    if (!conditionOk) {
      await safeNotify(this.notifications, rr.buyerId, {
        type: 'return.rejected',
        title: 'Return not approved',
        body: 'See the reason in your return details. You can appeal once.'.slice(0, 120),
        data: { returnId: rr.id, url: `/returns/${rr.id}` },
      });
    }
    if (conditionOk) {
      const shipment = rr.returnShipmentId
        ? await this.shipments.findOne({ where: { id: rr.returnShipmentId } })
        : null;
      const returnShippingKobo = shipment?.shipbubbleId ? Number(shipment.costKobo || 0) : 0;
      await this.finalizeRefund(rr.id, {
        faultParty: rr.faultParty ?? (rr.reason === 'changed_mind' ? ReturnFaultParty.Buyer : ReturnFaultParty.Seller),
        returnShippingKobo,
        returnShippingPaidBy: returnShippingKobo > 0 ? rr.returnShippingPaidBy : null,
      });
    }
    return this.returns.findOne({ where: { id } });
  }

  /**
   * Independent normal ShipBubble return shipment using the documented rates +
   * label endpoints (no POST /shipping/returns/{order_id}/fetch_rates, no
   * RETURN_LABELS_ENABLED). Sender = original buyer delivery address snapshot,
   * receiver = original seller pickup address snapshot, approved return
   * quantities and OrderItem shipping snapshots only. Called outside any DB
   * transaction/lock; ReturnShipmentService owns dedupe/reconciliation.
   */
  private async setupReturnShipment(
    returnId: string,
    payer: 'seller' | 'buyer' | 'platform',
  ): Promise<void> {
    const rr = await this.returns.findOne({ where: { id: returnId } });
    if (!rr || rr.status !== ReturnStatus.Approved) return;
    const item = await this.items.findOne({ where: { id: rr.orderItemId }, relations: { order: true } });
    if (!item) throw new NotFoundException('Order item not found');

    const notifyTasks: NotifyTask[] = [];
    try {
      await this.returnShipments.ensureReturnShipment(
        {
          order: item.order,
          lines: [{ item, quantity: rr.quantity }],
          returnRequestId: rr.id,
          payer,
          reason: rr.reason,
        },
        notifyTasks,
      );
    } catch (e: any) {
      this.log.warn(`Return shipment setup failed for return ${rr.id}: ${e?.message ?? e}`);
      notifyTasks.push({
        kind: 'role',
        role: 'admin',
        input: {
          type: 'shipment.manual_review',
          title: 'Return shipment setup failed',
          body: `Return #${rr.id.slice(0, 8)} needs manual shipping setup.`.slice(0, 120),
          data: { returnId: rr.id, orderId: item.orderId, url: `/admin/returns/${rr.id}` },
        },
      });
    }
    await this.dispatchNotifications(notifyTasks);
  }

  /**
   * Compute exact kobo refund & fee allocation under a row lock, call Bachs
   * OUTSIDE the transaction, then post ledger/order effects only if the refund
   * was created. A failed refund never marks the order refunded.
   */
  private async finalizeRefund(
    returnId: string,
    opts: {
      faultParty: ReturnFaultParty;
      returnShippingKobo: number;
      returnShippingPaidBy: string | null;
    },
  ) {
    const plan = await this.ds.transaction(async (m) => {
      const rr = await m.getRepository(ReturnRequest).findOne({
        where: { id: returnId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!rr) throw new NotFoundException('Return not found');
      if (rr.status !== ReturnStatus.Inspected && rr.status !== ReturnStatus.AwaitingSeller) {
        throw new BadRequestException('Return is not eligible for refund');
      }
      const item = await m.getRepository(OrderItem).findOne({
        where: { id: rr.orderItemId },
        relations: { order: true },
        lock: { mode: 'pessimistic_write' },
      });
      if (!item) throw new NotFoundException('Order item not found');
      const payment = await m.getRepository(Payment).findOne({
        where: { orderId: item.orderId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!payment) throw new BadRequestException('Payment record not found for order');

      const grossPotential = Number(item.unitPriceKobo) * rr.quantity;
      const maxRefundableForItem = Math.max(
        Number(item.unitPriceKobo) * item.quantity -
          Number(item.refundedQuantity || 0) * Number(item.unitPriceKobo),
        0,
      );
      const grossRefund = Math.min(grossPotential, maxRefundableForItem);
      const processingFeeShare = Math.round(
        Number(payment.processingFeeKobo || 0) *
          (grossRefund / Math.max(Number(payment.amountKobo), 1)),
      );
      let deduction = 0;
      let platformFeeAbsorbed = 0;
      if (opts.faultParty === ReturnFaultParty.Buyer) {
        deduction += opts.returnShippingKobo || 0;
        if (config.absorbFeeOnChangedMind) platformFeeAbsorbed = processingFeeShare;
        else deduction += processingFeeShare;
      }
      const refundKobo = Math.min(
        Math.max(grossRefund - deduction, 0),
        grossRefund,
        maxRefundableForItem,
      );
      return {
        rr,
        item,
        order: item.order,
        payment,
        grossRefund,
        processingFeeShare,
        platformFeeAbsorbed,
        returnShippingKobo: opts.returnShippingKobo || 0,
        returnShippingPaidBy: opts.returnShippingPaidBy,
        faultParty: opts.faultParty,
        refundKobo,
      } as RefundPlan;
    });

    // External Bachs refund OUTSIDE any transaction or row lock.
    const outcome = await this.refunds.initiate(
      plan.payment.id,
      plan.refundKobo,
      `Return ${plan.rr.id}: ${plan.rr.reason}`,
      `refund-${plan.rr.id}`,
    );
    if (!outcome.refunded) {
      const reason = outcome.error ?? outcome.skipped ?? 'refund_not_initiated';
      await this.returns.update(plan.rr.id, { refundFailureReason: reason.slice(0, 500) });
      if (outcome.error) {
        await safeNotifyRole(this.notifications, 'admin', {
          type: 'refund.failed',
          title: 'Return refund failed',
          body: `Refund for return #${plan.rr.id.slice(0, 8)} failed; retry required.`.slice(0, 120),
          data: { returnId: plan.rr.id, orderId: plan.order.id, url: `/admin/returns/${plan.rr.id}` },
        });
      } else {
        await safeNotifyRole(this.notifications, 'admin', {
          type: 'refund.manual_review',
          title: 'Return refund needs manual handling',
          body: `Bachs one-refund-per-payment limit reached for order #${plan.order.id.slice(0, 8)}.`.slice(0, 120),
          data: { returnId: plan.rr.id, orderId: plan.order.id, url: `/admin/returns/${plan.rr.id}` },
        });
      }
      return { refunded: false, error: reason };
    }

    const notifyTasks: NotifyTask[] = [];
    await this.ds.transaction(async (m) => {
      const rr = await m.getRepository(ReturnRequest).findOne({
        where: { id: plan.rr.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!rr) throw new NotFoundException('Return not found');
      if (rr.status === ReturnStatus.Refunded) return; // idempotent

      const item = await m.getRepository(OrderItem).findOne({
        where: { id: plan.item.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!item) throw new NotFoundException('Order item not found');
      if (Number(item.refundedQuantity || 0) + rr.quantity > item.quantity) {
        throw new ConflictException('Refund would exceed paid amount for this item');
      }
      const order = await m.getRepository(Order).findOne({
        where: { id: plan.order.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!order) throw new NotFoundException('Order not found');

      const entries: LedgerEntry[] = [];
      const refundKey = `refund_reversal:${rr.id}`;
      if (!(await m.getRepository(LedgerEntry).findOne({ where: { idempotencyKey: refundKey } }))) {
        entries.push(m.getRepository(LedgerEntry).create({
          sellerId: order.sellerId,
          orderId: order.id,
          returnRequestId: rr.id,
          type: LedgerEntryType.RefundReversal,
          amountKobo: String(-plan.grossRefund),
          status: LedgerEntryStatus.Available,
          availableAt: new Date(),
          note: `Refund for return ${rr.id}`,
          idempotencyKey: refundKey,
        }));
      }
      if (plan.returnShippingPaidBy === 'seller' && plan.returnShippingKobo > 0) {
        const shipKey = `return_shipping:${rr.id}`;
        if (!(await m.getRepository(LedgerEntry).findOne({ where: { idempotencyKey: shipKey } }))) {
          entries.push(m.getRepository(LedgerEntry).create({
            sellerId: order.sellerId,
            orderId: order.id,
            returnRequestId: rr.id,
            type: LedgerEntryType.ReturnShippingDeduction,
            amountKobo: String(-plan.returnShippingKobo),
            status: LedgerEntryStatus.Available,
            availableAt: new Date(),
            note: `Return shipping deducted for return ${rr.id}`,
            idempotencyKey: shipKey,
          }));
          notifyTasks.push({
            kind: 'user',
            userId: order.sellerId,
            input: {
              type: 'payout.deduction',
              title: 'Return shipping deducted',
              body: `${formatNgn(plan.returnShippingKobo)} will be deducted from your next payout.`.slice(0, 120),
              data: { returnId: rr.id, orderId: order.id, url: '/seller/earnings' },
            },
          });
        }
      } else if (plan.returnShippingPaidBy === 'platform' && plan.returnShippingKobo > 0) {
        const shipKey = `return_shipping_platform:${rr.id}`;
        if (!(await m.getRepository(LedgerEntry).findOne({ where: { idempotencyKey: shipKey } }))) {
          entries.push(m.getRepository(LedgerEntry).create({
            sellerId: null,
            orderId: order.id,
            returnRequestId: rr.id,
            type: LedgerEntryType.Adjustment,
            amountKobo: String(-plan.returnShippingKobo),
            status: LedgerEntryStatus.Available,
            availableAt: new Date(),
            note: `Platform-borne return shipping for return ${rr.id}`,
            idempotencyKey: shipKey,
          }));
        }
      }
      if (plan.platformFeeAbsorbed > 0) {
        const feeKey = `fee_absorption:${rr.id}`;
        if (!(await m.getRepository(LedgerEntry).findOne({ where: { idempotencyKey: feeKey } }))) {
          entries.push(m.getRepository(LedgerEntry).create({
            sellerId: null,
            orderId: order.id,
            returnRequestId: rr.id,
            type: LedgerEntryType.Adjustment,
            amountKobo: String(-plan.platformFeeAbsorbed),
            status: LedgerEntryStatus.Available,
            availableAt: new Date(),
            note: `Platform absorbed processing fee for return ${rr.id}`,
            idempotencyKey: feeKey,
          }));
        }
      }
      if (entries.length) await m.getRepository(LedgerEntry).save(entries);

      item.refundedQuantity += rr.quantity;
      await m.getRepository(OrderItem).save(item);
      const allItems = await m.getRepository(OrderItem).find({ where: { orderId: order.id } });
      const allRefunded = allItems.every((i: OrderItem) => i.refundedQuantity >= i.quantity);
      order.status = allRefunded ? OrderStatus.Refunded : OrderStatus.PartiallyRefunded;
      await m.getRepository(Order).save(order);

      rr.refundKobo = String(plan.refundKobo);
      rr.lostProcessingFeeKobo = String(plan.processingFeeShare);
      rr.returnShippingKobo = String(plan.returnShippingKobo);
      rr.returnShippingPaidBy = plan.returnShippingPaidBy;
      rr.faultParty = plan.faultParty;
      rr.refundFailureReason = null;
      rr.status = ReturnStatus.Refunded;
      rr.resolvedAt = new Date();
      await m.getRepository(ReturnRequest).save(rr);

      notifyTasks.push({
        kind: 'user',
        userId: rr.buyerId,
        input: {
          type: 'refund.issued',
          title: 'Refund sent',
          body: `${formatNgn(plan.refundKobo)} is on its way to your original payment method.`.slice(0, 120),
          data: { returnId: rr.id, orderId: order.id, url: `/returns/${rr.id}` },
        },
      });
      notifyTasks.push({
        kind: 'user',
        userId: order.sellerId,
        input: {
          type: 'refund.issued',
          title: 'Refund processed',
          body: `A refund of ${formatNgn(plan.grossRefund)} was made on order #${order.id.slice(0, 8)}.`.slice(0, 120),
          data: { returnId: rr.id, orderId: order.id, url: `/seller/returns/${rr.id}` },
        },
      });
    });

    await this.dispatchNotifications(notifyTasks);
    return { refunded: true, refundKobo: plan.refundKobo };
  }

  /** 48h undecided-return reminder, 24h refund_only default, 7-day uncollected return expiry. */
  async runReturnJobs(now = new Date()) {
    const reminded = await this.remindUndecidedReturns(now);
    const defaulted = await this.applyDefaultSellerDecisions(now);
    const expired = await this.expireUncollectedReturns(now);
    return { reminded, defaulted, expired };
  }

  private async remindUndecidedReturns(now: Date) {
    const cutoff = new Date(now.getTime() - config.returnReminderHours * 60 * 60 * 1000);
    const stale = await this.returns.find({
      where: [
        { status: ReturnStatus.AwaitingSeller, adminRemindedAt: IsNull(), createdAt: LessThanOrEqual(cutoff) },
        { status: ReturnStatus.Requested, adminRemindedAt: IsNull(), createdAt: LessThanOrEqual(cutoff) },
      ],
    });
    const notifyTasks: NotifyTask[] = [];
    for (const candidate of stale) {
      const updated = await this.ds.transaction(async (m) => {
        const fresh = await m.getRepository(ReturnRequest).findOne({
          where: { id: candidate.id },
          lock: { mode: 'pessimistic_write' },
        });
        if (!fresh || fresh.adminRemindedAt) return null;
        if (fresh.status !== ReturnStatus.AwaitingSeller && fresh.status !== ReturnStatus.Requested) return null;
        fresh.adminRemindedAt = now;
        await m.getRepository(ReturnRequest).save(fresh);
        return fresh;
      });
      if (!updated) continue;
      notifyTasks.push({
        kind: 'role',
        role: 'admin',
        input: {
          type: 'return.reminder',
          title: 'Undecided return reminder',
          body: `Return #${updated.id.slice(0, 8)} is still awaiting a decision.`.slice(0, 120),
          data: { returnId: updated.id, url: `/admin/returns/${updated.id}` },
        },
      });
      if (updated.status === ReturnStatus.AwaitingSeller) {
        notifyTasks.push({
          kind: 'user',
          userId: updated.sellerId,
          input: {
            type: 'return.seller_input',
            title: 'Reminder: return decision needed',
            body: `Please decide on return #${updated.id.slice(0, 8)} or a refund-only default will apply.`.slice(0, 120),
            data: { returnId: updated.id, url: `/seller/returns/${updated.id}` },
          },
        });
      }
    }
    await this.dispatchNotifications(notifyTasks);
    return notifyTasks.length;
  }

  private async applyDefaultSellerDecisions(now: Date) {
    const cutoff = new Date(
      now.getTime() - config.sellerDecisionDefaultHours * 60 * 60 * 1000,
    );
    const stale = await this.returns.find({
      where: {
        status: ReturnStatus.AwaitingSeller,
        sellerRespondBy: LessThanOrEqual(cutoff),
      },
    });
    let processed = 0;
    for (const candidate of stale) {
      // Record the default decision explicitly so the audit trail explains why.
      await this.returns.update(
        { id: candidate.id, status: ReturnStatus.AwaitingSeller },
        { decisionNote: 'Seller chose refund only' },
      );
      const result = await this.finalizeRefund(candidate.id, {
        faultParty: ReturnFaultParty.Seller,
        returnShippingKobo: 0,
        returnShippingPaidBy: null,
      });
      if ((result as any).refunded) processed++;
    }
    return processed;
  }

  /**
   * 7-day uncollected return expiry: NEVER expire from local timestamps alone.
   * Check the latest ShipBubble status first (GET /shipping/labels/list/{order_ids});
   * if the provider shows any pickup/transit/delivery progress, update locally and
   * do not expire. If the provider confirms it was never collected, close the
   * return without refunding or charging again.
   */
  private async expireUncollectedReturns(now: Date) {
    const cutoff = new Date(now.getTime() - 7 * 86_400_000);
    const stale = await this.returns.find({
      where: { status: ReturnStatus.Shipping, createdAt: LessThanOrEqual(cutoff) },
    });
    const notifyTasks: NotifyTask[] = [];
    let expired = 0;
    for (const candidate of stale) {
      if (!candidate.returnShipmentId) continue;
      const shipment = await this.shipments.findOne({ where: { id: candidate.returnShipmentId } });
      if (!shipment?.shipbubbleId) continue;
      let providerStatus: string;
      try {
        const latest = await this.shipbubble.findShipment(String(shipment.shipbubbleId));
        providerStatus = String(latest?.status ?? '').toLowerCase().trim();
      } catch (e: any) {
        this.log.warn(`Uncollected return status check failed for ${shipment.shipbubbleId}: ${e?.message ?? e}`);
        continue; // do not expire without a verified provider status
      }
      if (!providerStatus || !['pending', 'confirmed', 'cancelled'].includes(providerStatus)) {
        // Progress was made at the provider; let normal webhook/poll handling apply it.
        continue;
      }
      const closed = await this.ds.transaction(async (m) => {
        const fresh = await m.getRepository(ReturnRequest).findOne({
          where: { id: candidate.id },
          lock: { mode: 'pessimistic_write' },
        });
        if (!fresh || fresh.status !== ReturnStatus.Shipping) return null;
        if (providerStatus === 'cancelled' || ['pending', 'confirmed'].includes(providerStatus)) {
          fresh.status = ReturnStatus.Closed;
          fresh.decisionNote = 'Return shipment uncollected for 7 days';
          fresh.resolvedAt = now;
          await m.getRepository(ReturnRequest).save(fresh);
          await m.getRepository(Shipment).update(shipment.id, { status: ShipmentStatus.Cancelled });
          return fresh;
        }
        return null;
      });
      if (!closed) continue;
      expired++;
      notifyTasks.push({
        kind: 'user', userId: closed.buyerId, input: {
          type: 'return.closed',
          title: 'Return expired',
          body: `Return #${closed.id.slice(0, 8)} was not collected within 7 days and was closed.`.slice(0, 120),
          data: { returnId: closed.id, url: `/returns/${closed.id}` },
        },
      });
      notifyTasks.push({
        kind: 'role', role: 'admin', input: {
          type: 'return.closed',
          title: 'Uncollected return expired',
          body: `Return #${closed.id.slice(0, 8)} expired after provider status check.`.slice(0, 120),
          data: { returnId: closed.id, url: `/admin/returns/${closed.id}` },
        },
      });
    }
    await this.dispatchNotifications(notifyTasks);
    return expired;
  }

  private async dispatchNotifications(tasks: NotifyTask[]) {
    for (const task of tasks) {
      if (task.kind === 'user') await safeNotify(this.notifications, task.userId, task.input);
      else await safeNotifyRole(this.notifications, task.role, task.input);
    }
  }
}
