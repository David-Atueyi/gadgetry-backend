import type { Relation } from 'typeorm';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity.js';
import { OrderItem } from './order-item.entity.js';
import { OrderStatus, PaymentMethod } from '../enums/order-status.enum.js';
import type { ShippingAddressSnapshot } from '../interfaces/order.interface.js';

@Entity('orders')
export class Order {
  @PrimaryGeneratedColumn('uuid')
  id: string;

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

  @Column({ type: 'enum', enum: OrderStatus, default: OrderStatus.PendingPayment })
  @Index()
  status: OrderStatus;

  @Column({ type: 'bigint' })
  subtotalKobo: string;

  @Column({ type: 'bigint', default: '0' })
  shippingKobo: string;

  @Column({ type: 'bigint' })
  totalKobo: string;

  @Column({ type: 'enum', enum: PaymentMethod, default: PaymentMethod.Bachs })
  paymentMethod: PaymentMethod;

  @Column({ type: 'jsonb' })
  shippingAddress: ShippingAddressSnapshot;

  @Column({ type: 'varchar', nullable: true, unique: true })
  paymentReference: string | null;

  @Column({ type: 'varchar', nullable: true })
  @Index()
  checkoutGroupId: string | null;

  @Column({ type: 'timestamp', nullable: true })
  deliveredAt: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  returnWindowEndsAt: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  paidAt: Date | null;

  @Column({ type: 'varchar', nullable: true })
  checkoutId: string | null;

  @Column({ type: 'varchar', nullable: true })
  checkoutUrl: string | null;

  @Column({ type: 'timestamp', nullable: true })
  checkoutExpiresAt: Date | null;

  @Column({ type: 'varchar', nullable: true })
  chargeId: string | null;

  @Column({ type: 'jsonb', nullable: true })
  shippingQuote: Record<string, unknown> | null;

  @OneToMany(() => OrderItem, (i) => i.order, { cascade: true })
  items: Relation<OrderItem[]>;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
