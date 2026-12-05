import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Product } from '../products/entities/product.entity.js';
import { CreateReviewDto } from './dto/create-review.dto.js';
import { UpdateReviewDto } from './dto/update-review.dto.js';
import { Review } from './entities/review.entity.js';
import { AuthUser } from '../auth/guard/jwt-auth.guard.js';

@Injectable()
export class ReviewService {
  constructor(
    @InjectRepository(Review) private readonly review: Repository<Review>,
    @InjectRepository(Product) private readonly product: Repository<Product>,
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
