import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThanOrEqual, Repository } from 'typeorm';
import { CreateEventDto } from './dto/create-event.dto.js';
import { ProductEvent } from './entities/event.entity.js';

@Injectable()
export class EventsService {
  constructor(
    @InjectRepository(ProductEvent)
    private readonly events: Repository<ProductEvent>,
  ) {}

  async track(
    userId: string,
    { productId, type }: CreateEventDto,
  ): Promise<void> {
    if (type === 'view') {
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);

      const exists = await this.events.exists({
        where: {
          userId,
          type,
          product: { id: productId },
          createdAt: MoreThanOrEqual(startOfDay),
        },
      });
      if (exists) return;
    }

    await this.events.save(
      this.events.create({ userId, type, product: { id: productId } }),
    );
  }
}
