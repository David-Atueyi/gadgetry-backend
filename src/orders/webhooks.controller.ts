import { Controller, Headers, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { WebhooksService } from './webhooks.service.js';
import { JwtAuthGuard } from '../auth/guard/jwt-auth.guard.js';
import { Roles, RolesGuard } from '../auth/guard/roles.guard.js';

@ApiTags('Webhooks')
@Controller()
export class WebhooksController {
  constructor(private readonly webhooks: WebhooksService) {}

  @Post('webhooks/bachs')
  @ApiOperation({
    summary: '[Public/Signed] Bachs webhook receiver',
    description: 'Signed-only endpoint (no bearer auth). Signature is verified from raw request body using Bachs HMAC headers; invalid/missing signature or stale timestamp is rejected.',
  })
  @ApiHeader({ name: 'x-bachs-signature-v2', required: false, description: 'Bachs v2 signature header (preferred). Format includes timestamp and v1 signatures; verified against raw body with 300s skew tolerance.' })
  @ApiHeader({ name: 'x-bachs-signature', required: false, description: 'Legacy Bachs signature header (used with x-bachs-timestamp).' })
  @ApiHeader({ name: 'x-bachs-timestamp', required: false, description: 'Legacy Bachs timestamp header (unix seconds) used with x-bachs-signature.' })
  @ApiBody({ required: false, description: 'Raw Bachs webhook JSON payload (verified against signature).', schema: { type: 'object', additionalProperties: true } })
  @ApiResponse({ status: 200, description: 'Event accepted, deduped, or ignored (e.g. missing event id / out-of-order)' })
  @ApiResponse({ status: 400, description: 'Invalid signature or timestamp' })
  @ApiResponse({ status: 500, description: 'Webhook signature verification not configured, or processing failure (provider may retry)' })
  async bachs(@Req() req: Request, @Headers() headers: Record<string, string>) {
    const raw = (req as any).rawBody as Buffer | undefined;
    const body = raw ?? Buffer.from(JSON.stringify(req.body ?? {}));
    return this.webhooks.handleBachs(body, headers, req.body);
  }

  @Post('webhooks/shipbubble')
  @ApiOperation({
    summary: '[Public/Signed] ShipBubble webhook receiver',
    description: 'Signed-only endpoint (no bearer auth). Signature is verified from raw request body using ShipBubble HMAC-SHA512 signature header and configured API key.',
  })
  @ApiHeader({ name: 'x-ship-signature', required: true, description: 'ShipBubble HMAC-SHA512 signature of the raw request body (hex/base64; optional sha512= prefix supported).' })
  @ApiBody({ required: false, description: 'Raw ShipBubble webhook JSON payload (verified against signature).', schema: { type: 'object', additionalProperties: true } })
  @ApiResponse({ status: 200, description: 'Event accepted, deduped, or ignored (e.g. missing event)' })
  @ApiResponse({ status: 401, description: 'Missing/invalid signature or signature verification not configured' })
  @ApiResponse({ status: 500, description: 'Processing failure; provider may retry' })
  async shipbubble(@Req() req: Request, @Headers() headers: Record<string, string>) {
    const raw = (req as any).rawBody as Buffer | undefined;
    const body = raw ?? Buffer.from(JSON.stringify(req.body ?? {}));
    return this.webhooks.handleShipbubble(body, headers, req.body);
  }

  @Post('admin/bachs/backfill-capabilities')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @ApiBearerAuth()
  @ApiOperation({
    summary: '[Admin] Idempotently backfill seller Bachs capability status from stored webhooks',
    description: 'Admin-only. Replays stored Bachs account/capability webhook payloads (no provider calls) to backfill seller capability fields.',
  })
  @ApiResponse({ status: 200, description: 'Backfill summary', schema: { type: 'object', properties: { scanned: { type: 'number' }, updated: { type: 'number' } }, required: ['scanned', 'updated'] } })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden (admin only)' })
  backfillCapabilities() {
    return this.webhooks.backfillBachsCapabilities();
  }
}
