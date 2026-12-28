import { ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/interfaces/auth-user.interface.js';
import { ShipbubbleService } from './shipbubble.service.js';

export const SIMULATOR_STATUSES = [
  'pending',
  'confirmed',
  'picked_up',
  'in_transit',
  'completed',
  'cancelled',
] as const;

/**
 * shipbubble.md §9 + addendum F: admin-only sandbox webhook simulator helper.
 * Disabled in production. Calls POST /shipping/labels/webhooks/{order_id}, which
 * posts to the Test Webhook URL configured in the ShipBubble dashboard; it does
 * not bypass normal signature verification or webhook processing.
 */
@Injectable()
export class ShipbubbleSimulatorService {
  constructor(private readonly shipbubble: ShipbubbleService) {}

  async simulate(user: AuthUser, orderId: string, statusCode: string) {
    if (user.role !== 'admin') throw new ForbiddenException('Admin role required');
    if (process.env.NODE_ENV === 'production') {
      throw new ForbiddenException('ShipBubble webhook simulator is disabled in production');
    }
    if (!SIMULATOR_STATUSES.includes(statusCode as any)) {
      throw new ForbiddenException(`Unsupported simulator status: ${statusCode}`);
    }
    const result = await this.shipbubble.simulateWebhook(orderId, statusCode);
    return { received: true, orderId, statusCode, providerResponse: result };
  }
}
