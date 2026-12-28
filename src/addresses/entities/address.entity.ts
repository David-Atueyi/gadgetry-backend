import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";
import { User } from "../../users/entities/user.entity.js";
import * as typeorm from "typeorm";

@Entity()
export class Address {
  @PrimaryGeneratedColumn('uuid') id: string;

  @Column() userId: string;
  @ManyToOne(() => User, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: typeorm.Relation<User>;

  @Column() 
  label: string;

  @Column() 
  recipientName: string;

  @Column() 
  phone: string;

  @Column() 
  line1: string;

  @Column({ type: 'varchar', nullable: true }) 
  landmark: string | null;

  @Column() 
  city: string;

  @Column() 
  state: string;

  @Column({ 
  type: 'double precision', nullable: true }) 
  latitude: number | null;

  @Column({ type: 'double precision', nullable: true }) 
  longitude: number | null;

  @Column({ default: false }) 
  isDefault: boolean;

  @Column({ type: 'int', nullable: true }) 
  addressCode: number | null;

  @Column({ type: 'varchar', nullable: true }) 
  formattedAddress: string | null;

  @CreateDateColumn() 
  createdAt: Date;

  @UpdateDateColumn() 
  updatedAt: Date;
}
