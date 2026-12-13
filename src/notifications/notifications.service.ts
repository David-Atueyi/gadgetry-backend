import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Cron, CronExpression } from '@nestjs/schedule';
import * as webpush from 'web-push';
import {
  FindOptionsWhere,
  IsNull,
  LessThan,
  Like,
  Not,
  Repository,
} from 'typeorm';
import { Role, User } from '../users/entities/user.entity.js';
import config from '../config/keys.js';
import { ListNotificationsDto } from './dto/list-notifications.dto.js';
import { SubscribeDto } from './dto/subscribe.dto.js';
import { Notification } from './entities/notification.entity.js';
import { PushSubscription } from './entities/push-subscription.entity.js';

export interface NotifyInput {
  type: string;
  title: string;
  body: string;
  data?: Record<string, string>;
}

@Injectable()
export class NotificationsService {
  private readonly log = new Logger(NotificationsService.name);
  private readonly pushEnabled: boolean;

  constructor(
    @InjectRepository(Notification)
    private readonly items: Repository<Notification>,
    @InjectRepository(PushSubscription)
    private readonly subs: Repository<PushSubscription>,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {
    const { vapidSubject, vapidPublicKey, vapidPrivateKey } = config;
    this.pushEnabled = !!(vapidSubject && vapidPublicKey && vapidPrivateKey);
    if (this.pushEnabled) {
      webpush.setVapidDetails(vapidSubject!, vapidPublicKey!, vapidPrivateKey!);
    } else {
      this.log.warn(
        'VAPID keys missing: web push disabled, history still works',
      );
    }
  }

  async notify(userId: string, n: NotifyInput) {
    const saved = await this.items.save(
      this.items.create({ userId, ...n, data: n.data ?? null }),
    );
    void this.push(userId, n).catch((e) =>
      this.log.warn(`push failed: ${e.message}`),
    );
    return saved;
  }

  async notifyRole(role: Role, n: NotifyInput) {
    const users = await this.users.find({
      where: { role },
      select: { id: true },
    });
    await Promise.all(users.map((u) => this.notify(u.id, n)));
  }

  private async push(userId: string, n: NotifyInput) {
    if (!this.pushEnabled) return;
    const subs = await this.subs.find({ where: { userId } });
    if (!subs.length) return;

    const payload = JSON.stringify({
      title: n.title,
      body: n.body,
      data: n.data,
    });

    await Promise.all(
      subs.map(async (s) => {
        try {
          await webpush.sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            payload,
            { TTL: 60 * 60 * 24 },
          );
        } catch (e: any) {
          if (e.statusCode === 404 || e.statusCode === 410)
            await this.subs.delete(s.id);
          else this.log.warn(`push failed (${e.statusCode ?? e.message})`);
        }
      }),
    );
  }

  async subscribe(userId: string, dto: SubscribeDto, userAgent?: string) {
    await this.subs.upsert(
      {
        userId,
        endpoint: dto.endpoint,
        p256dh: dto.keys.p256dh,
        auth: dto.keys.auth,
        userAgent: userAgent ?? null,
      },
      ['endpoint'],
    );
  }

  unsubscribe(userId: string, endpoint: string) {
    return this.subs.delete({ userId, endpoint });
  }

  async list(userId: string, q: ListNotificationsDto) {
    const where: FindOptionsWhere<Notification> = { userId };
    if (q.unread) where.readAt = IsNull();
    if (q.type) where.type = Like(`${q.type}%`);

    const [data, total] = await this.items.findAndCount({
      where,
      order: { createdAt: 'DESC', id: 'ASC' },
      take: q.limit,
      skip: (q.page - 1) * q.limit,
    });

    return {
      data,
      total,
      page: q.page,
      limit: q.limit,
      totalPages: Math.ceil(total / q.limit),
      unread: await this.unreadCount(userId),
    };
  }

  unreadCount(userId: string) {
    return this.items.count({ where: { userId, readAt: IsNull() } });
  }

  async markRead(userId: string, id: string) {
    const r = await this.items.update({ id, userId }, { readAt: new Date() });
    if (!r.affected) throw new NotFoundException('Notification not found');
  }

  markAllRead(userId: string) {
    return this.items.update(
      { userId, readAt: IsNull() },
      { readAt: new Date() },
    );
  }

  async remove(userId: string, id: string) {
    const r = await this.items.delete({ id, userId });
    if (!r.affected) throw new NotFoundException('Notification not found');
  }

  clearRead(userId: string) {
    return this.items.delete({ userId, readAt: Not(IsNull()) });
  }

  clearAll(userId: string) {
    return this.items.delete({ userId });
  }

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async purge() {
    const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);
    await this.items.delete({ readAt: LessThan(daysAgo(30)) });
    await this.items.delete({ createdAt: LessThan(daysAgo(90)) });
  }
}
