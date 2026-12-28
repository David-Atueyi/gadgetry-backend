import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, Not, Repository } from 'typeorm';
import { createHash } from 'node:crypto';
import { Payment } from '../payments/entities/payment.entity.js';
import { PaymentStatus } from '../payments/enums/payment-status.enum.js';
import { Order } from './entities/order.entity.js';
import { OrderItem } from './entities/order-item.entity.js';
import { OrderStatus } from './enums/order-status.enum.js';
import { ShipmentDirection, ShipmentStatus } from '../shipments/enums/shipment.enum.js';
import { Shipment } from '../shipments/entities/shipment.entity.js';
import { CartItem } from '../cart/entities/cart.entity.js';
import { BachsService } from '../payments/bachs.service.js';
import { ShipbubbleService } from '../shipments/shipbubble.service.js';
import { WebhookEvent } from './entities/webhook-event.entity.js';
import { EscrowService } from './escrow.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { safeNotify, safeNotifyRole } from '../utils/safe-notify.js';
import { bachsAmountToKobo, formatNgn } from '../utils/money.js';
import { nextPickupDate } from '../utils/pickup-date.js';
import { buildRatePayload } from '../shipments/shipping-package.util.js';
import { BachsFeeService } from '../payments/bachs-fee.service.js';
import config from '../config/keys.js';
import { LedgerEntry } from '../ledger/entities/ledger-entry.entity.js';
import { LedgerEntryStatus, LedgerEntryType } from '../ledger/enums/ledger.enum.js';
import { User } from '../users/entities/user.entity.js';
import { ReturnRequest } from '../returns/entities/return-request.entity.js';
import { ReturnStatus } from '../returns/enums/return.enum.js';
import { Payout } from '../payouts/entities/payout.entity.js';
import { PayoutStatus } from '../payouts/enums/payout-status.enum.js';
import { SellerApplication } from '../sellers/entities/seller.entity.js';
import type { NotifyInput } from '../notifications/interfaces/notification.interface.js';
import type { Role } from '../users/entities/user.entity.js';

type NotifyTask = { kind: 'user'; userId: string; input: NotifyInput } | { kind: 'role'; role: Role; input: NotifyInput };

@Injectable()
export class WebhooksService {
  private readonly log = new Logger(WebhooksService.name);
  private readonly inflightShipbubble = new Map<string, Promise<void>>();
  private backgroundWork: Promise<void> = Promise.resolve();

  /** Test/diagnostic helper: wait for deferred non-blocking post-webhook work. */
  async waitForBackground() {
    await this.backgroundWork;
  }

  /** Serialize concurrent duplicate ShipBubble deliveries sharing a dedupe key. */
  private async runSerializedShipbubbleEvent<T>(eventId: string, work: () => Promise<T>): Promise<T> {
    const prev = this.inflightShipbubble.get(eventId) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const chained = prev.then(() => gate);
    this.inflightShipbubble.set(eventId, chained);
    await prev;
    try {
      return await work();
    } finally {
      release();
      if (this.inflightShipbubble.get(eventId) === chained) this.inflightShipbubble.delete(eventId);
    }
  }

  constructor(
    @InjectRepository(Payment) private readonly payments: Repository<Payment>,
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    @InjectRepository(Shipment) private readonly shipments: Repository<Shipment>,
    @InjectRepository(WebhookEvent) private readonly events: Repository<WebhookEvent>,
    @InjectRepository(LedgerEntry) private readonly ledger: Repository<LedgerEntry>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(ReturnRequest) private readonly returns: Repository<ReturnRequest>,
    @InjectRepository(Payout) private readonly payouts: Repository<Payout>,
    @InjectRepository(SellerApplication) private readonly sellerApps: Repository<SellerApplication>,
    private readonly bachs: BachsService,
    private readonly bachsFee: BachsFeeService,
    private readonly shipbubble: ShipbubbleService,
    private readonly escrow: EscrowService,
    private readonly notifications: NotificationsService,
    private readonly ds: DataSource,
  ) {}

  async handleBachs(rawBody: Buffer, headers: Record<string, string | string[] | undefined>, payload: any) {
    this.bachs.verifyWebhookSignature(rawBody, headers);

    const eventId = String(payload?.id ?? '');
    const type = String(payload?.type ?? '');
    if (!eventId) return { received: true, ignored: 'missing_event_id' };

    const existing = await this.events.findOne({ where: { provider: 'bachs', eventId } });
    if (existing?.processedAt) return { received: true, deduped: true };

    const occurredAt = payload?.created_at ? new Date(String(payload.created_at)) : null;
    let event = existing;
    if (!event) {
      try {
        event = await this.events.save(this.events.create({
          provider: 'bachs', eventId, type, payload, processedAt: null,
          ...(occurredAt && !Number.isNaN(occurredAt.getTime()) ? { occurredAt } : {}),
        }));
      } catch (e: any) {
        const raced = await this.events.findOne({ where: { provider: 'bachs', eventId } });
        if (raced?.processedAt) return { received: true, deduped: true };
        if (!raced) throw e;
        event = raced;
      }
    }
    // bachs.md §11: events can arrive out of order. Compare created_at only for
    // the same entity/related event type so unrelated newer events never cause a
    // payment or payout event to be dropped.
    if (occurredAt && !Number.isNaN(occurredAt.getTime())) {
      const subject = bachsEventSubject(payload);
      if (subject) {
        const group = bachsEventGroup(type);
        const prior = await this.events.find({
          where: { provider: 'bachs', processedAt: Not(IsNull()), occurredAt: Not(IsNull()) },
          order: { occurredAt: 'DESC' },
          take: 500,
        });
        const newer = prior.some((e) =>
          bachsEventGroup(String(e.type ?? '')) === group &&
          bachsEventSubject(e.payload) === subject &&
          new Date(String(e.occurredAt)).getTime() > occurredAt.getTime(),
        );
        if (newer) {
          event.processedAt = new Date();
          await this.events.save(event);
          return { received: true, ignored: 'out_of_order_event' };
        }
      }
    }

    const notifyTasks: NotifyTask[] = [];
    try {
      if (type === 'checkout.completed' || type === 'collection.succeeded') {
        await this.onBachsPaymentSuccess(payload, notifyTasks);
      } else if (type === 'collection.failed' || type === 'checkout.expired') {
        await this.onBachsPaymentFailed(payload, notifyTasks);
      } else if (type === 'refund.created' || type === 'refund.paid' || type === 'refund.failed') {
        await this.onBachsRefundEvent(payload, type, notifyTasks);
      } else if (type === 'payout.created' || type === 'payout.paid' || type === 'payout.failed') {
        await this.onBachsPayoutEvent(payload, type, notifyTasks);
      } else if (type === 'payout_destination.approved') {
        await this.onBachsPayoutDestinationApproved(payload, notifyTasks);
      } else if (type === 'transfer.created') {
        // bachs.md §6 + §15: documented event, payload fields not fully verified.
        const reconciled = await this.escrow.reconcileTransferEvent(payload?.data ?? {});
        notifyTasks.push({ kind: 'role', role: 'admin', input: {
          type: 'transfer.created',
          title: 'Bachs transfer created',
          body: reconciled
            ? 'Escrow release reconciled from transfer.created.'
            : 'Transfer event received; review if it relates to a manual release.'.slice(0, 120),
          data: { eventId, url: '/admin/payments' },
        } });
      } else if (type.startsWith('dispute.')) {
        await this.onBachsDispute(payload, type, notifyTasks);
      } else if (type === 'account.updated' || type === 'capability.updated' || type === 'balance_alert.triggered') {
        if (type === 'account.updated' || type === 'capability.updated') {
          await this.syncSellerCapabilities(payload);
        }
        notifyTasks.push({ kind: 'role', role: 'admin', input: {
          type: type === 'balance_alert.triggered' ? 'balance.alert' : 'account.updated',
          title: type === 'balance_alert.triggered' ? 'Bachs balance alert' : 'Bachs account updated',
          body: `Bachs event ${type} received.`.slice(0, 120),
          data: { eventId, url: '/admin/payments' },
        } });
      } else {
        this.log.debug(`Unhandled Bachs event type: ${type}`);
      }

      event.processedAt = new Date();
      await this.events.save(event);
    } catch (e: any) {
      this.log.error(`Bachs webhook processing failed: ${e?.message ?? e}`, e?.stack);
      throw e; // 5xx so Bachs retries
    }
    await this.dispatchNotifications(notifyTasks);
    return { received: true };
  }

  /** bachs.md §5: confirm from signed webhook; match exactly one seller order by reference/checkout/charge. */
  private async onBachsPaymentSuccess(payload: any, notifyTasks: NotifyTask[]) {
    const data = payload?.data ?? {};
    const chargeId = data?.charge?.id ?? data?.charge_id ?? null;
    const checkoutId = data?.checkout_id ?? null;
    const reference = data?.reference ?? null;
    const amountKobo = data?.amount != null ? bachsAmountToKobo(String(data.amount)) : null;
    const currency = String(data?.currency ?? data?.charge?.currency ?? '').toUpperCase() || null;
    const isCollectionSucceeded = payload?.type === 'collection.succeeded';
    const processingFeeCurrency = String(data?.processing_fee_currency ?? '').toUpperCase() || null;
    const verifiedFeeKobo = isCollectionSucceeded && data?.processing_fee != null && processingFeeCurrency === 'NGN'
      ? bachsAmountToKobo(String(data.processing_fee))
      : null;

    const paidOrderHolder: { order: Order | null } = { order: null };
    await this.ds.transaction(async (m) => {
      const repo = m.getRepository(Payment);
      let payment: Payment | null = null;
      if (reference) payment = await repo.findOne({ where: { providerReference: String(reference) }, lock: { mode: 'pessimistic_write' } });
      if (!payment && checkoutId) payment = await repo.findOne({ where: { checkoutId: String(checkoutId) }, lock: { mode: 'pessimistic_write' } });
      if (!payment && chargeId) payment = await repo.findOne({ where: { chargeId: String(chargeId) }, lock: { mode: 'pessimistic_write' } });
      if (!payment && !reference && !checkoutId && !chargeId && data?.metadata?.seller_order_id) {
        payment = await repo.findOne({ where: { orderId: String(data.metadata.seller_order_id) }, lock: { mode: 'pessimistic_write' } });
      }
      if (!payment) {
        this.log.warn('Bachs payment success: no matching payment record');
        return;
      }
      // bachs.md §11: out-of-order protection via created_at.
      if (isBachsEventStale(payload, (payment.rawEvent as any)?.created_at)) return;

      const order = await m.getRepository(Order).findOne({
        where: { id: payment.orderId ?? '__none__' },
        relations: { items: true },
        lock: { mode: 'pessimistic_write' },
      });
      if (!order) {
        this.log.warn(`Bachs payment ${payment.id} has no linked seller order`);
        return;
      }
      const expectedKobo = Number(order.totalKobo);
      // bachs.md §5: require exact expected amount and NGN currency (no overpayment acceptance).
      if (currency !== 'NGN') {
        this.log.warn(`Unexpected/missing currency ${currency ?? '(none)'} on payment ${payment.id}; ignoring`);
        payment.rawEvent = payload;
        await repo.save(payment);
        return;
      }
      if (amountKobo == null || amountKobo !== expectedKobo) {
        this.log.warn(`Amount mismatch on payment ${payment.id}: got ${amountKobo ?? '(none)'} expected ${expectedKobo}`);
        payment.rawEvent = payload;
        await repo.save(payment);
        return;
      }

      const alreadyPaid = payment.status === PaymentStatus.Paid;
      if (!alreadyPaid) {
        payment.status = PaymentStatus.Paid;
        payment.checkoutId = payment.checkoutId ?? (checkoutId ? String(checkoutId) : null);
        payment.chargeId = chargeId ? String(chargeId) : payment.chargeId;
        // Unknown/unsupported methods must not be estimated; NGN_CARD fallback only.
        const fallback = this.bachsFee.estimateProcessingFeeKobo(expectedKobo, String(data?.payment_method_details?.type ?? 'NGN_CARD'));
        payment.processingFeeKobo = String(fallback ?? 0);
      }
      // collection.succeeded.data.processing_fee is the source of truth (overrides fallback).
      if (verifiedFeeKobo != null) payment.processingFeeKobo = String(verifiedFeeKobo);
      payment.rawEvent = payload;
      await repo.save(payment);
      if (alreadyPaid) return; // never re-hold funds or re-notify

      order.status = OrderStatus.Paid;
      order.paidAt = new Date();
      order.checkoutId = order.checkoutId ?? (checkoutId ? String(checkoutId) : null);
      order.chargeId = chargeId ? String(chargeId) : order.chargeId;
      await m.getRepository(Order).save(order);

      await this.escrow.holdFundsForOrder(order.id, m);

      // Clear only this buyer's cart, inside the DB transaction (no external calls).
      await m.getRepository(CartItem).delete({ user: { id: order.buyerId } as any });

      paidOrderHolder.order = order;
      notifyTasks.push({ kind: 'user', userId: order.buyerId, input: {
        type: 'order.paid',
        title: 'Payment received',
        body: `Your order #${order.id.slice(0, 8)} is confirmed.`.slice(0, 120),
        data: { orderId: order.id, url: `/orders/${order.id}` },
      } });
      notifyTasks.push({ kind: 'user', userId: order.sellerId, input: {
        type: 'order.new',
        title: 'New order',
        body: `You have a new order #${order.id.slice(0, 8)}. Prepare it for pickup.`.slice(0, 120),
        data: { orderId: order.id, url: `/seller/orders/${order.id}` },
      } });
    });

    if (!paidOrderHolder.order) return;
    // bachs.md §11: return 2xx quickly; external ShipBubble label creation and its
    // notifications run off the request path with their own task list.
    this.backgroundWork = this.backgroundWork.then(async () => {
      const backgroundNotifyTasks: NotifyTask[] = [];
      try {
        await this.createOutboundShipmentForOrder(paidOrderHolder.order!.id, backgroundNotifyTasks);
      } catch (e: any) {
        this.log.error(`Deferred outbound shipment creation failed for ${paidOrderHolder.order!.id}: ${e?.message ?? e}`);
      }
      await this.dispatchNotifications(backgroundNotifyTasks);
    });
  }

  /**
   * shipbubble.md §5 + §11 + addendum A/E/H:
   * - Create label from verified stored quote outside any DB tx.
   * - If token expired / pickup date passed, fetch rates again before create.
   * - If refreshed total is higher, absorb platform difference and flag admins; never charge buyer more.
   * - On insufficient wallet/400 after buyer paid: keep order paid, record failure, notify admin (shipment.failed), retry with backoff.
   * - Reconcile uncertain creation outcomes via GET /shipping/labels/list/{order_ids} before retry when an SB id is known.
   * - Never blindly create duplicate labels.
   */
  private async createOutboundShipmentForOrder(orderId: string, notifyTasks: NotifyTask[]) {
    const order = await this.orders.findOne({ where: { id: orderId } });
    if (!order) return;
    let shipment = await this.shipments.findOne({ where: { orderId, direction: ShipmentDirection.Outbound } });
    if (!shipment) {
      const quote = (order.shippingQuote ?? {}) as any;
      shipment = await this.shipments.save(this.shipments.create({
        orderId,
        direction: ShipmentDirection.Outbound,
        status: ShipmentStatus.Pending,
        costKobo: String(quote.walletShippingKobo ?? quote.total_kobo ?? order.shippingKobo),
        insured: Number(order.subtotalKobo) >= config.insuranceThresholdKobo,
        declaredValueKobo: order.subtotalKobo,
        requestToken: quote.request_token ?? null,
        serviceCode: quote.service_code ?? null,
        courierId: quote.courier_id != null ? String(quote.courier_id) : null,
        insuranceCode: quote.insurance_code ?? null,
        scheduledFor: null,
        quote: { ...(quote ?? {}), creationAttempts: 0 },
        events: [],
      }));
    }
    const q = (shipment.quote ?? {}) as any;

    // Uncertain previous outcome: reconcile via list/{order_ids} before any retry,
    // even when a ShipBubble order ID was recorded before the uncertain result.
    if (q.creationUncertain && shipment.shipbubbleId) {
      try {
        const found = await this.shipbubble.findShipment(String(shipment.shipbubbleId));
        if (found) {
          await this.applyShipbubbleStatus(found, 'shipment.status.changed');
          return;
        }
        // Provider confirmed no such label exists; clear uncertainty before retry.
        await this.shipments.update(shipment.id, {
          shipbubbleId: null,
          trackingNumber: null,
          quote: { ...q, creationUncertain: false },
        });
        shipment.shipbubbleId = null;
        q.creationUncertain = false;
      } catch (e: any) {
        this.log.warn(`Uncertain shipment reconciliation failed for ${shipment.shipbubbleId}: ${e?.message ?? e}`);
        return; // do not create another label while reconciliation is unreliable
      }
    }
    if (shipment.shipbubbleId) return; // already created (idempotent)
    if (q.creationUncertain && !shipment.shipbubbleId) {
      // No SB id to reconcile; do not blindly create another label.
      if (!q.creationUncertainNotified) {
        await this.shipments.update(shipment.id, { quote: { ...q, creationUncertainNotified: true } });
        notifyTasks.push({ kind: 'role', role: 'admin', input: {
          type: 'shipment.failed',
          title: 'Shipment creation needs reconciliation',
          body: `Order #${order.id.slice(0, 8)} has an uncertain ShipBubble label outcome; reconcile before retry.`.slice(0, 120),
          data: { orderId: order.id, shipmentId: shipment.id, url: `/admin/orders/${order.id}` },
        } });
      }
      return;
    }

    const attempts = Number(q.creationAttempts ?? 0);
    if (attempts >= config.shipmentCreationMaxAttempts) {
      if (!q.retriesExhaustedNotified) {
        await this.shipments.update(shipment.id, { quote: { ...q, retriesExhaustedNotified: true } });
        notifyTasks.push({ kind: 'role', role: 'admin', input: {
          type: 'shipment.failed',
          title: 'Shipment creation retries exhausted',
          body: `Order #${order.id.slice(0, 8)} label creation failed after ${attempts} attempts.`.slice(0, 120),
          data: { orderId: order.id, shipmentId: shipment.id, url: `/admin/orders/${order.id}` },
        } });
      }
      return;
    }
    const nextRetryAt = q.nextRetryAt ? new Date(String(q.nextRetryAt)).getTime() : 0;
    if (nextRetryAt && nextRetryAt > Date.now()) return; // backoff window

    if (!shipment.requestToken || !shipment.serviceCode || shipment.courierId == null) {
      notifyTasks.push({ kind: 'role', role: 'admin', input: {
        type: 'shipment.failed',
        title: 'Shipment needs manual setup',
        body: `Order #${order.id.slice(0, 8)} has no ShipBubble rate token.`.slice(0, 120),
        data: { orderId: order.id, url: `/admin/orders/${order.id}` },
      } });
      return;
    }

    // Refresh rates when token stale/expired or pickup date passed (addendum H).
    // Never create a label with a known-stale token; record failure and back off.
    try {
      await this.refreshShipmentQuoteIfNeeded(order, shipment, notifyTasks);
      shipment = await this.shipments.findOne({ where: { id: shipment.id } }) ?? shipment;
    } catch (e: any) {
      await this.recordShipmentCreationFailure(shipment, e, attempts, notifyTasks);
      return;
    }

    const quoteNow = (shipment.quote ?? {}) as any;
    const requestToken = shipment.requestToken ?? quoteNow.request_token;
    const serviceCode = shipment.serviceCode ?? quoteNow.service_code;
    const courierId = shipment.courierId ?? (quoteNow.courier_id != null ? String(quoteNow.courier_id) : null);
    if (!requestToken || !serviceCode || courierId == null) {
      notifyTasks.push({ kind: 'role', role: 'admin', input: {
        type: 'shipment.failed',
        title: 'Shipment quote missing',
        body: `Order #${order.id.slice(0, 8)} missing ShipBubble quote fields after refresh.`.slice(0, 120),
        data: { orderId: order.id, url: `/admin/orders/${order.id}` },
      } });
      return;
    }

    try {
      const created = await this.shipbubble.createShipment({
        request_token: requestToken,
        service_code: serviceCode,
        courier_id: courierId,
        ...(shipment.insuranceCode ? { insurance_code: shipment.insuranceCode } : {}),
      });
      if (!created?.order_id) throw new Error('ShipBubble did not return an order_id');
      const rawTrackingNumber = (created as any).courier?.tracking_code ?? (created as any).tracking_code ?? null;
      const trackingNumber = rawTrackingNumber != null ? String(rawTrackingNumber) : null;
      await this.ds.transaction(async (m) => {
        const fresh = await m.getRepository(Shipment).findOne({ where: { id: shipment!.id }, lock: { mode: 'pessimistic_write' } });
        if (!fresh || fresh.shipbubbleId) return;
        fresh.shipbubbleId = String(created.order_id);
        fresh.trackingNumber = trackingNumber;
        fresh.trackingUrl = (created as any).tracking_url ?? null;
        fresh.labelUrl = (created as any).waybill_document ?? null;
        fresh.status = mapShipbubbleStatus(String((created as any).status ?? ''), 'shipment.label.created') ?? ShipmentStatus.Pending;
        fresh.lastTrackedAt = new Date();
        const events = Array.isArray(fresh.events) ? fresh.events : [];
        events.push({ at: new Date().toISOString(), status: (created as any).status, payload: created as any });
        fresh.events = events;
        fresh.quote = { ...((fresh.quote ?? {}) as any), creationAttempts: attempts + 1, lastCreateError: null, nextRetryAt: null, creationUncertain: false };
        await m.getRepository(Shipment).save(fresh);
        await m.getRepository(Order).update({ id: order.id }, { status: OrderStatus.AwaitingPickup });
      });
      notifyTasks.push({ kind: 'user', userId: order.buyerId, input: {
        type: 'order.shipped',
        title: 'Your order is on its way',
        body: trackingNumber
          ? `Tracking number: ${trackingNumber}`.slice(0, 120)
          : `Order #${order.id.slice(0, 8)} has a shipping label.`.slice(0, 120),
        data: { orderId: order.id, trackingNumber: trackingNumber ?? '', url: `/orders/${order.id}` },
      } });
      if (trackingNumber) {
        notifyTasks.push({ kind: 'user', userId: order.sellerId, input: {
          type: 'order.pickup',
          title: 'Pickup scheduled',
          body: `Courier pickup for order #${order.id.slice(0, 8)}. Tracking: ${trackingNumber}`.slice(0, 120),
          data: { orderId: order.id, trackingNumber, url: `/seller/orders/${order.id}` },
        } });
      }
    } catch (e: any) {
      await this.recordShipmentCreationFailure(shipment, e, attempts, notifyTasks);
    }
  }

  /**
   * Record a definite or uncertain label/refresh failure, back off, and alert admins.
   * The order stays paid: never auto-refund the buyer on ShipBubble wallet/label failure.
   */
  private async recordShipmentCreationFailure(
    shipment: Shipment,
    e: any,
    attempts: number,
    notifyTasks: NotifyTask[],
  ) {
    const statusCode = e?.status ?? e?.response?.status ?? null;
    const msg = String(e?.message ?? 'ShipBubble error');
    const uncertain = statusCode == null; // network/timeout/unknown outcome
    const nextAttempt = attempts + 1;
    const backoffMs = config.shipmentCreationBackoffMs * Math.max(1, nextAttempt);
    const nextRetryAtIso = new Date(Date.now() + backoffMs).toISOString();
    await this.shipments.update(shipment.id, {
      quote: {
        ...((shipment.quote ?? {}) as any),
        creationAttempts: nextAttempt,
        lastCreateError: msg.slice(0, 500),
        nextRetryAt: uncertain ? null : nextRetryAtIso,
        creationUncertain: uncertain,
        lastCreateStatus: statusCode,
      },
    });
    this.log.error(`Failed to create ShipBubble label for order ${shipment.orderId}: ${msg}`);
    notifyTasks.push({ kind: 'role', role: 'admin', input: {
      type: 'shipment.failed',
      title: uncertain ? 'Shipment creation uncertain' : 'Shipment label creation failed',
      body: `Order #${shipment.orderId.slice(0, 8)}: ${msg}`.slice(0, 120),
      data: {
        orderId: shipment.orderId,
        shipmentId: shipment.id,
        statusCode: String(statusCode ?? ''),
        uncertain: String(uncertain),
        url: `/admin/orders/${shipment.orderId}`,
      },
    } });
  }

  /** Used by the retry/backoff job; shares the exact same creation + reconciliation path. */
  async retryShipmentCreation(shipmentId: string) {
    const shipment = await this.shipments.findOne({ where: { id: shipmentId } });
    if (!shipment) return false;
    const notifyTasks: NotifyTask[] = [];
    await this.createOutboundShipmentForOrder(shipment.orderId, notifyTasks);
    await this.dispatchNotifications(notifyTasks);
    return true;
  }

  private async onBachsPaymentFailed(payload: any, notifyTasks: NotifyTask[]) {
    const data = payload?.data ?? {};
    const reference = data?.reference ?? null;
    const checkoutId = data?.checkout_id ?? null;
    const chargeId = data?.charge_id ?? null;
    const groupId = data?.metadata?.orderGroupId ?? null;

    const payment = (reference ? await this.payments.findOne({ where: { providerReference: String(reference) } }) : null)
      ?? (checkoutId ? await this.payments.findOne({ where: { checkoutId: String(checkoutId) } }) : null)
      ?? (chargeId ? await this.payments.findOne({ where: { chargeId: String(chargeId) } }) : null)
      ?? (groupId ? await this.payments.findOne({ where: { orderGroupId: String(groupId) } }) : null);
    if (!payment || payment.status === PaymentStatus.Paid) return;

    await this.ds.transaction(async (m) => {
      const fresh = await m.getRepository(Payment).findOne({ where: { id: payment.id }, lock: { mode: 'pessimistic_write' } });
      if (!fresh || fresh.status === PaymentStatus.Paid) return;
      if (isBachsEventStale(payload, (fresh.rawEvent as any)?.created_at)) return;
      fresh.rawEvent = payload;
      const expired = payload?.type === 'checkout.expired';
      // bachs.md §5: collection.failed leaves the checkout OPEN so the buyer can retry;
      // do NOT cancel the order or release its reserved stock.
      fresh.status = expired ? PaymentStatus.Failed : fresh.status;
      fresh.failureReason = expired ? 'Checkout expired' : 'Collection failed; checkout remains open';
      await m.getRepository(Payment).save(fresh);

      if (expired && fresh.orderId) {
        const order = await m.getRepository(Order).findOne({
          where: { id: fresh.orderId },
          relations: { items: true },
          lock: { mode: 'pessimistic_write' },
        });
        if (order && order.status === OrderStatus.PendingPayment) {
          for (const item of order.items) {
            await m.query(`UPDATE product SET stock = stock + $1 WHERE id = $2`, [item.quantity, item.productId]);
          }
          order.status = OrderStatus.Cancelled;
          await m.getRepository(Order).save(order);
          notifyTasks.push({ kind: 'user', userId: order.buyerId, input: {
            type: 'order.expired',
            title: 'Order not completed',
            body: 'Your payment was not completed, so the order was cancelled.'.slice(0, 120),
            data: { orderId: order.id, url: '/cart' },
          } });
        }
      }
    });
  }

  private async onBachsRefundEvent(payload: any, type: string, notifyTasks: NotifyTask[]) {
    const data = payload?.data ?? {};
    const refundId = data?.refund_id ?? null;
    const chargeId = data?.charge_id ?? null;
    const reference = data?.reference ?? null;
    const payment = (chargeId ? await this.payments.findOne({ where: { chargeId: String(chargeId) } }) : null)
      ?? (refundId ? await this.payments.findOne({ where: { refundReference: String(refundId) } }) : null)
      ?? (reference ? await this.payments.findOne({ where: { providerReference: String(reference) } }) : null);
    if (!payment) return;

    const status = type === 'refund.paid' ? 'paid' : type === 'refund.failed' ? 'failed' : 'processing';
    await this.ds.transaction(async (m) => {
      const fresh = await m.getRepository(Payment).findOne({ where: { id: payment.id }, lock: { mode: 'pessimistic_write' } });
      if (!fresh) return;
      if (isBachsEventStale(payload, (fresh.rawEvent as any)?.created_at)) return;
      const wasPaid = fresh.refundStatus === 'paid';
      fresh.rawEvent = payload;
      fresh.refundStatus = wasPaid ? 'paid' : status;
      fresh.refundReference = refundId ? String(refundId) : fresh.refundReference;
      if (type === 'refund.failed' && !wasPaid) fresh.failureReason = 'Bachs refund failed';
      await m.getRepository(Payment).save(fresh);
      if (type === 'refund.paid' && fresh.orderId) {
        await m.getRepository(Order).update({ id: fresh.orderId }, { status: OrderStatus.Refunded });
      }
    });
    // bachs.md §8: if the order was already released to the seller, take the
    // seller's share back before/after refunding (outside any DB transaction).
    if (type === 'refund.paid' && payment.orderId && payment.rawEvent?.type !== 'refund.paid') {
      const refundAmount = data?.refunded_amount ?? data?.requested_amount;
      const refundKobo = refundAmount != null ? bachsAmountToKobo(String(refundAmount)) : 0;
      await this.escrow.takeBackReleasedFunds(
        payment.orderId,
        refundKobo || Number(payment.amountKobo ?? 0),
        refundId ? String(refundId) : String(payload?.id ?? 'refund'),
      );
    }
    if (type === 'refund.failed' && payment.orderId) {
      const order = await this.orders.findOne({ where: { id: payment.orderId } });
      if (order) notifyTasks.push({ kind: 'role', role: 'admin', input: {
        type: 'refund.failed',
        title: 'Refund failed',
        body: `Refund for order #${order.id.slice(0, 8)} failed; retry required.`.slice(0, 120),
        data: { orderId: order.id, url: `/admin/orders/${order.id}` },
      } });
    }
  }

  private async onBachsPayoutEvent(payload: any, type: string, notifyTasks: NotifyTask[]) {
    // bachs.md §7: payout.failed/payout.paid data uses withdrawal_id (= pay_...).
    const data = payload?.data ?? {};
    const payoutId = data?.withdrawal_id ?? data?.payout_id ?? data?.id ?? null;
    const reference = data?.reference ?? null;
    const payout = (payoutId ? await this.payouts.findOne({ where: { providerReference: String(payoutId) } }) : null)
      ?? (reference ? await this.payouts.findOne({ where: { providerReference: String(reference) } }) : null);
    if (!payout) {
      this.log.warn(`Bachs ${type} for unknown payout (${payoutId ?? reference})`);
      return;
    }
    if (payout.status === PayoutStatus.Paid) return; // never regress
    if (type !== 'payout.paid' && type !== 'payout.failed') return; // creation does not confirm delivery

    const nextStatus = type === 'payout.paid' ? PayoutStatus.Paid : PayoutStatus.Failed;
    await this.ds.transaction(async (m) => {
      const fresh = await m.getRepository(Payout).findOne({ where: { id: payout.id }, lock: { mode: 'pessimistic_write' } });
      if (!fresh || fresh.status === PayoutStatus.Paid) return;
      fresh.status = nextStatus;
      if (type === 'payout.failed') fresh.failureReason = 'Bachs payout failed; funds returned to seller balance';
      await m.getRepository(Payout).save(fresh);
      if (type === 'payout.paid') {
        await m.getRepository(LedgerEntry).update({ payoutId: fresh.id }, { status: LedgerEntryStatus.Paid });
      } else {
        await m.getRepository(LedgerEntry).update({ payoutId: fresh.id }, { payoutId: null as any });
      }
    });
    notifyTasks.push({ kind: 'user', userId: payout.sellerId, input: {
      type: type === 'payout.paid' ? 'payout.completed' : 'payout.failed',
      title: type === 'payout.paid' ? 'Payout completed' : 'Payout failed',
      body: type === 'payout.paid'
        ? `${formatNgn(Number(payout.amountKobo))} was paid to your bank account.`.slice(0, 120)
        : 'Your payout failed; funds were returned to your Bachs balance.'.slice(0, 120),
      data: { payoutId: payout.id, url: '/seller/earnings' },
    } });
  }

  private async onBachsPayoutDestinationApproved(payload: any, notifyTasks: NotifyTask[]) {
    const accountId = payload?.account ?? payload?.organization_id ?? payload?.data?.account_id;
    if (!accountId) return;
    const app = await this.sellerApps.findOne({ where: { bachsAccountId: String(accountId) }, relations: { user: true } });
    if (!app) return;
    notifyTasks.push({ kind: 'user', userId: app.user.id, input: {
      type: 'payout.destination_approved',
      title: 'Bank account approved',
      body: 'Your payout destination is approved and ready for weekly payouts.'.slice(0, 120),
      data: { url: '/seller/bank' },
    } });
  }

  /** bachs.md §3/§6: keep local capability statuses in sync with account/capability webhooks. */
  private async syncSellerCapabilities(payload: any): Promise<void> {
    // account.updated/capability.updated payload fields are not fully verified (§15):
    // accept documented account id and capability names leniently, never guess status.
    const data = payload?.data ?? {};
    const accountId = String(
      payload?.account ?? payload?.organization_id ?? data?.account_id ?? data?.id ?? '',
    );
    if (!accountId.startsWith('acct_')) return;
    const caps = data?.capabilities ?? data?.capability ?? {};
    const payoutsStatus = caps?.payouts?.status ?? data?.payouts?.status;
    const transfersStatus = caps?.platform_transfers?.status ?? data?.platform_transfers?.status;
    const patch: Partial<SellerApplication> = {};
    if (typeof payoutsStatus === 'string') patch.payoutsCapabilityStatus = payoutsStatus;
    if (typeof transfersStatus === 'string') patch.transfersCapabilityStatus = transfersStatus;
    if (!Object.keys(patch).length) return;
    await this.sellerApps.update({ bachsAccountId: accountId } as any, patch);
  }

  /**
   * Admin-only idempotent backfill: replay stored account.updated/capability.updated
   * webhook payloads so sellers onboarded before capability sync have current status.
   * No provider calls, no invented endpoints, safe to run repeatedly.
   */
  async backfillBachsCapabilities() {
    const capabilityEvents = await this.events.find({
      where: [
        { provider: 'bachs', type: 'account.updated' },
        { provider: 'bachs', type: 'capability.updated' },
      ],
      order: { occurredAt: 'ASC' },
    });
    let updated = 0;
    for (const event of capabilityEvents) {
      const before = await this.sellerApps.find();
      await this.syncSellerCapabilities(event.payload);
      const after = await this.sellerApps.find();
      if (JSON.stringify(before) !== JSON.stringify(after)) updated++;
    }
    return { replayed: capabilityEvents.length, updated };
  }

  private async onBachsDispute(payload: any, type: string, notifyTasks: NotifyTask[]) {
    const data = payload?.data ?? {};
    const chargeId = data?.charge_id || data?.payment_id || data?.reference || data?.charge?.id;
    await this.ds.transaction(async (m) => {
      const payment = chargeId ? await m.getRepository(Payment).findOne({ where: { chargeId: String(chargeId) } }) : null;
      const order = payment?.orderId
        ? await m.getRepository(Order).findOne({ where: { id: payment.orderId } })
        : (chargeId ? await m.getRepository(Order).findOne({ where: { chargeId: String(chargeId) } }) : null);
      const idempotencyKey = `chargeback:${payload?.id ?? chargeId}:${type}`;
      const existing = await m.getRepository(LedgerEntry).findOne({ where: { idempotencyKey } });
      if (existing) return;

      // No USD->NGN conversion or invented fee estimates. Only write an NGN ledger
      // entry when the webhook carries a verified NGN dispute fee amount/currency.
      const feeKobo = verifiedNgnDisputeFeeKobo(data);
      if (feeKobo != null && feeKobo > 0) {
        await m.getRepository(LedgerEntry).save(m.getRepository(LedgerEntry).create({
          sellerId: null,
          orderId: order?.id ?? null,
          type: LedgerEntryType.ChargebackFee,
          amountKobo: String(-feeKobo),
          status: LedgerEntryStatus.Available,
          availableAt: new Date(),
          note: `Bachs ${type} for charge ${chargeId ?? 'unknown'}`.slice(0, 255),
          idempotencyKey,
        }));
      } else {
        notifyTasks.push({ kind: 'role', role: 'admin', input: {
          type: 'dispute.fee_unknown',
          title: 'Dispute fee not recorded',
          body: `${type} had no verified NGN fee; no NGN ledger entry was created.`.slice(0, 120),
          data: { eventId: payload?.id ?? '', chargeId: String(chargeId ?? ''), url: `/admin/disputes/${payload?.id ?? 'unknown'}` },
        } });
      }

      if (type === 'dispute.created' || type === 'dispute.lost' || type === 'dispute.alert.created') {
        if (order) {
          const held = await m.getRepository(LedgerEntry).find({ where: { orderId: order.id, type: LedgerEntryType.Sale, status: LedgerEntryStatus.Held } });
          for (const entry of held) {
            entry.status = LedgerEntryStatus.Frozen;
            entry.note = [entry.note, `Frozen due to ${type} ${payload?.id ?? chargeId ?? 'unknown'}`].filter(Boolean).join(' | ').slice(0, 255);
            await m.getRepository(LedgerEntry).save(entry);
          }
          this.log.warn(`Dispute on order ${order.id}; froze ${held.length} held ledger entr${held.length === 1 ? 'y' : 'ies'}`);
        }
      }
    });
    notifyTasks.push({ kind: 'role', role: 'admin', input: {
      type: 'dispute.opened',
      title: `Bachs ${type}`,
      body: `A payment dispute (${type}) requires admin attention.`.slice(0, 120),
      data: { chargeId: String(chargeId ?? ''), url: `/admin/disputes/${payload?.id ?? 'unknown'}` },
    } });
  }

  async handleShipbubble(rawBody: Buffer, headers: Record<string, string | string[] | undefined>, payload: any) {
    this.shipbubble.verifyWebhookSignature(rawBody, headers);

    const { eventId, eventName } = shipbubbleDedupeKey(payload);
    if (!eventName) return { received: true, ignored: 'missing_event' };
    const type = eventName;

    return this.runSerializedShipbubbleEvent(`shipbubble:${eventId}`, async () => {
      const existing = await this.events.findOne({ where: { provider: 'shipbubble', eventId } });
      if (existing?.processedAt) return { received: true, deduped: true };

      let event = existing;
      if (!event) {
        try {
          event = await this.events.save(this.events.create({ provider: 'shipbubble', eventId, type, payload, processedAt: null }));
        } catch (e: any) {
          const raced = await this.events.findOne({ where: { provider: 'shipbubble', eventId } });
          if (raced?.processedAt) return { received: true, deduped: true };
          if (!raced) throw e;
          event = raced;
        }
      }

      const notifyTasks: NotifyTask[] = [];
      try {
        await this.onShipbubbleEvent(payload, notifyTasks);
        event.processedAt = new Date();
        await this.events.save(event);
      } catch (e: any) {
        this.log.error(`ShipBubble webhook processing failed: ${e?.message ?? e}`, e?.stack);
        throw e;
      }
      await this.dispatchNotifications(notifyTasks);
      return { received: true };
    });
  }

  /**
   * Also used by the stale-tracking poll job and uncertain-create reconciliation
   * so webhook and polling behaviour (including dedupe) stay identical.
   */
  async applyShipbubbleStatus(record: any, eventType = 'shipment.status.changed') {
    const payload = { ...record, event: record.event ?? eventType };
    const { eventId, eventName } = shipbubbleDedupeKey(payload);
    if (!eventName) return 0;
    return this.runSerializedShipbubbleEvent(`shipbubble:${eventId}`, async () => {
      const existing = await this.events.findOne({ where: { provider: 'shipbubble', eventId } });
      if (existing?.processedAt) return 0;
      let event = existing;
      if (!event) {
        try {
          event = await this.events.save(this.events.create({ provider: 'shipbubble', eventId, type: eventName, payload, processedAt: null }));
        } catch (e: any) {
          const raced = await this.events.findOne({ where: { provider: 'shipbubble', eventId } });
          if (raced?.processedAt) return 0;
          if (!raced) throw e;
          event = raced;
        }
      }
      const notifyTasks: NotifyTask[] = [];
      await this.onShipbubbleEvent(payload, notifyTasks);
      event.processedAt = new Date();
      await this.events.save(event);
      await this.dispatchNotifications(notifyTasks);
      return notifyTasks.length;
    });
  }

  private async onShipbubbleEvent(payload: any, notifyTasks: NotifyTask[]) {
    const data = payload?.data && typeof payload.data === 'object' ? payload.data : payload ?? {};
    const shipbubbleOrderId = String(data?.order_id ?? payload?.order_id ?? data?.shipment_id ?? data?.id ?? '').trim();
    const eventType = String(payload?.event ?? data?.event ?? '').toLowerCase().trim();
    const statusRaw = String(data?.status ?? payload?.status ?? '').toLowerCase().trim();
    if (eventType.startsWith('wallet.')) {
      const isLow = eventType === 'wallet.threshold.alert' || eventType === 'wallet.auto_topup.failed' || eventType.includes('low');
      notifyTasks.push({ kind: 'role', role: 'admin', input: {
        type: isLow ? 'wallet.low' : 'wallet.alert',
        title: eventType === 'wallet.auto_topup.failed' ? 'ShipBubble auto top-up failed' : 'ShipBubble wallet alert',
        body: `ShipBubble wallet event: ${eventType}`.slice(0, 120),
        data: { event: eventType, url: '/admin/shipping' },
      } });
      return;
    }
    if (!shipbubbleOrderId) return;

    // Addendum G: delivery failure / return-to-sender is inferred from events[].message,
    // never from an invented ShipBubble status. Flag admins for explicit action.
    const eventMessages = Array.isArray(data?.events)
      ? data.events.map((e: any) => String(e?.message ?? e?.description ?? e?.title ?? '')).filter(Boolean)
      : [];
    const failureMessage = eventMessages.find((m: string) =>
      /delivery failed|failed delivery|undeliverable|return(?:ed)? to sender|return to origin/i.test(m),
    );
    if (failureMessage) {
      notifyTasks.push({ kind: 'role', role: 'admin', input: {
        type: 'shipment.failed',
        title: 'Courier reported delivery failure',
        body: `ShipBubble ${shipbubbleOrderId}: ${failureMessage}`.slice(0, 120),
        data: { shipbubbleOrderId, url: '/admin/orders' },
      } });
    }

    const trackingNumber = data?.courier?.tracking_code ?? data?.tracking_code ?? null;
    const trackingUrl = data?.tracking_url ?? null;

    await this.ds.transaction(async (m) => {
      const shipment = await m.getRepository(Shipment).findOne({
        where: { shipbubbleId: shipbubbleOrderId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!shipment) {
        this.log.warn(`Shipment not found for shipbubble id ${shipbubbleOrderId}`);
        return;
      }
      const order = await m.getRepository(Order).findOne({ where: { id: shipment.orderId }, relations: { items: true } });
      if (!order) return;

      const events = Array.isArray(shipment.events) ? shipment.events : [];
      events.push({ at: new Date().toISOString(), event: eventType, status: statusRaw, payload });
      shipment.events = events;
      shipment.lastTrackedAt = new Date();
      if (trackingNumber) shipment.trackingNumber = String(trackingNumber);
      if (trackingUrl) shipment.trackingUrl = String(trackingUrl);
      if (data?.waybill_document) shipment.labelUrl = String(data.waybill_document);

      const mapped = mapShipbubbleStatus(statusRaw, eventType);
      // Terminal/cancelled state must not be overwritten by late webhooks or polls.
      if (shipment.status === ShipmentStatus.Cancelled) {
        await m.getRepository(Shipment).save(shipment);
        return;
      }
      if (mapped && !canTransitionShipmentStatus(shipment.status, mapped)) {
        this.log.debug(`Ignoring backwards/invalid ShipBubble status ${shipment.status} -> ${mapped} for ${shipbubbleOrderId}`);
        await m.getRepository(Shipment).save(shipment);
        return;
      }
      if (mapped) shipment.status = mapped;

      const actualTracking = shipment.trackingNumber ? String(shipment.trackingNumber) : null;

      if (mapped === ShipmentStatus.PickedUp || mapped === ShipmentStatus.InTransit) {
        if (shipment.direction === ShipmentDirection.Outbound) {
          order.status = OrderStatus.InTransit;
          if (mapped === ShipmentStatus.PickedUp && actualTracking && !shipment.pickupNotifiedAt) {
            shipment.pickupNotifiedAt = new Date();
            notifyTasks.push({ kind: 'user', userId: order.sellerId, input: {
              type: 'order.pickup',
              title: 'Parcel picked up',
              body: `Order #${order.id.slice(0, 8)} was collected. Tracking: ${actualTracking}`.slice(0, 120),
              data: { orderId: order.id, trackingNumber: actualTracking, url: `/seller/orders/${order.id}` },
            } });
          }
        } else {
          // Return shipment picked up from buyer -> notify seller with return.in_transit.
          if (!shipment.pickupNotifiedAt) {
            shipment.pickupNotifiedAt = new Date();
            notifyTasks.push({ kind: 'user', userId: order.sellerId, input: {
              type: 'return.in_transit',
              title: 'Return on the way',
              body: `Return for order #${order.id.slice(0, 8)} is in transit.${actualTracking ? ` Tracking: ${actualTracking}` : ''}`.slice(0, 120),
              data: { orderId: order.id, trackingNumber: actualTracking ?? '', url: `/seller/returns` },
            } });
          }
        }
      }

      if (eventType === 'shipment.waybill.updated' && actualTracking && !shipment.pickupNotifiedAt && shipment.direction === ShipmentDirection.Outbound) {
        shipment.pickupNotifiedAt = new Date();
        notifyTasks.push({ kind: 'user', userId: order.sellerId, input: {
          type: 'order.pickup',
          title: 'Tracking number assigned',
          body: `Order #${order.id.slice(0, 8)} tracking: ${actualTracking}`.slice(0, 120),
          data: { orderId: order.id, trackingNumber: actualTracking, url: `/seller/orders/${order.id}` },
        } });
      }

      if (eventType === 'shipment.sla.updated') {
        notifyTasks.push({ kind: 'user', userId: order.buyerId, input: {
          type: 'order.delivery_delayed',
          title: 'Delivery ETA updated',
          body: String(data?.delay_reason ?? 'Courier updated the delivery ETA.').slice(0, 120),
          data: { orderId: order.id, url: `/orders/${order.id}` },
        } });
      }

      if (mapped === ShipmentStatus.Delivered) {
        if (shipment.direction === ShipmentDirection.Outbound) {
          const alreadyDelivered = !!order.deliveredAt || order.status === OrderStatus.Delivered;
          order.status = OrderStatus.Delivered;
          order.deliveredAt = order.deliveredAt ?? new Date();
          const windowDays = this.maxReturnWindowDays(order.items);
          order.returnWindowEndsAt = order.returnWindowEndsAt ?? new Date(order.deliveredAt.getTime() + windowDays * 24 * 60 * 60 * 1000);

          if (!alreadyDelivered) {
            notifyTasks.push({ kind: 'user', userId: order.buyerId, input: {
              type: 'order.delivered',
              title: 'Order delivered',
              body: `Check your items. You can request a return within ${windowDays} days.`.slice(0, 120),
              data: { orderId: order.id, url: `/orders/${order.id}` },
            } });
            notifyTasks.push({ kind: 'user', userId: order.sellerId, input: {
              type: 'order.delivered',
              title: 'Order delivered',
              body: `Order #${order.id.slice(0, 8)} was delivered. Payment is held until the return window ends.`.slice(0, 120),
              data: { orderId: order.id, url: `/seller/orders/${order.id}` },
            } });
          }
        } else {
          // `completed` on a return shipment means the item was RECEIVED, not refunded.
          const ret = shipment.returnRequestId
            ? await m.getRepository(ReturnRequest).findOne({ where: { id: shipment.returnRequestId } })
            : await m.getRepository(ReturnRequest).findOne({ where: { returnShipmentId: shipment.id } });
          if (ret && ret.status !== ReturnStatus.Received && ![ReturnStatus.Refunded, ReturnStatus.Closed, ReturnStatus.Rejected].includes(ret.status)) {
            ret.status = ReturnStatus.Received;
            ret.receivedAt = ret.receivedAt ?? new Date();
            await m.getRepository(ReturnRequest).save(ret);
            notifyTasks.push({ kind: 'role', role: 'admin', input: {
              type: 'return.received',
              title: 'Return received',
              body: `Inspect and decide on the refund for order #${order.id.slice(0, 8)}.`.slice(0, 120),
              data: { returnId: ret.id, orderId: order.id, url: `/admin/returns/${ret.id}` },
            } });
          }
        }
      }

      if (mapped === ShipmentStatus.Cancelled) {
        if (shipment.direction === ShipmentDirection.Outbound && order.status !== OrderStatus.Cancelled) {
          order.status = OrderStatus.Cancelled;
          notifyTasks.push({ kind: 'user', userId: order.buyerId, input: {
            type: 'order.cancelled',
            title: 'Order cancelled',
            body: `Order #${order.id.slice(0, 8)} was cancelled.`.slice(0, 120),
            data: { orderId: order.id, url: `/orders/${order.id}` },
          } });
          notifyTasks.push({ kind: 'user', userId: order.sellerId, input: {
            type: 'order.cancelled',
            title: 'Order cancelled',
            body: `Order #${order.id.slice(0, 8)} was cancelled.`.slice(0, 120),
            data: { orderId: order.id, url: `/seller/orders/${order.id}` },
          } });
        }
      }

      await m.getRepository(Shipment).save(shipment);
      await m.getRepository(Order).save(order);
    });
  }

  private async refreshShipmentQuoteIfNeeded(order: Order, shipment: Shipment, notifyTasks: NotifyTask[]) {
    const q = (shipment.quote ?? {}) as any;
    const quotedAt = q.quoted_at ? new Date(String(q.quoted_at)).getTime() : 0;
    const tokenAgeMs = quotedAt ? Date.now() - quotedAt : 0;
    const tokenExpired = !!quotedAt && tokenAgeMs > 7 * 24 * 60 * 60 * 1000;
    const pickupDate = q.pickup_date ? String(q.pickup_date) : null;
    const todayLagos = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const pickupPassed = !!pickupDate && pickupDate < todayLagos;
    if (!tokenExpired && !pickupPassed && shipment.requestToken) return;

    const addr = (order.shippingAddress ?? {}) as any;
    const senderCode = q.sender_address_code ?? q.senderAddressCode;
    const receiverCode = q.reciever_address_code ?? addr.addressCode ?? addr.address_code;
    if (!senderCode || !receiverCode) return;

    const items = await this.ds.getRepository(OrderItem).find({ where: { orderId: order.id } });
    if (!items.length) return;
    let payload;
    try {
      payload = buildRatePayload({
        senderAddressCode: Number(senderCode),
        receiverAddressCode: Number(receiverCode),
        pickupDate: nextPickupDate(),
        lines: items.map((i) => ({
          name: i.name,
          description: i.name,
          unitAmountNgn: (Number(i.unitPriceKobo) / 100).toFixed(2),
          weightKg: i.weightKgSnapshot,
          lengthCm: i.lengthCmSnapshot,
          widthCm: i.widthCmSnapshot,
          heightCm: i.heightCmSnapshot,
          quantity: i.quantity,
        })),
      });
    } catch (e: any) {
      throw new Error(e?.message ?? 'Invalid shipping snapshot on refresh');
    }
    const rates = await this.shipbubble.getRates(payload);
    const valid = (rates?.couriers ?? []).filter((r: any) => {
      const st = String(r.service_type ?? 'pickup').toLowerCase();
      return st === 'pickup' && r.service_code && r.courier_id != null && Number(r.total ?? r.rate_card_amount) > 0;
    });
    if (!rates?.request_token || !valid.length) throw new Error('No pickup rates available on refresh');
    // Prefer same courier/service; else cheapest.
    const currentService = shipment.serviceCode;
    const chosen = valid.find((r: any) => String(r.service_code) === String(currentService)) ??
      valid.reduce((a: any, b: any) => Number(b.rate_card_amount ?? b.total) < Number(a.rate_card_amount ?? a.total) ? b : a);
    const newTotalKobo = bachsAmountToKobo(String(chosen.total ?? chosen.rate_card_amount));
    const oldTotalKobo = Number(q.total_kobo ?? bachsAmountToKobo(String(q.total ?? chosen.total ?? 0)));

    const updatedQuote = {
      ...q,
      request_token: rates.request_token,
      courier_id: chosen.courier_id,
      service_code: chosen.service_code,
      service_type: 'pickup',
      rate_card_amount: chosen.rate_card_amount,
      total: chosen.total,
      rate_card_amount_kobo: bachsAmountToKobo(String(chosen.rate_card_amount ?? chosen.total)),
      total_kobo: newTotalKobo,
      quoted_at: new Date().toISOString(),
      pickup_date: payload.pickup_date,
      refreshed_at: new Date().toISOString(),
    };

    if (newTotalKobo > oldTotalKobo) {
      // Platform absorbs difference; never increase buyer-charged amount.
      updatedQuote.platform_absorbed_shipping_kobo = newTotalKobo - oldTotalKobo;
      updatedQuote.platform_absorbed_shipping_reason = 'refreshed_shipbubble_total_higher';
      await this.shipments.update(shipment.id, {
        requestToken: rates.request_token,
        serviceCode: String(chosen.service_code),
        courierId: String(chosen.courier_id),
        costKobo: String(newTotalKobo),
        quote: updatedQuote,
      });
      notifyTasks.push({ kind: 'role', role: 'admin', input: {
        type: 'shipment.manual_review',
        title: 'Shipping cost difference absorbed',
        body: `Order #${order.id.slice(0, 8)} refreshed ShipBubble total increased; platform absorbs difference.`.slice(0, 120),
        data: { orderId: order.id, oldTotalKobo: String(oldTotalKobo), newTotalKobo: String(newTotalKobo), url: `/admin/orders/${order.id}` },
      } });
    } else {
      await this.shipments.update(shipment.id, {
        requestToken: rates.request_token,
        serviceCode: String(chosen.service_code),
        courierId: String(chosen.courier_id),
        costKobo: String(newTotalKobo),
        quote: updatedQuote,
      });
    }
  }

  private async dispatchNotifications(tasks: NotifyTask[]) {
    for (const task of tasks) {
      if (task.kind === 'user') await safeNotify(this.notifications, task.userId, task.input);
      else await safeNotifyRole(this.notifications, task.role, task.input);
    }
  }

  private maxReturnWindowDays(items: { returnPolicy: any }[]): number {
    const days = items.map((i) => Number(i?.returnPolicy?.windowDays ?? config.returnWindowDays));
    return Math.max(config.returnWindowDays, ...days, 0);
  }
}

/**
 * ShipBubble addendum B: no provider event ID; deterministic dedupe key
 * sha256(event + order_id + status + last package_status[].datetime).
 */
function shipbubbleDedupeKey(payload: any): { eventId: string; eventName: string } {
  const data = payload?.data && typeof payload.data === 'object' ? payload.data : payload ?? {};
  const eventName = String(payload?.event ?? data?.event ?? payload?.type ?? '').trim();
  const status = String(payload?.status ?? data?.status ?? '').trim();
  const orderId = String(payload?.order_id ?? data?.order_id ?? payload?.shipment_id ?? data?.shipment_id ?? data?.id ?? '').trim();
  const pkg = Array.isArray(data?.package_status)
    ? data.package_status
    : Array.isArray(payload?.package_status) ? payload.package_status : [];
  const lastPkgDt = pkg.length
    ? String(pkg[pkg.length - 1]?.datetime ?? pkg[pkg.length - 1]?.created_at ?? pkg[pkg.length - 1]?.timestamp ?? '')
    : '';
  // Wallet events may not have an order_id; still require a stable dedupe key.
  const eventId = createHash('sha256')
    .update(`${eventName}${orderId}${status}${lastPkgDt}`)
    .digest('hex');
  return { eventId, eventName };
}

/**
 * ShipBubble addendum G: only pending/confirmed/picked_up/in_transit/completed/cancelled exist.
 * Do NOT map to failed/returned/delivery_failed.
 */
function mapShipbubbleStatus(statusRaw: string, eventType = ''): ShipmentStatus | null {
  const s = String(statusRaw || '').toLowerCase().trim();
  const e = String(eventType || '').toLowerCase().trim();
  // Trust the actual documented status first; fall back to the event only when
  // status is absent/unrecognized (sample payloads reuse event names).
  if (s === 'pending') return ShipmentStatus.Pending;
  if (s === 'confirmed') return ShipmentStatus.Confirmed;
  if (s === 'picked_up') return ShipmentStatus.PickedUp;
  if (s === 'in_transit') return ShipmentStatus.InTransit;
  if (s === 'completed') return ShipmentStatus.Delivered;
  if (s === 'cancelled') return ShipmentStatus.Cancelled;
  if (e === 'shipment.cancelled') return ShipmentStatus.Cancelled;
  if (e.includes('completed') || e.includes('delivered')) return ShipmentStatus.Delivered;
  if (e.includes('in_transit')) return ShipmentStatus.InTransit;
  if (e.includes('picked_up')) return ShipmentStatus.PickedUp;
  if (e.includes('confirmed')) return ShipmentStatus.Confirmed;
  if (e === 'shipment.label.created' || e.includes('label.created')) return ShipmentStatus.Pending;
  // Unknown/unmapped values are ignored (no invented status mapping).
  return null;
}

/** Canonical entity key used to scope bachs.md §11 out-of-order comparisons. */
function bachsEventSubject(payload: any): string | null {
  const d = payload?.data ?? {};
  const key = d.withdrawal_id ?? d.reference ?? d.checkout_id ?? d.charge_id ?? d.payment_id ??
    d.dispute_id ?? d.account_id ?? payload?.account ?? payload?.organization_id ?? d.id ?? '';
  const s = String(key ?? '').trim();
  return s || null;
}

function bachsEventGroup(type: string): string {
  if (type.startsWith('payout')) return 'payout';
  if (type.startsWith('refund')) return 'refund';
  if (type.startsWith('dispute')) return 'dispute';
  if (type === 'account.updated' || type === 'capability.updated') return 'account';
  if (type === 'transfer.created') return 'transfer';
  if (
    type === 'checkout.completed' ||
    type === 'checkout.expired' ||
    type === 'collection.succeeded' ||
    type === 'collection.failed'
  ) {
    return 'payment';
  }
  return type;
}

/** bachs.md §11: do not overwrite newer state with an older created_at event. */
function isBachsEventStale(incoming: any, storedCreatedAt: unknown): boolean {
  const incomingAt = incoming?.created_at ? new Date(String(incoming.created_at)).getTime() : NaN;
  const storedAt = storedCreatedAt ? new Date(String(storedCreatedAt)).getTime() : NaN;
  return Number.isFinite(incomingAt) && Number.isFinite(storedAt) && incomingAt < storedAt;
}

/**
 * Typed placeholder for unverified dispute.* payloads (bachs.md §15).
 * Only accepts a verified NGN decimal amount; never converts USD or guesses a fee.
 */
function verifiedNgnDisputeFeeKobo(data: any): number | null {
  const feeCurrency = String(data?.fee_currency ?? data?.currency ?? '').toUpperCase();
  if (feeCurrency !== 'NGN') return null;
  const raw = data?.fee_amount ?? data?.dispute_fee ?? data?.fee ?? null;
  if (raw == null) return null;
  const amount = Number(raw);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return bachsAmountToKobo(String(raw));
}

const SHIPBUBBLE_RANK: Record<string, number> = {
  [ShipmentStatus.Pending]: 0,
  [ShipmentStatus.Booked]: 0, // legacy alias for pre-confirmed shipments
  [ShipmentStatus.Confirmed]: 1,
  [ShipmentStatus.PickedUp]: 2,
  [ShipmentStatus.InTransit]: 3,
  [ShipmentStatus.Delivered]: 4,
  [ShipmentStatus.Cancelled]: 99,
};

function canTransitionShipmentStatus(current: ShipmentStatus, next: ShipmentStatus): boolean {
  if (current === next) return true;
  if (current === ShipmentStatus.Cancelled) return false; // terminal
  if (next === ShipmentStatus.Cancelled) return current !== ShipmentStatus.Delivered; // cancel after delivery is not a valid forward move
  const curRank = SHIPBUBBLE_RANK[current];
  const nextRank = SHIPBUBBLE_RANK[next];
  if (curRank == null || nextRank == null) return false;
  if (nextRank < curRank) return false; // never move backwards
  return nextRank >= curRank;
}
