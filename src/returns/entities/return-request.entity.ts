import type { Relation } from 'typeorm';
import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { User } from '../../users/entities/user.entity.js';
import { OrderItem } from '../../orders/entities/order-item.entity.js';
import { Shipment } from '../../shipments/entities/shipment.entity.js';
import type { ReturnReason } from '../enums/return.enum.js';
import { ReturnFaultParty, ReturnStatus } from '../enums/return.enum.js';

@Entity('return_requests')
export class ReturnRequest {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  @Index()
  orderItemId: string;

  @ManyToOne(() => OrderItem, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'orderItemId' })
  orderItem: Relation<OrderItem>;

  @Column()
  @Index()
  buyerId: string;

  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'buyerId' })
  buyer: Relation<User>;

  @Column()
  @Index()
  sellerId: string;

  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'sellerId' })
  seller: Relation<User>;

  @Column({ type: 'varchar' })
  reason: ReturnReason;

  @Column({ type: 'enum', enum: ReturnFaultParty, nullable: true })
  faultParty: ReturnFaultParty | null;

  @Column({ type: 'jsonb', default: [] })
  photos: string[];

  @Column({ type: 'enum', enum: ReturnStatus, default: ReturnStatus.Requested })
  @Index()
  status: ReturnStatus;

  @Column({ type: 'text', nullable: true })
  decisionNote: string | null;

  @Column({ type: 'varchar', nullable: true })
  adminId: string | null;

  @Column({ type: 'varchar', nullable: true })
  returnShipmentId: string | null;

  @ManyToOne(() => Shipment, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'returnShipmentId' })
  returnShipment: Relation<Shipment> | null;

  @Column({ type: 'bigint', default: '0' })
  refundKobo: string;

  @Column({ type: 'bigint', default: '0' })
  returnShippingKobo: string;

  @Column({ type: 'varchar', nullable: true })
  returnShippingPaidBy: string | null;

  @Column({ type: 'bigint', default: '0' })
  lostProcessingFeeKobo: string;

  @Column({ type: 'boolean', default: false })
  unusedConfirmed: boolean;

  @Column({ type: 'int', default: 1 })
  quantity: number;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'timestamp', nullable: true })
  sellerRespondBy: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  adminRemindedAt: Date | null;

  /** Set only when the independent return shipment is actually received (provider `completed`), never on refund. */
  @Column({ type: 'timestamp', nullable: true })
  receivedAt: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  resolvedAt: Date | null;


  @Column({ type: 'int', default: 0 })
  appealCount: number;

  @Column({ type: 'text', nullable: true })
  appealNote: string | null;

  @Column({ type: 'varchar', nullable: true })
  appealDecision: string | null;

  @Column({ type: 'text', nullable: true })
  appealDecisionNote: string | null;

  @Column({ type: 'timestamp', nullable: true })
  appealResolvedAt: Date | null;

  @Column({ type: 'text', nullable: true })
  refundFailureReason: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
