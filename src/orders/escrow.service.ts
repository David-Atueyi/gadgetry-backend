import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, LessThanOrEqual, Repository } from 'typeorm';
import { Order } from './entities/order.entity.js';
import { OrderStatus } from './enums/order-status.enum.js';
import { LedgerEntry } from '../ledger/entities/ledger-entry.entity.js';
import { LedgerEntryStatus, LedgerEntryType } from '../ledger/enums/ledger.enum.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { safeNotify, safeNotifyRole } from '../utils/safe-notify.js';
import { formatNgn, fromKobo } from '../utils/money.js';
import { BachsService } from '../payments/bachs.service.js';
import { SellerApplication } from '../sellers/entities/seller.entity.js';
import config from '../config/keys.js';

@Injectable()
export class EscrowService {
  private readonly log = new Logger(EscrowService.name);

  constructor(
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    @InjectRepository(LedgerEntry) private readonly ledger: Repository<LedgerEntry>,
    @InjectRepository(SellerApplication) private readonly sellerApps: Repository<SellerApplication>,
    private readonly ds: DataSource,
    private readonly notifications: NotificationsService,
    private readonly bachs: BachsService,
  ) {}

  /** Creates held sale ledger entries for paid orders. Idempotent via idempotencyKey. */
  async holdFundsForOrder(orderId: string, manager = this.ds.manager) {
    const order = await manager.getRepository(Order).findOne({ where: { id: orderId }, relations: { items: true } });
    if (!order) return;
    const key = `sale:${order.id}`;
    const existing = await manager.getRepository(LedgerEntry).findOne({ where: { idempotencyKey: key } });
    if (existing) return existing;

    // Seller earns item subtotal less commission; buyer-paid shipping is retained
    // by the platform to pay the ShipBubble wallet (not credited to the seller).
    const gross = Number(order.subtotalKobo);
    const commission = Math.round((gross * config.platformCommissionPercent) / 100);
    const net = gross - commission;
    const entry = manager.getRepository(LedgerEntry).create({
      sellerId: order.sellerId,
      orderId: order.id,
      type: LedgerEntryType.Sale,
      amountKobo: String(net),
      status: LedgerEntryStatus.Held,
      availableAt: null,
      note: commission > 0 ? `Commission ${config.platformCommissionPercent}% deducted` : 'Held until return window closes',
      idempotencyKey: key,
    });
    return manager.getRepository(LedgerEntry).save(entry);
  }

  /**
   * Release held funds for delivered orders whose return window passed and no open return.
   * Frozen held funds, disputes and open returns are skipped. bachs.md §6: require
   * active seller `platform_transfers` capability and sufficient *unencumbered*
   * platform available balance; never transfer a partial amount. The Bachs transfer
   * (Idempotency-Key: release-<orderId>) happens AFTER the DB transaction commits;
   * ledger stays Held until the transfer is confirmed, then becomes Available.
   */
  async releaseDue(now = new Date()) {
    const dueOrders = await this.orders.find({
      where: {
        status: OrderStatus.Delivered,
        returnWindowEndsAt: LessThanOrEqual(now),
      },
    });

    let released = 0;
    for (const order of dueOrders) {
      const outcome = await this.ds.transaction(async (m) => {
        const fresh = await m.getRepository(Order).findOne({
          where: { id: order.id },
          lock: { mode: 'pessimistic_write' },
        });
        if (!fresh || fresh.status !== OrderStatus.Delivered) return null;
        if (!fresh.returnWindowEndsAt || fresh.returnWindowEndsAt > now) return null;

        // Skip if there's an open return, dispute marker, or frozen held funds.
        const openReturn = await m.query(
          `SELECT 1 FROM return_requests WHERE "orderItemId" IN (SELECT id FROM order_items WHERE "orderId" = $1) AND status NOT IN ('rejected','closed','refunded') LIMIT 1`,
          [fresh.id],
        );
        if (openReturn?.length) return null;

        const dispute = await m.getRepository(LedgerEntry).findOne({
          where: { orderId: fresh.id, type: LedgerEntryType.ChargebackFee } as any,
        });
        if (dispute) return null;

        const frozen = await m.getRepository(LedgerEntry).findOne({
          where: { orderId: fresh.id, type: LedgerEntryType.Sale, status: LedgerEntryStatus.Frozen } as any,
        });
        if (frozen) return null;

        const held = await m.getRepository(LedgerEntry).find({
          where: { orderId: fresh.id, type: LedgerEntryType.Sale, status: LedgerEntryStatus.Held },
        });
        if (!held.length) return null;
        const amount = held.reduce((s, e) => s + Number(e.amountKobo), 0);
        if (amount <= 0) return null;
        return { order: fresh, amount, entryIds: held.map((e) => e.id) };
      });

      if (!outcome) continue;
      const app = await this.sellerApps.findOne({ where: { user: { id: outcome.order.sellerId } } });
      if (!app?.bachsAccountId) {
        // No connected account: mark available for admin/manual handling.
        const marked = await this.markReleased(outcome.order.id, outcome.entryIds, now);
        if (!marked) continue;
        released++;
        await safeNotify(this.notifications, outcome.order.sellerId, {
          type: 'payout.available',
          title: 'Funds available',
          body: `${formatNgn(outcome.amount)} from order #${outcome.order.id.slice(0, 8)} is ready for Sunday's payout.`.slice(0, 120),
          data: { orderId: outcome.order.id, url: '/seller/earnings' },
        });
        continue;
      }

      if (app.payoutsCapabilityStatus !== 'active' || app.transfersCapabilityStatus !== 'active') {
        this.log.warn(`Escrow release deferred for order ${outcome.order.id}: seller capabilities not active`);
        continue;
      }

      // External calls strictly outside any DB transaction / row lock.
      try {
        const balances = await this.bachs.getBalances();
        const ngn = balances.balances?.find((b) => b.currency === 'NGN');
        if (Number(balances.total_balance_usd ?? 0) < 0) {
          throw new Error('Platform has a negative balance in another currency (ORGANIZATION_IN_DEBT)');
        }
        const availableKobo = ngn ? koboToKobo(ngn.available_balance) : 0;
        const totalHeldKobo = await this.totalHeldEscrowKobo();
        if (availableKobo - totalHeldKobo < outcome.amount) {
          throw new Error('Platform available balance cannot cover held escrow and this release');
        }
        const result = await this.bachs.transfer(
          {
            destination: app.bachsAccountId,
            amount: fromKobo(outcome.amount).toFixed(2),
            currency: 'NGN',
            transfer_group: `order-${outcome.order.id}`,
            description: `Escrow release for order ${outcome.order.id}`,
          },
          `release-${outcome.order.id}`,
        );
        if (!result?.id) throw new Error('Bachs transfer did not return an id');
        const marked = await this.markReleased(outcome.order.id, outcome.entryIds, now);
        if (!marked) continue;
        released++;
        await safeNotify(this.notifications, outcome.order.sellerId, {
          type: 'payout.available',
          title: 'Funds released',
          body: `${formatNgn(outcome.amount)} from order #${outcome.order.id.slice(0, 8)} was transferred to your Bachs balance.`.slice(0, 120),
          data: { orderId: outcome.order.id, url: '/seller/earnings' },
        });
      } catch (e: any) {
        this.log.error(`Bachs transfer failed for order ${outcome.order.id}: ${e?.message ?? e}`);
        // Freeze the ledger so the weekly payout does not attempt to pay funds
        // that never reached the seller's Bachs balance.
        await this.ledger.update(
          { id: In(outcome.entryIds) } as any,
          {
            status: LedgerEntryStatus.Frozen,
            note: `Bachs release transfer failed: ${String(e?.message ?? e).slice(0, 180)}`,
          },
        );
        await safeNotifyRole(this.notifications, 'admin', {
          type: 'transfer.failed',
          title: 'Escrow release transfer failed',
          body: `Order #${outcome.order.id.slice(0, 8)} needs manual release.`.slice(0, 120),
          data: { orderId: outcome.order.id, url: `/admin/orders/${outcome.order.id}` },
        });
      }
    }
    if (released) this.log.log(`Released escrow for ${released} order(s)`);
    return released;
  }

  private async totalHeldEscrowKobo(): Promise<number> {
    const held = await this.ledger.find({
      where: { type: LedgerEntryType.Sale, status: LedgerEntryStatus.Held },
    });
    return held.reduce((s, e) => s + Number(e.amountKobo), 0);
  }

  /** Idempotent confirmation of escrow release (used by release and transfer.created webhook). */
  async markReleased(orderId: string, entryIds: string[], now = new Date()): Promise<boolean> {
    return this.ds.transaction(async (m) => {
      const order = await m.getRepository(Order).findOne({ where: { id: orderId }, lock: { mode: 'pessimistic_write' } });
      if (!order) return false;
      const entries = await m.getRepository(LedgerEntry).find({ where: { id: In(entryIds) } });
      if (!entries.length) return false;
      for (const entry of entries) {
        if (entry.status === LedgerEntryStatus.Frozen) return false;
        if (entry.status === LedgerEntryStatus.Available || entry.status === LedgerEntryStatus.Paid) continue;
        entry.status = LedgerEntryStatus.Available;
        entry.availableAt = now;
        await m.getRepository(LedgerEntry).save(entry);
      }
      if (order.status === OrderStatus.Delivered) {
        order.status = OrderStatus.Completed;
        await m.getRepository(Order).save(order);
      }
      return true;
    });
  }

  /** bachs.md §6 + §8: reconcile a `transfer.created` webhook for an escrow release. */
  async reconcileTransferEvent(data: any): Promise<boolean> {
    const group = data?.transfer_group ? String(data.transfer_group) : '';
    const orderId = group.startsWith('order-') ? group.slice('order-'.length) : '';
    if (!orderId) return false;
    const entries = await this.ledger.find({
      where: { orderId, type: LedgerEntryType.Sale, status: In([LedgerEntryStatus.Held, LedgerEntryStatus.Frozen]) },
    });
    if (!entries.length) return false;
    return this.markReleased(orderId, entries.map((e) => e.id));
  }

  /**
   * bachs.md §8: after a refund on a released order, take the seller's share back
   * with `POST /v1/transfers` acting as the seller (`X-Account-Id`) and
   * `destination: 'self'`. Idempotent via ledger idempotencyKey. Only called when
   * funds are still in the seller's Bachs balance; if already withdrawn, the
   * platform absorbs it and admins are notified.
   */
  async takeBackReleasedFunds(orderId: string, amountKobo: number, refundId: string): Promise<void> {
    if (amountKobo <= 0) return;
    const key = `takeback:${orderId}:${refundId}`;
    const existing = await this.ledger.findOne({ where: { idempotencyKey: key } });
    if (existing) return;
    const entries = await this.ledger.find({
      where: { orderId, type: LedgerEntryType.Sale, status: LedgerEntryStatus.Available },
    });
    const releasedToSeller = entries.reduce((s, e) => s + Number(e.amountKobo), 0);
    if (releasedToSeller <= 0) return; // never released, nothing to take back
    const takeBackKobo = Math.min(releasedToSeller, amountKobo);
    const app = await this.sellerApps.findOne({ where: { user: { id: entries[0].sellerId ?? '' } } });
    if (!app?.bachsAccountId) {
      await safeNotifyRole(this.notifications, 'admin', {
        type: 'takeback.failed',
        title: 'Seller take-back needed',
        body: `Order #${orderId.slice(0, 8)} was refunded after release; no Bachs account found.`.slice(0, 120),
        data: { orderId, url: `/admin/orders/${orderId}` },
      });
      return;
    }
    try {
      await this.bachs.transfer(
        {
          fromAccountId: app.bachsAccountId,
          destination: 'self',
          amount: fromKobo(takeBackKobo).toFixed(2),
          currency: 'NGN',
          transfer_group: `order-${orderId}`,
        },
        key,
      );
      await this.ledger.save(this.ledger.create({
        sellerId: entries[0].sellerId,
        orderId,
        type: LedgerEntryType.RefundReversal,
        amountKobo: String(-takeBackKobo),
        status: LedgerEntryStatus.Available,
        availableAt: new Date(),
        note: `Take-back after refund ${refundId}`.slice(0, 255),
        idempotencyKey: key,
      }));
    } catch (e: any) {
      this.log.warn(`Seller take-back failed for order ${orderId}: ${e?.message ?? e}`);
      await safeNotifyRole(this.notifications, 'admin', {
        type: 'takeback.failed',
        title: 'Seller take-back failed',
        body: `Order #${orderId.slice(0, 8)} refunded after release; platform may absorb ${formatNgn(takeBackKobo)}.`.slice(0, 120),
        data: { orderId, url: `/admin/orders/${orderId}` },
      });
    }
  }
}

function koboToKobo(decimal: string): number {
  const [naira, kobo = ''] = String(decimal ?? '0').split('.');
  return Number(naira) * 100 + Number(kobo.padEnd(2, '0').slice(0, 2));
}
