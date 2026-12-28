import { Controller, Headers, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { WebhooksService } from './webhooks.service.js';
import { JwtAuthGuard } from '../auth/guard/jwt-auth.guard.js';
import { Roles, RolesGuard } from '../auth/guard/roles.guard.js';

@ApiTags('Webhooks')
@Controller()
export class WebhooksController {
  constructor(private readonly webhooks: WebhooksService) {}

  @Post('webhooks/bachs')
  @ApiOperation({ summary: '[Public/Signed] Bachs webhook receiver', description: 'Signed-only. No bearer auth.' })
  @ApiResponse({ status: 200, description: 'Event accepted or deduped' })
  @ApiResponse({ status: 400, description: 'Invalid signature or timestamp' })
  @ApiResponse({ status: 500, description: 'Processing failure; provider retries' })
  async bachs(@Req() req: Request, @Headers() headers: Record<string, string>) {
    const raw = (req as any).rawBody as Buffer | undefined;
    const body = raw ?? Buffer.from(JSON.stringify(req.body ?? {}));
    return this.webhooks.handleBachs(body, headers, req.body);
  }

  @Post('webhooks/shipbubble')
  @ApiOperation({ summary: '[Public/Signed] ShipBubble webhook receiver', description: 'Signed-only. No bearer auth.' })
  @ApiResponse({ status: 200, description: 'Event accepted or deduped' })
  @ApiResponse({ status: 401, description: 'Invalid signature' })
  @ApiResponse({ status: 500, description: 'Processing failure; provider retries' })
  async shipbubble(@Req() req: Request, @Headers() headers: Record<string, string>) {
    const raw = (req as any).rawBody as Buffer | undefined;
    const body = raw ?? Buffer.from(JSON.stringify(req.body ?? {}));
    return this.webhooks.handleShipbubble(body, headers, req.body);
  }

  @Post('admin/bachs/backfill-capabilities')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @ApiBearerAuth()
  @ApiOperation({ summary: '[Admin] Idempotently backfill seller Bachs capability status from stored webhooks' })
  backfillCapabilities() {
    return this.webhooks.backfillBachsCapabilities();
  }
}
