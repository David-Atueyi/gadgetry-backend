import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, LessThan, Repository } from 'typeorm';
import { OrdersService } from './orders.service.js';
import { EscrowService } from './escrow.service.js';
import { WebhooksService } from './webhooks.service.js';
import { ReturnsService } from '../returns/returns.service.js';
import { PayoutsService } from '../payouts/payouts.service.js';
import { ShipbubbleService } from '../shipments/shipbubble.service.js';
import { Shipment } from '../shipments/entities/shipment.entity.js';
import { ShipmentDirection, ShipmentStatus } from '../shipments/enums/shipment.enum.js';
import config from '../config/keys.js';

@Injectable()
export class MarketplaceJobsService {
  private readonly log = new Logger(MarketplaceJobsService.name);

  constructor(
    @InjectRepository(Shipment) private readonly shipments: Repository<Shipment>,
    private readonly orders: OrdersService,
    private readonly escrow: EscrowService,
    private readonly payouts: PayoutsService,
    private readonly returns: ReturnsService,
    private readonly webhooks: WebhooksService,
    private readonly shipbubble: ShipbubbleService,
  ) {}

  @Cron('*/10 * * * *')
  async expireUnpaidOrders() {
    const count = await this.orders.expireUnpaidOrders();
    if (count) this.log.log(`Expired ${count} unpaid order(s)`);
    return count;
  }

  @Cron('0 * * * *')
  async releaseEscrow() {
    return this.escrow.releaseDue(new Date());
  }

  /** Stage 3: 12h undecided-return reminder + 24h refund_only default. */
  @Cron('0 * * * *')
  async returnJobs() {
    return this.returns.runReturnJobs(new Date());
  }

  /**
   * Addendum A: stale tracking uses GET /shipping/labels/list/{order_ids}
   * (max 50 IDs per request). No paging through GET /shipping/labels.
   * Reconciliation uses the same status-application logic as webhooks.
   */
  @Cron('*/30 * * * *')
  async pollStaleTracking(now = new Date()) {
    const cutoff = new Date(now.getTime() - config.staleTrackingHours * 60 * 60 * 1000);
    const stale = await this.shipments.find({
      where: {
        direction: ShipmentDirection.Outbound,
        status: In([ShipmentStatus.Pending, ShipmentStatus.Booked, ShipmentStatus.Confirmed, ShipmentStatus.PickedUp, ShipmentStatus.InTransit]),
        lastTrackedAt: LessThan(cutoff),
      },
    });
    const byId = new Map<string, Shipment>();
    for (const s of stale) {
      if (s.shipbubbleId) byId.set(String(s.shipbubbleId), s);
    }
    const ids = [...byId.keys()];
    let updated = 0;
    for (let i = 0; i < ids.length; i += 50) {
      const batch = ids.slice(i, i + 50);
      try {
        const records = await this.shipbubble.listShipmentsByOrderIds(batch);
        for (const record of records) {
          if (!record?.order_id) continue;
          await this.webhooks.applyShipbubbleStatus(record, 'shipment.status.changed');
          updated++;
        }
      } catch (e: any) {
        this.log.warn(`Stale tracking poll failed for batch ${batch.join(',')}: ${e?.message ?? e}`);
      }
    }
    if (updated) this.log.log(`Reconciled ${updated} stale shipment(s)`);
    return updated;
  }

  /**
   * Retry failed ShipBubble label creations with exponential backoff (addendum E).
   * Reconciles uncertain outcomes via list/{order_ids} before any new creation;
   * never creates duplicate labels. Order stays paid while shipping recovers.
   */
  @Cron('*/5 * * * *')
  async retryFailedShipmentCreations(now = new Date()) {
    const candidates = await this.shipments.find({
      where: [
        { direction: ShipmentDirection.Outbound, status: ShipmentStatus.Pending },
        { direction: ShipmentDirection.Outbound, status: ShipmentStatus.Booked, shipbubbleId: IsNull() },
      ],
    });
    let retried = 0;
    for (const s of candidates) {
      const q = (s.quote ?? {}) as any;
      if (s.shipbubbleId && !q.creationUncertain) continue;
      // Uncertain outcomes are reconciled inside createOutboundShipmentForOrder before retry.
      if (q.creationUncertain && !q.creationUncertainNotified) {
        await this.webhooks.retryShipmentCreation(s.id);
        retried++;
        continue;
      }
      if (q.creationUncertain || q.retriesExhaustedNotified) continue;
      if (!q.nextRetryAt) continue;
      if (new Date(String(q.nextRetryAt)).getTime() > now.getTime()) continue;
      await this.webhooks.retryShipmentCreation(s.id);
      retried++;
    }
    if (retried) this.log.log(`Processed ${retried} ShipBubble shipment creation retry/reconciliation(s)`);
    return retried;
  }

  // Sundays at 00:00 Africa/Lagos. Nest schedule supports timezone.
  @Cron('0 0 * * 0', { timeZone: 'Africa/Lagos' })
  async weeklyPayout() {
    this.log.log('Starting weekly payout run');
    const result = await this.payouts.runWeekly(new Date());
    this.log.log(`Weekly payout run finished: ${JSON.stringify({ skipped: (result as any).skipped, weekStart: (result as any).weekStart })}`);
  }
}
