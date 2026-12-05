import {
  Column,
  CreateDateColumn,
  Entity,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { User } from '../../users/entities/user.entity.js';
import { SellerApplication } from './seller.entity.js';

@Entity()
@Unique(['user', 'seller'])
export class SellerReview {
  @PrimaryGeneratedColumn('uuid') id: string;

  @ManyToOne(() => User, { nullable: false, onDelete: 'CASCADE' })
  user: Relation<User>;

  @ManyToOne(() => SellerApplication, { nullable: false, onDelete: 'CASCADE' })
  seller: Relation<SellerApplication>;

  @Column('smallint') 
  rating: number;

  @Column('text', { nullable: true }) 
  comment: string | null;

  @CreateDateColumn() 
  createdAt: Date;

  @UpdateDateColumn() 
  updatedAt: Date;
}
