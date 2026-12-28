import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { Product } from '../../products/entities/product.entity.js';

import type { EventType } from '../interfaces/event.interface.js';

@Entity()
@Index(['userId', 'createdAt'])
@Index(['createdAt'])
export class ProductEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  userId: string; 

  @ManyToOne(() => Product, { onDelete: 'CASCADE', nullable: false })
  product: Relation<Product>;

  @Column({ type: 'enum', enum: ['view', 'cart', 'purchase'] })
  type: EventType;

  @CreateDateColumn()
  createdAt: Date;
}
