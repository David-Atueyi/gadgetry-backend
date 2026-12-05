import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EventsService } from './events.service.js';
import { EventsController } from './events.controller.js';
import { ProductEvent } from './entities/event.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([ProductEvent])],
  controllers: [EventsController],
  providers: [EventsService],
})
export class EventsModule {}
