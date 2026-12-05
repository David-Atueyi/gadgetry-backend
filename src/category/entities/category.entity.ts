import {
  Column,
  Entity,
  OneToMany,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { Product } from '../../products/entities/product.entity.js';

@Entity()
@Unique(['name', 'parent'])
export class Category {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  @ManyToOne(() => Category, (c) => c.children, {
    nullable: true,
    onDelete: 'RESTRICT',
  })
  parent: Relation<Category> | null;

  @OneToMany(() => Category, (c) => c.parent)
  children: Relation<Category[]>;

  @OneToMany(() => Product, (p) => p.category)
  products: Relation<Product[]>;
}
