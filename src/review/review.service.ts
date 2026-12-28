import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Product } from '../products/entities/product.entity.js';
import { CreateReviewDto } from './dto/create-review.dto.js';
import { UpdateReviewDto } from './dto/update-review.dto.js';
import { Review } from './entities/review.entity.js';
import type { AuthUser } from '../auth/interfaces/auth-user.interface.js';
import { NotificationsService } from '../notifications/notifications.service.js';

@Injectable()
export class ReviewService {
  private readonly log = new Logger(ReviewService.name);

  constructor(
    @InjectRepository(Review) private readonly review: Repository<Review>,
    @InjectRepository(Product) private readonly product: Repository<Product>,
    private readonly notifications: NotificationsService,
  ) {}

  async create(productId: string, user: AuthUser, dto: CreateReviewDto) {
    const product = await this.product.findOne({ where: { id: productId } });
    if (!product) throw new NotFoundException(`Product ${productId} not found`);
    if (product.sellerId === user.id)
      throw new ForbiddenException('You cannot review your own product');

    const exists = await this.review.exists({
      where: { user: { id: user.id }, product: { id: productId } },
    });
    if (exists)
      throw new ConflictException('You already reviewed this product');

    const saved = await this.review.save(
      this.review.create({ ...dto, user: { id: user.id }, product }),
    );
    await this.recalculate(productId);

    await this.safeNotify(() =>
      this.notifications.notify(product.sellerId, {
        type: 'review.new',
        title: 'New review on your product',
        body: `Your product "${product.name}" received a ${saved.rating}-star review.`,
        data: { url: `/products/${productId}` },
      }),
    );

    return {
      id: saved.id,
      rating: saved.rating,
      comment: saved.comment,
      createdAt: saved.createdAt,
    };
  }

  async findByProduct(productId: string, page = 1, limit = 10) {
    const [data, total] = await this.review.findAndCount({
      where: { product: { id: productId } },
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

  async update(id: string, user: AuthUser, dto: UpdateReviewDto) {
    const review = await this.findWithOwner(id);
    if (review.user.id !== user.id) throw new ForbiddenException();

    Object.assign(review, dto);
    await this.review.save(review);
    await this.recalculate(review.product.id);
    return { id: review.id, rating: review.rating, comment: review.comment };
  }

  async remove(id: string, user: AuthUser): Promise<void> {
    const review = await this.findWithOwner(id);
    if (review.user.id !== user.id && user.role !== 'admin')
      throw new ForbiddenException();

    const productId = review.product.id;
    await this.review.remove(review);
    await this.recalculate(productId);
  }

  private async findWithOwner(id: string) {
    const review = await this.review.findOne({
      where: { id },
      relations: { user: true, product: true },
    });
    if (!review) throw new NotFoundException(`Review ${id} not found`);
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

  private async recalculate(productId: string) {
    const { avg, count } = await this.review
      .createQueryBuilder('r')
      .select('AVG(r.rating)', 'avg')
      .addSelect('COUNT(*)', 'count')
      .where('r."productId" = :productId', { productId })
      .getRawOne();

    const n = Number(count);
    await this.product.update(productId, {
      rating: n > 0 ? Math.round(parseFloat(avg) * 10) / 10 : 0,
      reviewCount: n,
    });
  }
}
