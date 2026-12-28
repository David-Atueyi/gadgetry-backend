import { Logger } from '@nestjs/common';
import type { NotificationsService } from '../notifications/notifications.service.js';
import type { NotifyInput } from '../notifications/interfaces/notification.interface.js';
import type { Role } from '../users/entities/user.entity.js';

const log = new Logger('SafeNotify');

export async function safeNotify(
  notifications: NotificationsService,
  userId: string,
  input: NotifyInput,
) {
  try {
    await notifications.notify(userId, input);
  } catch (e: any) {
    log.warn(`notify failed user=${userId} type=${input.type}: ${e?.message ?? e}`);
  }
}

export async function safeNotifyRole(
  notifications: NotificationsService,
  role: Role,
  input: NotifyInput,
) {
  try {
    await notifications.notifyRole(role, input);
  } catch (e: any) {
    log.warn(`notifyRole failed role=${role} type=${input.type}: ${e?.message ?? e}`);
  }
}
