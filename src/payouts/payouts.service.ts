import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, LessThanOrEqual, Or, Repository } from 'typeorm';
import { Payout } from './entities/payout.entity.js';
import { PayoutStatus } from './enums/payout-status.enum.js';
import { SellerBankAccount } from './entities/seller-bank-account.entity.js';
import { LedgerEntry } from '../ledger/entities/ledger-entry.entity.js';
import { LedgerEntryStatus, LedgerEntryType } from '../ledger/enums/ledger.enum.js';
import config from '../config/keys.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { safeNotify, safeNotifyRole } from '../utils/safe-notify.js';
import { formatNgn, fromKobo } from '../utils/money.js';
import { BachsService } from '../payments/bachs.service.js';
import { User } from '../users/entities/user.entity.js';
import { SellerApplication } from '../sellers/entities/seller.entity.js';

@Injectable()
export class PayoutsService {
  private readonly log = new Logger(PayoutsService.name);

  constructor(
    @InjectRepository(Payout) private readonly payouts: Repository<Payout>,
    @InjectRepository(SellerBankAccount) private readonly bankAccounts: Repository<SellerBankAccount>,
    @InjectRepository(LedgerEntry) private readonly ledger: Repository<LedgerEntry>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(SellerApplication) private readonly sellerApps: Repository<SellerApplication>,
    private readonly ds: DataSource,
    private readonly notifications: NotificationsService,
    private readonly bachs: BachsService,
  ) {}

  /** Lagos week window: Sunday 00:00:00 to Sunday 23:59:59.999 local time. */
  getWeekWindow(now = new Date()) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: config.timezone,
      year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short',
    }).formatToParts(now);
    const get = (t: string) => parts.find((p) => p.type === t)?.value;
    const y = Number(get('year'));
    const m = Number(get('month'));
    const d = Number(get('day'));
    const lagosDate = new Date(Date.UTC(y, m - 1, d));
    const weekday = lagosDate.getUTCDay(); // 0=Sun
    const sunday = new Date(Date.UTC(y, m - 1, d - weekday));
    const weekStart = new Date(`${sunday.toISOString().slice(0, 10)}T00:00:00+01:00`);
    const weekEnd = new Date(`${sunday.toISOString().slice(0, 10)}T23:59:59.999+01:00`);
    if (now < weekStart) {
      const prev = new Date(sunday.getTime() - 7 * 24 * 60 * 60 * 1000);
      return {
        weekStart: new Date(`${prev.toISOString().slice(0, 10)}T00:00:00+01:00`),
        weekEnd: new Date(`${prev.toISOString().slice(0, 10)}T23:59:59.999+01:00`),
      };
    }
    return { weekStart, weekEnd };
  }

  private payoutsDisabledLogged = false;

  private assertPayoutsEnabled(action: string) {
    if (config.payoutsEnabled) return;
    if (!this.payoutsDisabledLogged) {
      this.log.warn(`[PAYOUTS] PAYOUTS_ENABLED is false; payout actions are disabled (${action}). No payouts will be created or marked paid.`);
      this.payoutsDisabledLogged = true;
    }
  }

  async runWeekly(now = new Date(), forceWeekStart?: Date) {
    const { weekStart, weekEnd } = forceWeekStart
      ? { weekStart: forceWeekStart, weekEnd: new Date(forceWeekStart.getTime() + 24 * 60 * 60 * 1000 - 1) }
      : this.getWeekWindow(now);

    if (!config.payoutsEnabled) {
      this.assertPayoutsEnabled('weekly cron/admin run');
      return { skipped: true, reason: 'payouts_disabled', weekStart, weekEnd };
    }

    // Advisory lock to prevent multi-instance race
    const lockKey1 = 0x67646754; // 'gdgt'
    const lockKey2 = Math.floor(weekStart.getTime() / 1000);
    const gotLock = await this.tryAdvisoryLock(lockKey1, lockKey2);
    if (!gotLock) {
      this.log.warn('Payout run skipped: could not acquire advisory lock');
      return { skipped: true, reason: 'lock_not_acquired', weekStart, weekEnd };
    }

    try {
      return await this.runWeeklyLocked(weekStart, weekEnd);
    } finally {
      await this.releaseAdvisoryLock(lockKey1, lockKey2).catch(() => undefined);
    }
  }

  private async tryAdvisoryLock(k1: number, k2: number): Promise<boolean> {
    const rows: any[] = await this.ds.query('SELECT pg_try_advisory_lock($1,$2) as locked', [k1, k2]);
    return !!rows?.[0]?.locked;
  }
  private async releaseAdvisoryLock(k1: number, k2: number) {
    await this.ds.query('SELECT pg_advisory_unlock($1,$2)', [k1, k2]);
  }

  private async runWeeklyLocked(weekStart: Date, weekEnd: Date) {
    const sellers = await this.users.find({ where: { role: 'seller' as any } });
    const results: any[] = [];
    for (const seller of sellers) {
      try {
        results.push(await this.processSellerPayout(seller.id, weekStart, weekEnd));
      } catch (e: any) {
        this.log.error(`Payout failed for seller ${seller.id}: ${e?.message ?? e}`);
        results.push({ sellerId: seller.id, error: e?.message ?? String(e) });
      }
    }
    return { weekStart, weekEnd, results };
  }

  private async selectAvailableLedger(sellerId: string, weekEnd: Date) {
    // Held and Frozen are excluded. Unpaid Available entries carry forward
    // across weeks; negative adjustments reduce the net payout amount.
    return this.ledger.find({
      where: {
        sellerId,
        status: LedgerEntryStatus.Available,
        payoutId: IsNull(),
        availableAt: Or(LessThanOrEqual(weekEnd), IsNull()),
      },
      order: { createdAt: 'ASC' },
    });
  }

  async processSellerPayout(sellerId: string, weekStart: Date, weekEnd: Date) {
    if (!config.payoutsEnabled) {
      this.assertPayoutsEnabled(`seller ${sellerId}`);
      return { sellerId, skipped: true, reason: 'payouts_disabled' };
    }

    // bachs.md §7: one payout per seller per week; duplicate weekly runs pay once.
    const existing = await this.payouts.findOne({ where: { sellerId, weekStart } });
    if (existing && existing.status !== PayoutStatus.Failed) {
      return { sellerId, skipped: true, reason: 'payout_already_exists', payoutId: existing.id, status: existing.status };
    }

    const entries = await this.selectAvailableLedger(sellerId, weekEnd);
    const netKobo = entries.reduce((s, e) => s + Number(e.amountKobo), 0);
    if (netKobo <= 0) {
      return { sellerId, skipped: true, reason: 'negative_or_zero_balance', balanceKobo: netKobo };
    }
    if (netKobo < config.minPayoutKobo) {
      // Left unlinked so it carries forward into the next weekly run.
      return { sellerId, skipped: true, reason: 'below_min_payout', balanceKobo: netKobo };
    }

    const app = await this.sellerApps.findOne({ where: { user: { id: sellerId } } });
    const bank = await this.bankAccounts.findOne({ where: { sellerId } });
    if (!app?.bachsAccountId || app.payoutsCapabilityStatus !== 'active') {
      return { sellerId, skipped: true, reason: 'seller_bachs_account_not_active' };
    }
    if (!bank?.verifiedAt) {
      return { sellerId, skipped: true, reason: 'bank_account_unverified' };
    }

    // bachs.md §7: seller bears the flat NGN 50 payout fee: amount = available - 50.
    const feeKobo = config.payoutFeeKobo;
    let amountKobo = netKobo - feeKobo;
    if (amountKobo <= 0) {
      return { sellerId, skipped: true, reason: 'below_payout_fee', balanceKobo: netKobo };
    }

    // Cap by the seller's real Bachs NGN available balance (bachs.md §7 step 3-4).
    try {
      const bachsAvailableKobo = await this.bachs.getNgnAvailableBalance(app.bachsAccountId);
      amountKobo = Math.min(amountKobo, bachsAvailableKobo - feeKobo);
      if (amountKobo <= 0 || amountKobo + feeKobo < config.minPayoutKobo) {
        return { sellerId, skipped: true, reason: 'insufficient_bachs_balance', bachsAvailableKobo };
      }
    } catch (e: any) {
      return { sellerId, skipped: true, reason: 'balance_check_failed', error: e?.message ?? String(e) };
    }

    let destination = bank.providerRecipientId;
    if (!destination) {
      try {
        const created = await this.bachs.createPayoutDestination(
          app.bachsAccountId,
          {
            currency: 'NGN',
            type: 'bank_account',
            account_number: bank.accountNumber,
            account_name: bank.accountName,
            bank_code: bank.bankCode,
          },
          `payout-destination-${sellerId}-${bank.id}`,
        );
        if (created?.is_usable === false) {
          return { sellerId, skipped: true, reason: 'payout_destination_pending_review' };
        }
        destination = created?.id ? String(created.id) : null;
        if (destination) {
          await this.bankAccounts.update(bank.id, { providerRecipientId: destination });
        }
      } catch (e: any) {
        return { sellerId, skipped: true, reason: 'payout_destination_unavailable', error: e?.message ?? String(e) };
      }
    }
    if (!destination) {
      return { sellerId, skipped: true, reason: 'payout_destination_unavailable' };
    }

    const weekKey = weekStart.toISOString().slice(0, 10);
    const idempotencyKey = `payout-${sellerId}-${weekKey}`;
    const reference = `PAYOUT-${sellerId}-${weekKey}`;
    const snapshot = {
      accountNumber: bank.accountNumber,
      accountName: bank.accountName,
      bankCode: bank.bankCode,
      destination,
      bachsAccountId: app.bachsAccountId,
    };

    let payout: Payout;
    if (existing && existing.status === PayoutStatus.Failed) {
      await this.payouts.update(existing.id, {
        status: PayoutStatus.Pending,
        failureReason: null,
        attempts: existing.attempts + 1,
        amountKobo: String(amountKobo),
        feeKobo: String(feeKobo),
        bankAccountSnapshot: snapshot,
      });
      payout = (await this.payouts.findOne({ where: { id: existing.id } }))!;
    } else {
      // Short DB transaction: create the payout row and link the selected ledger entries.
      payout = await this.ds.transaction(async (m) => {
        const created = await m.getRepository(Payout).save(m.getRepository(Payout).create({
          sellerId,
          weekStart,
          weekEnd,
          amountKobo: String(amountKobo),
          feeKobo: String(feeKobo),
          status: PayoutStatus.Pending,
          providerReference: null,
          bankAccountSnapshot: snapshot,
          failureReason: null,
          attempts: 0,
        }));
        // Link ALL selected entries (including negative adjustments) so netted
        // deductions are not subtracted twice in later weeks.
        await m.getRepository(LedgerEntry).update(
          entries.map((e) => e.id),
          { payoutId: created.id },
        );
        return created;
      });
    }

    return this.executeBachsPayout(payout, {
      accountId: app.bachsAccountId,
      destination,
      reference,
      idempotencyKey,
    });
  }

  /** bachs.md §7: POST /v1/payouts outside any DB transaction or lock; creation never marks paid. */
  private async executeBachsPayout(
    payout: Payout,
    ctx: { accountId: string; destination: string; reference: string; idempotencyKey: string },
  ) {
    try {
      const result = await this.bachs.createPayout(
        {
          accountId: ctx.accountId,
          destination: ctx.destination,
          amount: fromKobo(Number(payout.amountKobo)).toFixed(2),
          reference: ctx.reference,
        },
        ctx.idempotencyKey,
      );
      // Creation returns status pending; delivery is confirmed only by payout.paid
      // webhook or a verified GET /v1/payouts/{id} showing completed.
      await this.payouts.update(payout.id, {
        providerReference: result?.id ?? ctx.reference,
        status: PayoutStatus.Pending,
        failureReason: result?.failure_reason ? String(result.failure_reason).slice(0, 255) : null,
      });
      return { sellerId: payout.sellerId, payoutId: payout.id, providerPayoutId: result?.id, status: PayoutStatus.Pending };
    } catch (e: any) {
      const code = String(e?.code ?? '');
      const uncertain = code === 'IDEMPOTENCY_IN_PROGRESS' || code === 'TOO_MANY_REQUESTS' || !e?.status;
      this.log.error(`Bachs payout ${payout.id} failed: ${e?.message ?? e}`);
      if (uncertain) {
        // Do not blindly create a second payout; keep ledger linked for reconciliation.
        await this.payouts.update(payout.id, {
          status: PayoutStatus.Pending,
          failureReason: `Provider outcome uncertain: ${String(e?.message ?? e).slice(0, 220)}`,
        });
        await safeNotifyRole(this.notifications, 'admin', {
          type: 'payout.manual_review',
          title: 'Payout needs verification',
          body: `Payout for seller ${payout.sellerId.slice(0, 8)} has an uncertain provider outcome.`.slice(0, 120),
          data: { payoutId: payout.id, url: `/admin/payouts/${payout.id}` },
        });
        return { sellerId: payout.sellerId, payoutId: payout.id, skipped: true, reason: 'provider_outcome_uncertain' };
      }
      await this.ds.transaction(async (m) => {
        await m.getRepository(Payout).update(payout.id, {
          status: PayoutStatus.Failed,
          failureReason: String(e?.message ?? e).slice(0, 255),
        });
        await m.getRepository(LedgerEntry).update({ payoutId: payout.id }, { payoutId: null });
      });
      await safeNotify(this.notifications, payout.sellerId, {
        type: 'payout.failed',
        title: 'Payout failed',
        body: `Your weekly payout of ${formatNgn(Number(payout.amountKobo))} could not be sent.`.slice(0, 120),
        data: { payoutId: payout.id, url: '/seller/earnings' },
      });
      return { sellerId: payout.sellerId, payoutId: payout.id, status: PayoutStatus.Failed, error: e?.message ?? String(e) };
    }
  }

  async getBalance(sellerId: string) {
    const entries = await this.ledger.find({ where: { sellerId } });
    let held = 0;
    let available = 0;
    for (const e of entries) {
      const amt = Number(e.amountKobo);
      if (e.status === LedgerEntryStatus.Held) held += amt;
      if (e.status === LedgerEntryStatus.Available && !e.payoutId) available += amt;
    }
    const { weekEnd } = this.getWeekWindow(new Date());
    return { heldKobo: held, availableKobo: available, nextPayoutAt: weekEnd, currency: 'NGN' };
  }

  async listPayouts(sellerId: string) {
    return this.payouts.find({ where: { sellerId }, order: { createdAt: 'DESC' } });
  }

  async listAllPayouts() {
    return this.payouts.find({ order: { createdAt: 'DESC' } });
  }

  async getLedger(sellerId: string, page = 1, limit = 20) {
    const [data, total] = await this.ledger.findAndCount({ where: { sellerId }, order: { createdAt: 'DESC' }, take: limit, skip: (page - 1) * limit });
    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  /**
   * bachs.md §3: resolve account name with Bachs before saving, then attach the
   * payout destination to the seller's connected account.
   */
  async upsertBankAccount(sellerId: string, input: { bankCode: string; accountNumber: string; accountName: string }) {
    if (!input.bankCode || !input.accountNumber || !input.accountName) {
      throw new BadRequestException('bankCode, accountNumber and accountName are required');
    }
    const seller = await this.users.findOne({ where: { id: sellerId } as any });
    if (!seller) throw new NotFoundException('Seller not found');
    if ((seller as any).role !== 'seller') {
      throw new BadRequestException('Seller must be approved before adding a bank account');
    }
    const app = await this.sellerApps.findOne({ where: { user: { id: sellerId } } });
    if (!app?.bachsAccountId || app.payoutsCapabilityStatus !== 'active') {
      throw new BadRequestException('Seller Bachs connected account is not active');
    }

    const resolved = await this.bachs.resolveBankAccount({
      account_number: input.accountNumber,
      bank_code: input.bankCode,
      country: 'NG',
    });
    if (!resolved?.resolved || !resolved.account_name) {
      throw new BadRequestException(`Could not resolve bank account: ${resolved?.message ?? 'unknown error'}`);
    }
    const canonicalName = resolved.account_name.trim().toUpperCase();
    if (canonicalName !== input.accountName.trim().toUpperCase()) {
      throw new BadRequestException('Account name does not match the bank record');
    }

    const destination = await this.bachs.createPayoutDestination(
      app.bachsAccountId,
      {
        currency: 'NGN',
        type: 'bank_account',
        account_number: input.accountNumber,
        account_name: canonicalName,
        bank_code: input.bankCode,
      },
      `payout-destination-${sellerId}-${input.bankCode}-${input.accountNumber}`,
    );
    // bachs.md §3: a destination that is not usable is pending approval; do not
    // mark the bank account ready for payouts until payout_destination.approved.
    if (destination?.is_usable === false) {
      throw new BadRequestException('Payout destination is pending approval; try again once approved');
    }
    const providerRecipientId = destination?.id ? String(destination.id) : null;

    const existing = await this.bankAccounts.findOne({ where: { sellerId } });
    if (existing) {
      existing.bankCode = input.bankCode;
      existing.accountNumber = input.accountNumber;
      existing.accountName = canonicalName;
      existing.providerRecipientId = providerRecipientId ?? existing.providerRecipientId;
      existing.verifiedAt = new Date();
      return this.bankAccounts.save(existing);
    }
    return this.bankAccounts.save(this.bankAccounts.create({
      sellerId,
      bankCode: input.bankCode,
      accountNumber: input.accountNumber,
      accountName: canonicalName,
      providerRecipientId,
      verifiedAt: new Date(),
    }));
  }

  async retryFailed(payoutId: string) {
    const payout = await this.payouts.findOne({ where: { id: payoutId } });
    if (!payout) throw new NotFoundException('Payout not found');
    if (payout.status === PayoutStatus.Paid) return { skipped: true, reason: 'already_paid' };
    if (!config.payoutsEnabled) {
      this.assertPayoutsEnabled(`retry payout ${payoutId}`);
      return { skipped: true, reason: 'payouts_disabled' };
    }
    const app = await this.sellerApps.findOne({ where: { user: { id: payout.sellerId } } });
    const bank = await this.bankAccounts.findOne({ where: { sellerId: payout.sellerId } });
    if (!app?.bachsAccountId || !bank?.providerRecipientId) {
      return { skipped: true, reason: 'destination_unavailable' };
    }
    payout.status = PayoutStatus.Pending;
    payout.failureReason = null;
    payout.attempts += 1;
    await this.payouts.save(payout);
    return this.executeBachsPayout(payout, {
      accountId: app.bachsAccountId,
      destination: bank.providerRecipientId,
      reference: `PAYOUT-${payout.sellerId}-${payout.weekStart.toISOString().slice(0, 10)}`,
      idempotencyKey: `payout-${payout.sellerId}-${payout.weekStart.toISOString().slice(0, 10)}`,
    });
  }

  async createAdjustment(adminId: string, input: { sellerId: string; amountKobo: number; reason: string; orderId?: string }) {
    if (!input.reason?.trim()) throw new BadRequestException('Reason is required');
    if (!Number.isFinite(input.amountKobo) || input.amountKobo === 0) {
      throw new BadRequestException('amountKobo must be a non-zero number');
    }
    const entry = this.ledger.create({
      sellerId: input.sellerId,
      orderId: input.orderId ?? null,
      returnRequestId: null,
      type: LedgerEntryType.Adjustment,
      amountKobo: String(Math.trunc(input.amountKobo)),
      status: LedgerEntryStatus.Available,
      availableAt: new Date(),
      payoutId: null,
      note: `Admin ${adminId}: ${input.reason}`.slice(0, 255),
      idempotencyKey: null,
    });
    return this.ledger.save(entry);
  }

  async resolveFrozenLedgerEntry(adminId: string, entryId: string, action: 'unfreeze' | 'void', note: string) {
    if (!note?.trim()) throw new BadRequestException('Note is required');
    return this.ds.transaction(async (m) => {
      const repo = m.getRepository(LedgerEntry);
      const entry = await repo.findOne({ where: { id: entryId }, lock: { mode: 'pessimistic_write' } });
      if (!entry) throw new NotFoundException('Ledger entry not found');
      if (entry.status !== LedgerEntryStatus.Frozen) {
        throw new BadRequestException(`Only frozen ledger entries can be resolved (current: ${entry.status})`);
      }
      if (action === 'unfreeze') {
        entry.status = LedgerEntryStatus.Held;
        entry.note = [entry.note, `Unfrozen by admin ${adminId}: ${note}`].filter(Boolean).join(' | ').slice(0, 255);
      } else {
        entry.status = LedgerEntryStatus.Void;
        entry.note = [entry.note, `Voided by admin ${adminId}: ${note}`].filter(Boolean).join(' | ').slice(0, 255);
      }
      return repo.save(entry);
    });
  }
}
