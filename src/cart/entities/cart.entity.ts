import { Column, Entity, ManyToOne, PrimaryGeneratedColumn, Unique, UpdateDateColumn } from "typeorm";
import type { Relation } from "typeorm";
import { User } from "../../users/entities/user.entity.js";
import { Product } from "../../products/entities/product.entity.js";

@Entity()
@Unique(['user', 'product'])
export class CartItem {
  @PrimaryGeneratedColumn('uuid') id: string;

  @ManyToOne(() => User, { nullable: false, onDelete: 'CASCADE' })
  user: Relation<User>;

  @ManyToOne(() => Product, { nullable: false, onDelete: 'CASCADE' })
  product: Relation<Product>;

  @Column({ type: 'int', default: 1 }) quantity: number;

  @UpdateDateColumn() updatedAt: Date;
}
