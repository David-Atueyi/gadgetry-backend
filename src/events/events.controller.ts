import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { EventsService } from './events.service.js';
import { CreateEventDto } from './dto/create-event.dto.js';
import * as jwtAuthGuard from '../auth/guard/jwt-auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { ApiTags } from '@nestjs/swagger';

@ApiTags('events')
@Controller('events')
export class EventsController {
  constructor(private readonly eventsService: EventsService) {}

  @Post()
  @HttpCode(204)
  @UseGuards(jwtAuthGuard.JwtAuthGuard)
  track(
    @CurrentUser() user: jwtAuthGuard.AuthUser,
    @Body() dto: CreateEventDto,
  ) {
    return this.eventsService.track(user.id, dto);
  }
}
