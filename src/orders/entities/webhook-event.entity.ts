import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('webhook_events')
@Index(['provider', 'eventId'], { unique: true })
export class WebhookEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar' })
  provider: 'bachs' | 'shipbubble';

  @Column({ type: 'varchar' })
  eventId: string;

  @Column({ type: 'varchar', nullable: true })
  type: string | null;

  @Column({ type: 'jsonb', nullable: true })
  payload: Record<string, unknown> | null;

  @Column({ type: 'timestamp', nullable: true })
  processedAt: Date | null;

  /** Provider `created_at` (Bachs) for out-of-order webhook protection. */
  @Column({ type: 'timestamp', nullable: true })
  occurredAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;
}
