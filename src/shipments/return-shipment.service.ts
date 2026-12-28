import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Order } from '../orders/entities/order.entity.js';
import { OrderItem } from '../orders/entities/order-item.entity.js';
import { SellerApplication } from '../sellers/entities/seller.entity.js';
import { Shipment } from './entities/shipment.entity.js';
import { ShipmentDirection, ShipmentStatus } from './enums/shipment.enum.js';
import { ReturnRequest } from '../returns/entities/return-request.entity.js';
import { ReturnStatus } from '../returns/enums/return.enum.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { safeNotify, safeNotifyRole } from '../utils/safe-notify.js';
import { ShipbubbleService } from './shipbubble.service.js';
import { buildRatePayload } from './shipping-package.util.js';
import { bachsAmountToKobo, fromKobo } from '../utils/money.js';
import { nextPickupDate } from '../utils/pickup-date.js';
import config from '../config/keys.js';
import type { NotifyInput } from '../notifications/interfaces/notification.interface.js';
import type { Role } from '../users/entities/user.entity.js';

export type ReturnNotifyTask =
  | { kind: 'user'; userId: string; input: NotifyInput }
  | { kind: 'role'; role: Role; input: NotifyInput };

export interface ReturnShipmentLine {
  item: OrderItem;
  quantity: number;
}

export interface CreateReturnShipmentInput {
  order: Order;
  /** Only approved return lines/quantities; OrderItem snapshots are the sole source of weight/dimensions. */
  lines: ReturnShipmentLine[];
  returnRequestId?: string | null;
  payer?: 'seller' | 'buyer' | 'platform' | null;
  reason?: string;
}

/**
 * Independent normal ShipBubble return shipment (shipbubble.md §4/§5 + addendum D/H).
 * Replaces POST /shipping/returns/{order_id}/fetch_rates and RETURN_LABELS_ENABLED:
 * sender = original buyer delivery address snapshot, receiver = original seller pickup
 * address snapshot, service_type = "pickup", valid pickup_date, snapshots only.
 */
@Injectable()
export class ReturnShipmentService {
  private readonly log = new Logger(ReturnShipmentService.name);

  constructor(
    @InjectRepository(Shipment) private readonly shipments: Repository<Shipment>,
    @InjectRepository(SellerApplication) private readonly sellerApps: Repository<SellerApplication>,
    @InjectRepository(ReturnRequest) private readonly returns: Repository<ReturnRequest>,
    private readonly shipbubble: ShipbubbleService,
    private readonly notifications: NotificationsService,
    private readonly ds: DataSource,
  ) {}

  async ensureReturnShipment(input: CreateReturnShipmentInput, notifyTasks: ReturnNotifyTask[] = []) {
    const { order, lines, returnRequestId = null, payer = null, reason } = input;
    if (!lines.length) throw new Error('No approved return lines for return shipment');

    // Check existing shipment BEFORE any external call; no duplicate labels/charges.
    const existing = returnRequestId
      ? await this.shipments.findOne({ where: { returnRequestId } })
      : await this.shipments.findOne({ where: { orderId: order.id, direction: ShipmentDirection.Return } });
    if (existing) {
      await this.reconcileOrRetry(existing, input, notifyTasks);
      return { shipment: existing, costKobo: Number(existing.costKobo || 0) };
    }

    const senderCode = Number((order.shippingAddress as any)?.addressCode);
    if (!Number.isFinite(senderCode) || senderCode <= 0) {
      throw new Error('Original buyer delivery address snapshot is missing');
    }
    const originalPickupCode = Number((order.shippingQuote as any)?.sender_address_code);
    const sellerApp = await this.sellerApps.findOne({ where: { user: { id: order.sellerId } } });
    const receiverCode = Number.isFinite(originalPickupCode) && originalPickupCode > 0
      ? originalPickupCode
      : Number(sellerApp?.addressCode);
    if (!Number.isFinite(receiverCode) || receiverCode <= 0) {
      throw new Error('Original seller pickup address snapshot is missing');
    }

    const pickupDate = nextPickupDate();
    let payload;
    try {
      payload = buildRatePayload({
        senderAddressCode: senderCode,
        receiverAddressCode: receiverCode,
        pickupDate,
        deliveryInstructions: `Return shipment for order ${order.id}${reason ? `: ${reason}` : ''}`.slice(0, 255),
        lines: lines.map(({ item, quantity }) => ({
          name: item.name,
          description: item.name,
          unitAmountNgn: fromKobo(Number(item.unitPriceKobo)),
          weightKg: item.weightKgSnapshot,
          lengthCm: item.lengthCmSnapshot,
          widthCm: item.widthCmSnapshot,
          heightCm: item.heightCmSnapshot,
          quantity,
        })),
      });
    } catch (e: any) {
      throw new Error(e?.message ?? 'Invalid return shipping snapshot');
    }

    const rates = await this.shipbubble.getRates(payload);
    const valid = (rates?.couriers ?? []).filter((r) => {
      const st = String(r.service_type ?? 'pickup').toLowerCase();
      const amt = Number(r.rate_card_amount ?? r.total);
      return st === 'pickup' && r.service_code && r.courier_id != null && Number.isFinite(amt) && amt > 0;
    });
    if (!rates?.request_token || !valid.length) {
      throw new Error('No pickup courier is available for the return shipment');
    }
    const chosen = valid.reduce((a, b) =>
      Number(b.rate_card_amount ?? b.total) < Number(a.rate_card_amount ?? a.total) ? b : a,
    );
    const buyerKobo = bachsAmountToKobo(String(chosen.rate_card_amount ?? chosen.total));
    const walletKobo = bachsAmountToKobo(String(chosen.total ?? chosen.rate_card_amount));
    const declaredValueKobo = lines.reduce((s, l) => s + Number(l.item.unitPriceKobo) * l.quantity, 0);
    const quote = {
      request_token: rates.request_token,
      courier_id: chosen.courier_id,
      service_code: chosen.service_code,
      service_type: 'pickup',
      rate_card_amount: chosen.rate_card_amount ?? chosen.total,
      total: chosen.total ?? chosen.rate_card_amount,
      rate_card_amount_kobo: buyerKobo,
      total_kobo: walletKobo,
      currency: chosen.currency ?? 'NGN',
      pickup_date: pickupDate,
      quoted_at: new Date().toISOString(),
      sender_address_code: senderCode,
      reciever_address_code: receiverCode,
      creationAttempts: 0,
    };

    // Persist the pending return shipment BEFORE calling the provider so concurrent
    // approvals/cancellations cannot create duplicates. Lock the return request when present.
    const persisted = await this.ds.transaction(async (m) => {
      if (returnRequestId) {
        const fresh = await m.getRepository(ReturnRequest).findOne({
          where: { id: returnRequestId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!fresh || fresh.status !== ReturnStatus.Approved) return { shipment: null, preexisting: false };
        const already = await m.getRepository(Shipment).findOne({ where: { returnRequestId } });
        if (already) return { shipment: already, preexisting: true };
      } else {
        const already = await m.getRepository(Shipment).findOne({
          where: { orderId: order.id, direction: ShipmentDirection.Return },
        });
        if (already) return { shipment: already, preexisting: true };
      }
      const shipment = m.getRepository(Shipment).create({
        orderId: order.id,
        returnRequestId,
        direction: ShipmentDirection.Return,
        status: ShipmentStatus.Pending,
        costKobo: String(walletKobo),
        declaredValueKobo: String(declaredValueKobo),
        requestToken: rates.request_token,
        serviceCode: String(chosen.service_code),
        courierId: chosen.courier_id != null ? String(chosen.courier_id) : null,
        quote,
        events: [],
      });
      return { shipment: await m.getRepository(Shipment).save(shipment), preexisting: false };
    });
    if (!persisted.shipment) return { shipment: null, costKobo: 0 };
    if (persisted.preexisting) {
      await this.reconcileOrRetry(persisted.shipment, input, notifyTasks);
      return { shipment: persisted.shipment, costKobo: Number(persisted.shipment.costKobo || 0) };
    }

    return this.createLabelForShipment(persisted.shipment, input, notifyTasks);
  }

  private async createLabelForShipment(
    shipment: Shipment,
    input: CreateReturnShipmentInput,
    notifyTasks: ReturnNotifyTask[],
  ) {
    const q = (shipment.quote ?? {}) as any;
    const attempts = Number(q.creationAttempts ?? 0);
    if (shipment.shipbubbleId) return { shipment, costKobo: Number(shipment.costKobo || 0) };
    if (q.creationUncertain) {
      if (!q.creationUncertainNotified) {
        await this.shipments.update(shipment.id, { quote: { ...q, creationUncertainNotified: true } });
        notifyTasks.push({
          kind: 'role', role: 'admin', input: {
            type: 'shipment.failed',
            title: 'Return shipment creation uncertain',
            body: `Return for order #${input.order.id.slice(0, 8)} has an uncertain ShipBubble outcome; reconcile before retry.`.slice(0, 120),
            data: { orderId: input.order.id, shipmentId: shipment.id, returnRequestId: shipment.returnRequestId ?? '', url: `/admin/returns/${shipment.returnRequestId ?? input.order.id}` },
          },
        });
      }
      return { shipment, costKobo: Number(shipment.costKobo || 0) };
    }
    if (attempts >= config.shipmentCreationMaxAttempts) {
      if (!q.retriesExhaustedNotified) {
        await this.shipments.update(shipment.id, { quote: { ...q, retriesExhaustedNotified: true } });
        notifyTasks.push({
          kind: 'role', role: 'admin', input: {
            type: 'shipment.failed',
            title: 'Return shipment retries exhausted',
            body: `Return label for order #${input.order.id.slice(0, 8)} failed after ${attempts} attempts.`.slice(0, 120),
            data: { orderId: input.order.id, shipmentId: shipment.id, returnRequestId: shipment.returnRequestId ?? '', url: `/admin/returns/${shipment.returnRequestId ?? input.order.id}` },
          },
        });
      }
      return { shipment, costKobo: 0 };
    }
    const nextRetryAt = q.nextRetryAt ? new Date(String(q.nextRetryAt)).getTime() : 0;
    if (nextRetryAt && nextRetryAt > Date.now()) return { shipment, costKobo: 0 };

    try {
      // Independent normal ShipBubble label creation (same documented endpoint as outbound).
      const created = await this.shipbubble.createShipment({
        request_token: String(q.request_token),
        service_code: String(q.service_code),
        courier_id: q.courier_id,
      });
      if (!created?.order_id) throw new Error('ShipBubble did not return an order_id');
      const trackingNumber = (created as any).courier?.tracking_code ?? (created as any).tracking_code ?? null;
      await this.ds.transaction(async (m) => {
        const fresh = await m.getRepository(Shipment).findOne({
          where: { id: shipment.id },
          lock: { mode: 'pessimistic_write' },
        });
        if (!fresh || fresh.shipbubbleId) return;
        fresh.shipbubbleId = String(created.order_id);
        fresh.trackingNumber = trackingNumber != null ? String(trackingNumber) : null;
        fresh.trackingUrl = (created as any).tracking_url ?? null;
        fresh.labelUrl = (created as any).waybill_document ?? null;
        fresh.status = ShipmentStatus.Pending;
        fresh.lastTrackedAt = new Date();
        const events = Array.isArray(fresh.events) ? fresh.events : [];
        events.push({ at: new Date().toISOString(), status: (created as any).status, payload: created as any });
        fresh.events = events;
        fresh.quote = { ...q, creationAttempts: attempts + 1, creationUncertain: false, lastCreateError: null, nextRetryAt: null };
        await m.getRepository(Shipment).save(fresh);
        if (fresh.returnRequestId) {
          const ret = await m.getRepository(ReturnRequest).findOne({
            where: { id: fresh.returnRequestId },
            lock: { mode: 'pessimistic_write' },
          });
          if (ret && ret.status === ReturnStatus.Approved) {
            ret.status = ReturnStatus.Shipping;
            ret.returnShipmentId = fresh.id;
            ret.returnShippingKobo = fresh.costKobo;
            ret.returnShippingPaidBy = input.payer ?? ret.returnShippingPaidBy;
            await m.getRepository(ReturnRequest).save(ret);
          }
        }
      });
      const tn = trackingNumber != null ? String(trackingNumber) : null;
      notifyTasks.push({
        kind: 'user', userId: input.order.buyerId, input: {
          type: 'return.approved',
          title: 'Return shipment ready',
          body: tn
            ? `Drop off your return at pickup. Tracking: ${tn}`.slice(0, 120)
            : `Your return for order #${input.order.id.slice(0, 8)} has a shipping label.`.slice(0, 120),
          data: { orderId: input.order.id, returnRequestId: shipment.returnRequestId ?? '', trackingNumber: tn ?? '', url: `/returns/${shipment.returnRequestId ?? input.order.id}` },
        },
      });
      return { shipment: await this.shipments.findOne({ where: { id: shipment.id } }) ?? shipment, costKobo: Number(shipment.costKobo || 0) };
    } catch (e: any) {
      const statusCode = e?.status ?? e?.response?.status ?? null;
      const uncertain = statusCode == null;
      const msg = String(e?.message ?? 'ShipBubble error');
      await this.shipments.update(shipment.id, {
        quote: {
          ...q,
          creationAttempts: attempts + 1,
          lastCreateError: msg.slice(0, 500),
          nextRetryAt: uncertain ? null : new Date(Date.now() + config.shipmentCreationBackoffMs * Math.max(1, attempts + 1)).toISOString(),
          creationUncertain: uncertain,
          lastCreateStatus: statusCode,
        },
      });
      this.log.error(`Failed to create return shipment for order ${input.order.id}: ${msg}`);
      notifyTasks.push({
        kind: 'role', role: 'admin', input: {
          type: 'shipment.failed',
          title: uncertain ? 'Return shipment creation uncertain' : 'Return shipment label failed',
          body: `Order #${input.order.id.slice(0, 8)}: ${msg}`.slice(0, 120),
          data: { orderId: input.order.id, shipmentId: shipment.id, returnRequestId: shipment.returnRequestId ?? '', uncertain: String(uncertain), url: `/admin/returns/${shipment.returnRequestId ?? input.order.id}` },
        },
      });
      return { shipment, costKobo: 0 }; // no confirmed label -> no shipping charge
    }
  }

  private async reconcileOrRetry(shipment: Shipment, input: CreateReturnShipmentInput, notifyTasks: ReturnNotifyTask[]) {
    const q = (shipment.quote ?? {}) as any;
    if (q.creationUncertain && shipment.shipbubbleId) {
      const found = await this.shipbubble.findShipment(shipment.shipbubbleId);
      if (found) {
        // Label exists: reconcile local state without creating another shipment/charge/notification.
        await this.shipments.update(shipment.id, {
          trackingNumber: (found.courier?.tracking_code ?? found.tracking_code)
            ? String(found.courier?.tracking_code ?? found.tracking_code)
            : shipment.trackingNumber,
          trackingUrl: found.tracking_url ?? shipment.trackingUrl,
          labelUrl: found.waybill_document ?? shipment.labelUrl,
          lastTrackedAt: new Date(),
          quote: { ...q, creationUncertain: false },
        });
        return;
      }
      // Provider confirmed no label exists for the recorded id; clear it so a
      // single retry can create one without duplicating an existing label.
      await this.shipments.update(shipment.id, {
        shipbubbleId: null,
        trackingNumber: null,
        quote: { ...q, creationUncertain: false },
      });
      shipment.shipbubbleId = null;
      q.creationUncertain = false;
    }
    if (shipment.shipbubbleId || q.creationUncertain) return;
    await this.createLabelForShipment(shipment, input, notifyTasks);
  }

  /** Retry/reconcile pending or failed return shipment labels (called by the backoff job). */
  async retryReturnShipments(now = new Date()) {
    const candidates = await this.shipments.find({
      where: { direction: ShipmentDirection.Return },
    });
    let processed = 0;
    for (const shipment of candidates) {
      const q = (shipment.quote ?? {}) as any;
      const uncertain = !!q.creationUncertain;
      if (shipment.shipbubbleId && !uncertain) continue;
      if (q.retriesExhaustedNotified && Number(q.creationAttempts ?? 0) >= config.shipmentCreationMaxAttempts && !uncertain) continue;
      const nextRetryAt = q.nextRetryAt ? new Date(String(q.nextRetryAt)).getTime() : 0;
      if (nextRetryAt && nextRetryAt > now.getTime() && !uncertain) continue;

      const order = await this.ds.getRepository(Order).findOne({ where: { id: shipment.orderId } });
      if (!order) continue;
      let lines: ReturnShipmentLine[] = [];
      let payer: ReturnShipmentInputPayer = null;
      if (shipment.returnRequestId) {
        const ret = await this.ds.getRepository(ReturnRequest).findOne({ where: { id: shipment.returnRequestId } });
        if (!ret || ![ReturnStatus.Approved, ReturnStatus.Shipping].includes(ret.status)) continue;
        const item = await this.ds.getRepository(OrderItem).findOne({ where: { id: ret.orderItemId } });
        if (!item) continue;
        lines = [{ item, quantity: ret.quantity }];
        payer = ret.returnShippingPaidBy as ReturnShipmentInputPayer;
      } else {
        const items = await this.shipments.manager.getRepository(OrderItem).find({ where: { orderId: order.id } });
        lines = items.map((item) => ({ item, quantity: item.quantity }));
      }
      const notifyTasks: ReturnNotifyTask[] = [];
      const input: CreateReturnShipmentInput = { order, lines, payer, returnRequestId: shipment.returnRequestId };
      // Reconcile uncertain creation via list/{order_ids} before any retry.
      if ((shipment.quote as any)?.creationUncertain) {
        await this.reconcileOrRetry(shipment, input, notifyTasks);
      } else {
        await this.createLabelForShipment(shipment, input, notifyTasks);
      }
      for (const task of notifyTasks) {
        if (task.kind === 'user') await safeNotify(this.notifications, task.userId, task.input);
        else await safeNotifyRole(this.notifications, task.role, task.input);
      }
      processed++;
    }
    return processed;
  }
}

type ReturnShipmentInputPayer = 'seller' | 'buyer' | 'platform' | null;
