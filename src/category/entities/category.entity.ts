import {
  Column,
  Entity,
  Index,
  OneToMany,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { Product } from '../../products/entities/product.entity.js';
import type { ReturnType } from '../../returns/enums/return.enum.js';

@Entity()
@Unique(['name', 'parent'])
@Index('IDX_category_name_root', ['name'], {
  unique: true,
  where: '"parentId" IS NULL',
})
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

  @Column({ type: 'varchar', nullable: true })
  returnType: ReturnType | null;

  @Column({ type: 'int', nullable: true })
  returnWindowDays: number | null;
}
