import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator.js';
import * as jwtAuthGuard from '../auth/guard/jwt-auth.guard.js';
import config from '../config/keys.js';
import { ApiWrappedResponse } from '../utils/swagger-response.decorator.js';
import { ListNotificationsDto } from './dto/list-notifications.dto.js';
import {
  NotificationListResponseDto,
  UnreadCountResponseDto,
  VapidPublicKeyResponseDto,
} from './dto/responses/notification-response.dto.js';
import { SubscribeDto, UnsubscribeDto } from './dto/subscribe.dto.js';
import { NotificationsService } from './notifications.service.js';

@ApiTags('Notifications')
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}

  @Get('vapid-public-key')
  @ApiOperation({
    summary: '[Public] Get the push subscription VAPID public key',
    description:
      'Public. Returns the key used to create browser push subscriptions, or null when web push is not configured.',
  })
  @ApiWrappedResponse(VapidPublicKeyResponseDto)
  vapidKey() {
    return { key: config.vapidPublicKey ?? null };
  }

  @Get()
  @ApiBearerAuth()
  @UseGuards(jwtAuthGuard.JwtAuthGuard)
  @ApiOperation({
    summary: '[Authenticated] List notification history',
    description:
      'Authenticated users only. Supports unread/type filters and pagination. Also returns the current unread count.',
  })
  @ApiWrappedResponse(NotificationListResponseDto)
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  list(
    @CurrentUser() u: jwtAuthGuard.AuthUser,
    @Query() q: ListNotificationsDto,
  ) {
    return this.service.list(u.id, q);
  }

  @Get('unread-count')
  @ApiBearerAuth()
  @UseGuards(jwtAuthGuard.JwtAuthGuard)
  @ApiOperation({
    summary: '[Authenticated] Get unread notification count',
    description: 'Authenticated users only.',
  })
  @ApiWrappedResponse(UnreadCountResponseDto)
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async unread(@CurrentUser() u: jwtAuthGuard.AuthUser) {
    return { count: await this.service.unreadCount(u.id) };
  }

  @Post('subscriptions')
  @HttpCode(204)
  @ApiBearerAuth()
  @UseGuards(jwtAuthGuard.JwtAuthGuard)
  @ApiOperation({
    summary: '[Authenticated] Register this browser for web push',
    description:
      'Authenticated users only. Upserts the push subscription for the given endpoint.',
  })
  @ApiResponse({ status: 204, description: 'Subscription saved' })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  subscribe(
    @CurrentUser() u: jwtAuthGuard.AuthUser,
    @Body() dto: SubscribeDto,
    @Headers('user-agent') ua?: string,
  ) {
    return this.service.subscribe(u.id, dto, ua);
  }

  @Delete('subscriptions')
  @HttpCode(204)
  @ApiBearerAuth()
  @UseGuards(jwtAuthGuard.JwtAuthGuard)
  @ApiOperation({
    summary: '[Authenticated] Remove this browser from web push',
    description:
      'Authenticated users only. Call on logout to stop push delivery to this browser.',
  })
  @ApiResponse({ status: 204, description: 'Subscription removed' })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  unsubscribe(
    @CurrentUser() u: jwtAuthGuard.AuthUser,
    @Body() dto: UnsubscribeDto,
  ) {
    return this.service.unsubscribe(u.id, dto.endpoint);
  }

  @Patch('read-all')
  @HttpCode(204)
  @ApiBearerAuth()
  @UseGuards(jwtAuthGuard.JwtAuthGuard)
  @ApiOperation({
    summary: '[Authenticated] Mark all notifications as read',
    description: 'Authenticated users only.',
  })
  @ApiResponse({ status: 204, description: 'All notifications marked as read' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  readAll(@CurrentUser() u: jwtAuthGuard.AuthUser) {
    return this.service.markAllRead(u.id);
  }

  @Delete('read')
  @HttpCode(204)
  @ApiBearerAuth()
  @UseGuards(jwtAuthGuard.JwtAuthGuard)
  @ApiOperation({
    summary: '[Authenticated] Delete all read notifications',
    description: 'Authenticated users only.',
  })
  @ApiResponse({ status: 204, description: 'Read notifications deleted' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  clearRead(@CurrentUser() u: jwtAuthGuard.AuthUser) {
    return this.service.clearRead(u.id);
  }

  @Delete()
  @HttpCode(204)
  @ApiBearerAuth()
  @UseGuards(jwtAuthGuard.JwtAuthGuard)
  @ApiOperation({
    summary: '[Authenticated] Delete all notifications',
    description: 'Authenticated users only.',
  })
  @ApiResponse({ status: 204, description: 'All notifications deleted' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  clearAll(@CurrentUser() u: jwtAuthGuard.AuthUser) {
    return this.service.clearAll(u.id);
  }

  @Patch(':id/read')
  @HttpCode(204)
  @ApiBearerAuth()
  @UseGuards(jwtAuthGuard.JwtAuthGuard)
  @ApiOperation({
    summary: '[Authenticated] Mark one notification as read',
    description: 'Authenticated users only. Only the owner can update it.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'Notification ID' })
  @ApiResponse({ status: 204, description: 'Notification marked as read' })
  @ApiResponse({
    status: 400,
    description: 'Validation failed (uuid is expected)',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 404, description: 'Notification not found' })
  read(
    @CurrentUser() u: jwtAuthGuard.AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.markRead(u.id, id);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiBearerAuth()
  @UseGuards(jwtAuthGuard.JwtAuthGuard)
  @ApiOperation({
    summary: '[Authenticated] Delete one notification',
    description: 'Authenticated users only. Only the owner can delete it.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'Notification ID' })
  @ApiResponse({ status: 204, description: 'Notification deleted' })
  @ApiResponse({
    status: 400,
    description: 'Validation failed (uuid is expected)',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 404, description: 'Notification not found' })
  remove(
    @CurrentUser() u: jwtAuthGuard.AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.remove(u.id, id);
  }
}
