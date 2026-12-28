import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, IsNull, LessThanOrEqual, Repository } from 'typeorm';
import { LedgerEntry } from './entities/ledger-entry.entity.js';
import { LedgerEntryStatus, LedgerEntryType } from './enums/ledger.enum.js';

@Injectable()
export class LedgerService {
  constructor(
    @InjectRepository(LedgerEntry) private readonly repo: Repository<LedgerEntry>,
    private readonly ds: DataSource,
  ) {}

  async createEntry(input: Partial<LedgerEntry>, manager?: EntityManager): Promise<LedgerEntry> {
    const repo = manager ? manager.getRepository(LedgerEntry) : this.repo;
    if (input.idempotencyKey) {
      const existing = await repo.findOne({ where: { idempotencyKey: input.idempotencyKey } });
      if (existing) return existing;
    }
    const entry = repo.create(input);
    return repo.save(entry);
  }

  async sumAvailableForSeller(sellerId: string, before: Date, manager?: EntityManager): Promise<number> {
    const repo = manager ? manager.getRepository(LedgerEntry) : this.repo;
    const rows = await repo.find({
      where: {
        sellerId,
        status: LedgerEntryStatus.Available,
        availableAt: LessThanOrEqual(before),
        payoutId: IsNull(),
      },
    });
    return rows.reduce((sum, r) => sum + Number(r.amountKobo), 0);
  }

  async getBalance(sellerId: string): Promise<{ heldKobo: number; availableKobo: number; frozenKobo: number }> {
    const rows = await this.repo.find({ where: { sellerId, status: In([LedgerEntryStatus.Held, LedgerEntryStatus.Frozen, LedgerEntryStatus.Available]) } });
    let held = 0;
    let available = 0;
    let frozen = 0;
    for (const r of rows) {
      const amount = Number(r.amountKobo);
      if (r.status === LedgerEntryStatus.Held) held += amount;
      if (r.status === LedgerEntryStatus.Frozen) frozen += amount;
      if (r.status === LedgerEntryStatus.Available && !r.payoutId) available += amount;
    }
    return { heldKobo: held, availableKobo: available, frozenKobo: frozen };
  }

  async markAvailableForOrder(orderId: string, availableAt = new Date(), manager?: EntityManager) {
    const repo = manager ? manager.getRepository(LedgerEntry) : this.repo;
    const held = await repo.find({ where: { orderId, type: LedgerEntryType.Sale, status: LedgerEntryStatus.Held } });
    for (const entry of held) {
      entry.status = LedgerEntryStatus.Available;
      entry.availableAt = availableAt;
      await repo.save(entry);
    }
    return held;
  }

  async voidHeldSaleForOrder(orderId: string, amountKobo: number, idempotencyKey: string, manager?: EntityManager) {
    const repo = manager ? manager.getRepository(LedgerEntry) : this.repo;
    const existing = await repo.findOne({ where: { idempotencyKey } });
    if (existing) return existing;
    // Reduce held sale(s) proportionally by adding a negative held reversal tied to the same order.
    const sale = await repo.findOne({ where: { orderId, type: LedgerEntryType.Sale, status: LedgerEntryStatus.Held } });
    if (sale) {
      const saleAmount = Number(sale.amountKobo);
      const voidAmount = Math.min(amountKobo, saleAmount);
      if (voidAmount === saleAmount) {
        sale.status = LedgerEntryStatus.Void;
        await repo.save(sale);
      } else {
        sale.amountKobo = String(saleAmount - voidAmount);
        await repo.save(sale);
      }
      return this.createEntry({
        sellerId: sale.sellerId,
        orderId,
        type: LedgerEntryType.RefundReversal,
        amountKobo: String(-voidAmount),
        status: LedgerEntryStatus.Void,
        note: 'Refund reversal against held funds',
        idempotencyKey,
      }, manager);
    }
    // funds already released
    const released = await repo.findOne({ where: { orderId, type: LedgerEntryType.Sale, status: LedgerEntryStatus.Available } });
    return this.createEntry({
      sellerId: released?.sellerId ?? null,
      orderId,
      type: LedgerEntryType.RefundReversal,
      amountKobo: String(-amountKobo),
      status: LedgerEntryStatus.Available,
      availableAt: new Date(),
      note: 'Refund reversal after release (creates negative available balance)',
      idempotencyKey,
    }, manager);
  }
}
