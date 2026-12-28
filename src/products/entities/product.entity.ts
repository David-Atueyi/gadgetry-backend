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
import type { ReturnType } from '../../returns/enums/return.enum.js';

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

  @ApiProperty({ required: false, nullable: true, example: 0.8, description: 'Per-unit shipping weight (kg)' })
  @Column('decimal', { precision: 8, scale: 3, nullable: true, transformer: decimal })
  weightKg: number | null;

  @ApiProperty({ required: false, nullable: true, example: 30, description: 'Per-unit package length (cm)' })
  @Column('decimal', { precision: 8, scale: 2, nullable: true, transformer: decimal })
  lengthCm: number | null;

  @ApiProperty({ required: false, nullable: true, example: 20, description: 'Per-unit package width (cm)' })
  @Column('decimal', { precision: 8, scale: 2, nullable: true, transformer: decimal })
  widthCm: number | null;

  @ApiProperty({ required: false, nullable: true, example: 10, description: 'Per-unit package height (cm)' })
  @Column('decimal', { precision: 8, scale: 2, nullable: true, transformer: decimal })
  heightCm: number | null;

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

  @Column({ type: 'varchar', nullable: true })
  returnType: ReturnType | null;

  @Column({ type: 'int', nullable: true })
  returnWindowDays: number | null;

  @Column({ type: 'text', nullable: true })
  returnNote: string | null;

  @Column({ type: 'boolean', default: false })
  isRefurbished: boolean;

  @Column({ type: 'boolean', default: false })
  isHygiene: boolean;

  @Column({ type: 'boolean', default: false })
  isDigital: boolean;

  @Column({ type: 'boolean', default: false })
  isClearance: boolean;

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
