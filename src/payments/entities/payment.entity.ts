import type { Relation } from 'typeorm';
import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { User } from '../../users/entities/user.entity.js';
import { PaymentStatus } from '../enums/payment-status.enum.js';

@Entity('payments')
export class Payment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  @Index()
  buyerId: string;

  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'buyerId' })
  buyer: Relation<User>;

  @Column({ type: 'varchar' })
  @Index()
  orderGroupId: string;

  @Column({ type: 'varchar', nullable: true, unique: true })
  @Index()
  orderId: string | null;

  @Column({ type: 'varchar', unique: true })
  providerReference: string; // Bachs checkout/payment id

  @Column({ type: 'bigint' })
  amountKobo: string;

  @Column({ type: 'varchar', default: 'bachs' })
  method: string;

  @Column({ type: 'bigint', default: '0' })
  processingFeeKobo: string;

  @Column({ type: 'enum', enum: PaymentStatus, default: PaymentStatus.Pending })
  status: PaymentStatus;

  @Column({ type: 'jsonb', nullable: true })
  rawEvent: Record<string, unknown> | null;

  @Column({ type: 'varchar', nullable: true })
  paymentUrl: string | null;


  @Column({ type: 'varchar', nullable: true })
  checkoutId: string | null;

  @Column({ type: 'varchar', nullable: true })
  chargeId: string | null;

  @Column({ type: 'timestamp', nullable: true })
  checkoutExpiresAt: Date | null;

  @Column({ type: 'varchar', nullable: true })
  refundReference: string | null;

  @Column({ type: 'varchar', nullable: true })
  refundStatus: string | null;

  @Column({ type: 'int', default: 0 })
  refundAttempts: number;

  @Column({ type: 'text', nullable: true })
  failureReason: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
