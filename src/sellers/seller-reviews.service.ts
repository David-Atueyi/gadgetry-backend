import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { AuthUser } from '../auth/interfaces/auth-user.interface.js';
import { CreateSellerReviewDto } from './dto/create-seller-review.dto.js';
import { UpdateSellerReviewDto } from './dto/update-seller-review.dto.js';
import { SellerReview } from './entities/seller-review.entity.js';
import { SellerApplication } from './entities/seller.entity.js';
import { NotificationsService } from '../notifications/notifications.service.js';

@Injectable()
export class SellerReviewsService {
  private readonly log = new Logger(SellerReviewsService.name);

  constructor(
    @InjectRepository(SellerReview)
    private readonly reviews: Repository<SellerReview>,
    @InjectRepository(SellerApplication)
    private readonly apps: Repository<SellerApplication>,
    private readonly notifications: NotificationsService,
  ) {}

  async create(storeId: string, user: AuthUser, dto: CreateSellerReviewDto) {
    const store = await this.apps.findOne({
      where: { id: storeId, status: 'approved' },
      relations: { user: true },
    });
    if (!store) throw new NotFoundException('Store not found');
    if (store.user.id === user.id)
      throw new ForbiddenException('You cannot review your own store');

    const exists = await this.reviews.exists({
      where: { user: { id: user.id }, seller: { id: storeId } },
    });
    if (exists) throw new ConflictException('You already reviewed this store');

    const saved = await this.reviews.save(
      this.reviews.create({
        ...dto,
        user: { id: user.id },
        seller: { id: storeId },
      }),
    );
    await this.recalculate(storeId);

    await this.safeNotify(() =>
      this.notifications.notify(store.user.id, {
        type: 'review.new',
        title: 'New review for your store',
        body: `Your store "${store.storeName}" received a ${saved.rating}-star review.`,
        data: { url: `/sellers/${storeId}` },
      }),
    );

    return {
      id: saved.id,
      rating: saved.rating,
      comment: saved.comment,
      createdAt: saved.createdAt,
    };
  }

  async findByStore(storeId: string, page = 1, limit = 10) {
    const [data, total] = await this.reviews.findAndCount({
      where: { seller: { id: storeId } },
      relations: { user: true },
      select: {
        id: true,
        rating: true,
        comment: true,
        createdAt: true,
        user: { id: true, name: true, picture: true },
      },
      order: { createdAt: 'DESC' },
      take: limit,
      skip: (page - 1) * limit,
    });
    return { data, total, page, limit };
  }

  async update(id: string, user: AuthUser, dto: UpdateSellerReviewDto) {
    const review = await this.findOwned(id);
    if (review.user.id !== user.id) throw new ForbiddenException();
    Object.assign(review, dto);
    await this.reviews.save(review);
    await this.recalculate(review.seller.id);
    return { id: review.id, rating: review.rating, comment: review.comment };
  }

  async remove(id: string, user: AuthUser): Promise<void> {
    const review = await this.findOwned(id);
    if (review.user.id !== user.id && user.role !== 'admin')
      throw new ForbiddenException();
    const storeId = review.seller.id;
    await this.reviews.remove(review);
    await this.recalculate(storeId);
  }

  private async findOwned(id: string) {
    const review = await this.reviews.findOne({
      where: { id },
      relations: { user: true, seller: true },
    });
    if (!review) throw new NotFoundException('Review not found');
    return review;
  }

  // Notification failures must not break the review flow.
  private async safeNotify(fn: () => Promise<unknown>) {
    try {
      await fn();
    } catch (e: any) {
      this.log.warn(`notification failed: ${e?.message ?? e}`);
    }
  }

  private async recalculate(storeId: string) {
    const { avg, count } = await this.reviews
      .createQueryBuilder('r')
      .select('AVG(r.rating)', 'avg')
      .addSelect('COUNT(*)', 'count')
      .where('r."sellerId" = :storeId', { storeId })
      .getRawOne();

    const n = Number(count);
    await this.apps.update(storeId, {
      rating: n > 0 ? Math.round(parseFloat(avg) * 10) / 10 : 0,
      reviewCount: n,
    });
  }
}
