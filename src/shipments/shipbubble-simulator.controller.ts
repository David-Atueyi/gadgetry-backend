import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guard/jwt-auth.guard.js';
import { Roles, RolesGuard } from '../auth/guard/roles.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { AuthUser } from '../auth/interfaces/auth-user.interface.js';
import { ShipbubbleSimulatorService, SIMULATOR_STATUSES } from './shipbubble-simulator.service.js';
import { SimulateWebhookDto } from './dto/simulate-webhook.dto.js';

@ApiTags('Shipments')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('admin/shipments')
export class ShipbubbleSimulatorController {
  constructor(private readonly simulator: ShipbubbleSimulatorService) {}

  @Post('webhooks/:orderId')
  @Roles('admin')
  @ApiOperation({
    summary: '[Admin] Sandbox ShipBubble webhook simulator',
    description: 'Disabled in production. Calls POST /shipping/labels/webhooks/{order_id} on the configured ShipBubble base URL with the configured API key. ShipBubble posts to the Test Webhook URL configured in the ShipBubble dashboard; normal webhook signature verification and processing are not bypassed.',
  })
  @ApiParam({ name: 'orderId', type: 'string', description: 'ShipBubble shipment order ID (SB-...)' })
  @ApiResponse({
    status: 200,
    description: 'Simulator request sent',
    schema: {
      type: 'object',
      properties: {
        statusCode: { type: 'number', example: 200 },
        message: { type: 'string', example: 'Successful' },
        data: {
          type: 'object',
          properties: {
            received: { type: 'boolean', example: true },
            orderId: { type: 'string' },
            statusCode: { type: 'string', enum: [...SIMULATOR_STATUSES] },
            providerResponse: { type: 'object', additionalProperties: true, nullable: true },
          },
          required: ['received', 'orderId', 'statusCode'],
        },
      },
      required: ['statusCode', 'message', 'data'],
    },
  })
  @ApiResponse({ status: 400, description: 'Validation failed (invalid status_code/body)' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden (admin only) or simulator disabled in production' })
  @ApiResponse({ status: 500, description: 'Upstream ShipBubble simulator request failed' })
  simulate(
    @CurrentUser() user: AuthUser,
    @Param('orderId') orderId: string,
    @Body() dto: SimulateWebhookDto,
  ) {
    return this.simulator.simulate(user, orderId, dto.status_code ?? (dto as any).statusCode);
  }
}

export { SIMULATOR_STATUSES };
