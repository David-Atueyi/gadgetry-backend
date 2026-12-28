import type { Relation } from 'typeorm';
import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique, UpdateDateColumn } from 'typeorm';
import { User } from '../../users/entities/user.entity.js';
import { PayoutStatus } from '../enums/payout-status.enum.js';

@Entity('payouts')
@Unique(['sellerId', 'weekStart'])
export class Payout {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  @Index()
  sellerId: string;

  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'sellerId' })
  seller: Relation<User>;

  @Column({ type: 'timestamp' })
  weekStart: Date;

  @Column({ type: 'timestamp' })
  weekEnd: Date;

  @Column({ type: 'bigint' })
  amountKobo: string;

  @Column({ type: 'bigint', default: '0' })
  feeKobo: string;

  @Column({ type: 'enum', enum: PayoutStatus, default: PayoutStatus.Pending })
  status: PayoutStatus;

  @Column({ type: 'varchar', nullable: true, unique: true })
  providerReference: string | null;

  @Column({ type: 'jsonb', nullable: true })
  bankAccountSnapshot: Record<string, unknown> | null;

  @Column({ type: 'text', nullable: true })
  failureReason: string | null;

  @Column({ type: 'int', default: 0 })
  attempts: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
