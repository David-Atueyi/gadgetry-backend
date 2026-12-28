import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator.js';
import * as jwtAuthGuard from '../auth/guard/jwt-auth.guard.js';
import type { AuthUser } from '../auth/interfaces/auth-user.interface.js';
import { CreateEventDto } from './dto/create-event.dto.js';
import { EventsService } from './events.service.js';

@ApiTags('Events')
@Controller('events')
export class EventsController {
  constructor(private readonly eventsService: EventsService) {}

  @Post()
  @HttpCode(204)
  @ApiBearerAuth()
  @UseGuards(jwtAuthGuard.JwtAuthGuard)
  @ApiOperation({
    summary: '[Authenticated] Track a user product interaction event',
    description: 'Authenticated users only. View events are deduplicated per day.',
  })
  @ApiResponse({ status: 204, description: 'Event tracked' })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  track(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateEventDto,
  ) {
    return this.eventsService.track(user.id, dto);
  }
}
