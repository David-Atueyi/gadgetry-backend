import type { Relation } from 'typeorm';
import { Column, CreateDateColumn, Entity, Index, JoinColumn, OneToOne, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { User } from '../../users/entities/user.entity.js';

@Entity('seller_bank_accounts')
export class SellerBankAccount {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  @Index({ unique: true })
  sellerId: string;

  @OneToOne(() => User, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'sellerId' })
  seller: Relation<User>;

  @Column({ type: 'varchar' })
  bankCode: string;

  @Column({ type: 'varchar' })
  accountNumber: string; 
  
  @Column({ type: 'varchar' })
  accountName: string;

  @Column({ type: 'varchar', nullable: true })
  providerRecipientId: string | null;

  @Column({ type: 'timestamp', nullable: true })
  verifiedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
