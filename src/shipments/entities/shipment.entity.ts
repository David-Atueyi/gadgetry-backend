import type { Relation } from 'typeorm';
import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { Order } from '../../orders/entities/order.entity.js';
import { ShipmentDirection, ShipmentStatus } from '../enums/shipment.enum.js';

@Entity('shipments')
export class Shipment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  @Index()
  orderId: string;

  @ManyToOne(() => Order, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'orderId' })
  order: Relation<Order>;

  @Column({ type: 'enum', enum: ShipmentDirection, default: ShipmentDirection.Outbound })
  direction: ShipmentDirection;

  /** Links an independent return shipment to its ReturnRequest (one shipment per request). */
  @Column({ type: 'varchar', nullable: true })
  @Index()
  returnRequestId: string | null;

  @Column({ type: 'varchar', nullable: true, unique: true })
  shipbubbleId: string | null;

  @Column({ type: 'varchar', nullable: true })
  trackingNumber: string | null;

  @Column({ type: 'varchar', nullable: true })
  labelUrl: string | null;

  @Column({ type: 'enum', enum: ShipmentStatus, default: ShipmentStatus.Pending })
  status: ShipmentStatus;

  @Column({ type: 'bigint', default: '0' })
  costKobo: string;

  @Column({ type: 'varchar', nullable: true })
  courier: string | null;

  @Column({ type: 'boolean', default: false })
  insured: boolean;

  @Column({ type: 'bigint', default: '0' })
  declaredValueKobo: string;

  @Column({ type: 'jsonb', nullable: true })
  events: Record<string, unknown>[] | null;

  @Column({ type: 'varchar', nullable: true })
  claimReference: string | null;

  @Column({ type: 'varchar', nullable: true })
  claimStatus: string | null;


  @Column({ type: 'varchar', nullable: true })
  serviceCode: string | null;

  @Column({ type: 'varchar', nullable: true })
  courierId: string | null;

  @Column({ type: 'varchar', nullable: true })
  requestToken: string | null;

  @Column({ type: 'varchar', nullable: true })
  insuranceCode: string | null;

  @Column({ type: 'timestamp', nullable: true })
  scheduledFor: Date | null;

  @Column({ type: 'varchar', nullable: true })
  trackingUrl: string | null;

  @Column({ type: 'timestamp', nullable: true })
  lastTrackedAt: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  pickupNotifiedAt: Date | null;

  @Column({ type: 'jsonb', nullable: true })
  quote: Record<string, unknown> | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
