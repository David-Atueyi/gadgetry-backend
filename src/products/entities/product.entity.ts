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
import type { Relation } from 'typeorm';
import { Category } from '../../category/entities/category.entity.js';
import { Review } from '../../review/entities/review.entity.js';
import { Expose } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';
import { User } from '../../users/entities/user.entity.js';

const decimal = { to: (v: number) => v, from: (v: string) => parseFloat(v) };

@Entity()
export class Product {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  sellerId: string;

  @Column()
  name: string;

  @Column('text')
  description: string;

  @Column('decimal', { precision: 10, scale: 2, transformer: decimal })
  price: number;

  @Column('jsonb')
  imageUrls: string[];

  @Column({ default: 0 })
  stock: number;

  @Column('decimal', {
    precision: 5,
    scale: 2,
    default: 0,
    transformer: decimal,
  })
  discountPercent: number;

  @ApiProperty({ example: 899.99 })
  @Expose()
  get currentPrice(): number {
    return (
      Math.round(this.price * (1 - this.discountPercent / 100) * 100) / 100
    );
  }

  @Column('jsonb', { nullable: true })
  colors: string[];

  @Column({ nullable: true })
  @Index()
  brand: string;

  @Column('jsonb', { nullable: true })
  specs: Record<string, string>;

  @Column('decimal', {
    precision: 2,
    scale: 1,
    default: 0,
    transformer: decimal,
  })
  rating: number;

  @Column({ default: 0 })
  reviewCount: number;

  @ManyToOne(() => Category, (c) => c.products, {
    nullable: false,
  })
  category: Relation<Category>;

  @OneToMany(() => Review, (r) => r.product)
  reviews: Relation<Review[]>;

  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'sellerId' })
  seller: Relation<User>;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
