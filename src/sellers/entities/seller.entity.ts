import * as typeorm from 'typeorm';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity.js';

@Entity()
export class SellerApplication {
  @PrimaryGeneratedColumn('uuid') id: string;

  @OneToOne(() => User, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn()
  user: typeorm.Relation<User>;

  @Column()
  storeName: string;

  @Column()
  phone: string;

  @Column()
  address: string;

  @Column()
  subTitle: string;

  @Column()
  description: string;

  @Column({ type: 'varchar', nullable: true })
  logoUrl: string | null;

  @Column({ type: 'varchar', nullable: true })
  bannerUrl: string | null;

  @Column({ default: '' })
  city: string;

  @Column({ type: 'simple-array' })
  categories: string[];

  @Column({ type: 'varchar', nullable: true })
  catalog: string;

  @Column({ type: 'int', default: 0 })
  totalSales: number;

  @Column({ type: 'int', nullable: true })
  addressCode: number | null;

  @Column({ type: 'varchar', nullable: true })
  formattedAddress: string | null;

  @Column({ type: 'varchar', nullable: true })
  addressCountryCode: string | null;

  @Column({ type: 'varchar', nullable: true })
  addressCity: string | null;

  @Column({ type: 'varchar', nullable: true })
  addressState: string | null;

  @Column({ type: 'varchar', nullable: true })
  addressPostalCode: string | null;

  @Column({ type: 'varchar', nullable: true })
  bachsAccountId: string | null;

  @Column({ type: 'varchar', nullable: true })
  payoutsCapabilityStatus: string | null;

  /** bachs.md §6: platform_transfers capability must be active to release escrow. */
  @Column({ type: 'varchar', nullable: true })
  transfersCapabilityStatus: string | null;


  @Column({ type: 'double precision', nullable: true })
  latitude: number | null;

  @Column({ type: 'double precision', nullable: true })
  longitude: number | null;

  @Column({ type: 'enum', enum: ['online', 'offline'], default: 'offline' })
  onlineStatus: 'online' | 'offline' = 'offline';

  @Column({ type: 'double precision', default: 0 })
  rating: number;

  @Column({ type: 'int', default: 0 })
  reviewCount: number;

  @Column({
    type: 'enum',
    enum: ['pending', 'approved', 'rejected'],
    default: 'pending',
  })
  status: 'pending' | 'approved' | 'rejected';

  @CreateDateColumn() createdAt: Date;
}
