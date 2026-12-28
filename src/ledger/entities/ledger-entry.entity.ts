import type { Relation } from 'typeorm';
import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { User } from '../../users/entities/user.entity.js';
import { Order } from '../../orders/entities/order.entity.js';
import { ReturnRequest } from '../../returns/entities/return-request.entity.js';
import { Payout } from '../../payouts/entities/payout.entity.js';
import { LedgerEntryStatus, LedgerEntryType } from '../enums/ledger.enum.js';

@Entity('ledger_entries')
@Index(['sellerId', 'status', 'availableAt'])
export class LedgerEntry {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', nullable: true })
  @Index()
  sellerId: string | null; // null for platform entries

  @ManyToOne(() => User, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'sellerId' })
  seller: Relation<User> | null;

  @Column({ type: 'varchar', nullable: true })
  @Index()
  orderId: string | null;

  @ManyToOne(() => Order, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'orderId' })
  order: Relation<Order> | null;

  @Column({ type: 'varchar', nullable: true })
  returnRequestId: string | null;

  @ManyToOne(() => ReturnRequest, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'returnRequestId' })
  returnRequest: Relation<ReturnRequest> | null;

  @Column({ type: 'enum', enum: LedgerEntryType })
  type: LedgerEntryType;

  @Column({ type: 'bigint' })
  amountKobo: string; // signed

  @Column({ type: 'enum', enum: LedgerEntryStatus })
  status: LedgerEntryStatus;

  @Column({ type: 'timestamp', nullable: true })
  availableAt: Date | null;

  @Column({ type: 'varchar', nullable: true })
  @Index()
  payoutId: string | null;

  @ManyToOne(() => Payout, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'payoutId' })
  payout: Relation<Payout> | null;

  @Column({ type: 'varchar', nullable: true })
  note: string | null;

  @Column({ type: 'varchar', nullable: true, unique: true })
  idempotencyKey: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
