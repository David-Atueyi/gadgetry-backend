import type { Relation } from 'typeorm';
import { Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Order } from './order.entity.js';
import { Product } from '../../products/entities/product.entity.js';
import type { ReturnPolicySnapshot } from '../../returns/interfaces/return-policy.interface.js';

const decimal = {
  to: (v: number | null) => v,
  from: (v: string | null) => (v == null ? null : parseFloat(v)),
};

@Entity('order_items')
export class OrderItem {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  orderId: string;

  @ManyToOne(() => Order, (o) => o.items, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'orderId' })
  order: Relation<Order>;

  @Column()
  productId: string;

  @ManyToOne(() => Product, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'productId' })
  product: Relation<Product>;

  @Column()
  name: string;

  @Column({ type: 'varchar', nullable: true })
  image: string | null;

  @Column({ type: 'bigint' })
  unitPriceKobo: string;

  @Column({ type: 'int' })
  quantity: number;

  @Column({ type: 'jsonb' })
  returnPolicy: ReturnPolicySnapshot;

  @Column({ type: 'int', default: 0 })
  refundedQuantity: number;

  // Per-unit shipping snapshot captured at order creation (kg/cm). Used for quote/refresh/returns.
  @Column('decimal', { precision: 8, scale: 3, nullable: true, transformer: decimal })
  weightKgSnapshot: number | null;

  @Column('decimal', { precision: 8, scale: 2, nullable: true, transformer: decimal })
  lengthCmSnapshot: number | null;

  @Column('decimal', { precision: 8, scale: 2, nullable: true, transformer: decimal })
  widthCmSnapshot: number | null;

  @Column('decimal', { precision: 8, scale: 2, nullable: true, transformer: decimal })
  heightCmSnapshot: number | null;
}
