import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Cache } from 'cache-manager';
import { Brackets, In, MoreThan, Repository } from 'typeorm';
import { Category } from '../category/entities/category.entity.js';
import { ProductEvent } from '../events/entities/event.entity.js';
import { CreateProductDto } from './dto/create-product.dto.js';
import { FindProductsDto } from './dto/find-products.dto.js';
import { UpdateProductDto } from './dto/update-product.dto.js';
import { Product } from './entities/product.entity.js';
import type { AuthUser } from '../auth/interfaces/auth-user.interface.js';
import { ReturnPolicyService } from '../returns/return-policy.service.js';

const CURRENT_PRICE = 'p.price * (1 - p."discountPercent" / 100)';

@Injectable()
export class ProductsService {
  constructor(
    @InjectRepository(Product) private readonly product: Repository<Product>,
    @InjectRepository(Category) private readonly category: Repository<Category>,
    @InjectRepository(ProductEvent)
    private readonly events: Repository<ProductEvent>,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    private readonly returnPolicy: ReturnPolicyService,
  ) {}

  async create(sellerId: string, dto: CreateProductDto): Promise<Product> {
    const { categoryId, ...rest } = dto;
    const category = await this.category.findOne({ where: { id: categoryId }, relations: { parent: true } });
    if (!category)
      throw new NotFoundException(`Category ${categoryId} not found`);

    const entity = this.product.create({ ...rest, category, sellerId });
    this.attachReturnPolicy(entity);
    return this.product.save(entity);
  }

  async findAll(q: FindProductsDto, sellerId?: string) {
    const qb = this.product
      .createQueryBuilder('p')
      .leftJoinAndSelect('p.category', 'category')
      .leftJoinAndSelect('category.parent', 'categoryParent');
    if (sellerId) qb.andWhere('p."sellerId" = :sellerId', { sellerId });

    // search
    if (q.search) {
      const words = q.search.trim().split(/\s+/).slice(0, 5);

      words.forEach((word, i) => {
        qb.andWhere(
          new Brackets((w) => {
            w.where(`p.name ILIKE :w${i}`)
              .orWhere(`p.brand ILIKE :w${i}`)
              .orWhere(`p.description ILIKE :w${i}`);
          }),
          { [`w${i}`]: `%${word}%` },
        );
      });
    }

    // filters
    if (q.categoryId) {
      const ids = await this.categoryIds(q.categoryId);
      qb.andWhere('p."categoryId" IN (:...ids)', { ids });
    }
    if (q.brand) qb.andWhere('p.brand = :brand', { brand: q.brand });
    if (q.onSale) qb.andWhere('p."discountPercent" > 0');
    if (q.inStock) qb.andWhere('p.stock > 0');
    if (q.sellerId)
      qb.andWhere('p."sellerId" = :sellerId', { sellerId: q.sellerId });
    if (q.minPrice !== undefined)
      qb.andWhere(`${CURRENT_PRICE} >= :minPrice`, { minPrice: q.minPrice });
    if (q.maxPrice !== undefined)
      qb.andWhere(`${CURRENT_PRICE} <= :maxPrice`, { maxPrice: q.maxPrice });
    if (q.minRating !== undefined)
      qb.andWhere('p.rating >= :minRating', { minRating: q.minRating });

    // sorting
    switch (q.sort) {
      case 'price_asc':
        qb.addSelect(CURRENT_PRICE, 'current_price').orderBy(
          '"current_price"',
          'ASC',
        );
        break;
      case 'price_desc':
        qb.addSelect(CURRENT_PRICE, 'current_price').orderBy(
          '"current_price"',
          'DESC',
        );
        break;
      case 'rating':
        qb.orderBy('p.rating', 'DESC').addOrderBy('p."reviewCount"', 'DESC');
        break;
      default:
        qb.orderBy('p."createdAt"', 'DESC');
    }
    qb.addOrderBy('p.id', 'ASC');

    const [data, total] = await qb
      .offset((q.page - 1) * q.limit)
      .limit(q.limit)
      .getManyAndCount();

    data.forEach((p) => this.attachReturnPolicy(p));

    return {
      data,
      total,
      page: q.page,
      limit: q.limit,
      totalPages: Math.ceil(total / q.limit),
    };
  }

  async findOne(id: string): Promise<Product> {
    const product = await this.product.findOne({
      where: { id },
      relations: { category: { parent: true } },
    });
    if (!product) throw new NotFoundException(`Product ${id} not found`);
    this.attachReturnPolicy(product);
    return product;
  }

  async update(id: string, dto: UpdateProductDto, user: AuthUser) {
    const { categoryId, ...rest } = dto;
    const product = await this.product.findOne({ where: { id }, relations: { category: { parent: true } } });
    if (!product) throw new NotFoundException(`Product ${id} not found`);
    this.assertCanModify(product, user);

    if (categoryId) {
      const category = await this.category.findOne({
        where: { id: categoryId },
        relations: { parent: true },
      });
      if (!category)
        throw new NotFoundException(`Category ${categoryId} not found`);
      product.category = category;
    }

    Object.assign(product, rest);
    this.attachReturnPolicy(product);
    return this.product.save(product);
  }

  async remove(id: string, user: AuthUser): Promise<void> {
    const product = await this.product.findOne({ where: { id } });
    if (!product) throw new NotFoundException(`Product ${id} not found`);
    this.assertCanModify(product, user);
    await this.product.delete(id);
  }

  async getFilters(categoryId?: string) {
    const qb = this.product.createQueryBuilder('p');

    if (categoryId) {
      const ids = await this.categoryIds(categoryId);
      qb.andWhere('p."categoryId" IN (:...ids)', { ids });
    }

    const brands = await qb
      .clone()
      .select('DISTINCT p.brand', 'brand')
      .getRawMany();

    const range = await qb
      .clone()
      .select(`MIN(${CURRENT_PRICE})`, 'min')
      .addSelect(`MAX(${CURRENT_PRICE})`, 'max')
      .getRawOne();

    return {
      brands: brands.map((b) => b.brand).filter(Boolean),
      minPrice: range?.min != null ? Number(range.min) : null,
      maxPrice: range?.max != null ? Number(range.max) : null,
    };
  }

  findPopular(limit = 12): Promise<Product[]> {
    return this.product.find({
      where: { stock: MoreThan(0) },
      order: { rating: 'DESC', reviewCount: 'DESC' },
      relations: { category: { parent: true } },
      take: limit,
    }).then((items) => items.map((p) => this.attachReturnPolicy(p)));
  }

  async findTrending(limit = 12, categoryId?: string): Promise<Product[]> {
    const key = `trending:${categoryId ?? 'all'}:${limit}`;
    const cached = await this.cache.get<Product[]>(key);
    if (cached) return cached.map((p) => this.attachReturnPolicy(p));

    const now = Date.now();
    const since7d = new Date(now - 7 * 24 * 60 * 60 * 1000);
    const since24h = new Date(now - 24 * 60 * 60 * 1000);

    const qb = this.events
      .createQueryBuilder('e')
      .innerJoin('e.product', 'p')
      .select('p.id', 'productId')
      .addSelect(
        `SUM(
          CASE e.type WHEN 'purchase' THEN 5 WHEN 'cart' THEN 3 ELSE 1 END
          * CASE WHEN e."createdAt" >= :since24h THEN 3 ELSE 1 END
        )`,
        'score',
      )
      .where('e."createdAt" >= :since7d', { since7d, since24h })
      .andWhere('p.stock > 0')
      .groupBy('p.id')
      .orderBy('score', 'DESC')
      .limit(limit);

    if (categoryId) {
      const ids = await this.categoryIds(categoryId);
      qb.andWhere('p."categoryId" IN (:...ids)', { ids });
    }

    const rows = await qb.getRawMany();

    let result: Product[];
    if (!rows.length) {
      result = await this.findPopular(limit);
    } else {
      const ids = rows.map((r) => r.productId);
      const products = await this.product.find({
        where: { id: In(ids) },
        relations: { category: { parent: true } },
      });
      const order = new Map(ids.map((id, i) => [id, i]));
      result = products.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
    }

    result = result.map((p) => this.attachReturnPolicy(p));
    await this.cache.set(key, result, 10 * 60 * 1000);
    return result;
  }

  async recommendFor(userId: string, limit = 12): Promise<Product[]> {
    const events = await this.events.find({
      where: { userId },
      relations: { product: { category: { parent: true } } },
      order: { createdAt: 'DESC' },
      take: 50,
    });
    if (!events.length) return this.findPopular(limit);

    const weight = { view: 1, cart: 3, purchase: 5 } as const;
    const cats = new Map<string, number>();
    const brands = new Map<string, number>();

    for (const e of events) {
      const w = weight[e.type];
      const catId = e.product.category.id;
      cats.set(catId, (cats.get(catId) ?? 0) + w);
      if (e.product.brand) {
        brands.set(e.product.brand, (brands.get(e.product.brand) ?? 0) + w);
      }
    }

    const top = (m: Map<string, number>) =>
      [...m.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([k]) => k);

    const seen = [...new Set(events.map((e) => e.product.id))];
    const topCats = top(cats);
    const topBrands = top(brands);

    const scored = await this.product
      .createQueryBuilder('p')
      .leftJoinAndSelect('p.category', 'category')
      .leftJoinAndSelect('category.parent', 'categoryParent')
      .where('p.id NOT IN (:...seen)', { seen })
      .andWhere('p.stock > 0')
      .andWhere(
        new Brackets((q) => {
          if (topCats.length) q.where('p."categoryId" IN (:...topCats)', { topCats });
          if (topBrands.length)
            q[topCats.length ? 'orWhere' : 'where']('p.brand IN (:...topBrands)', { topBrands });
        }),
      )
      .addSelect(
        `(CASE WHEN p."categoryId" IN (:...catIds) THEN 2 ELSE 0 END) + (CASE WHEN p.brand IN (:...brandIds) THEN 1 ELSE 0 END)`,
        'score',
      )
      .setParameters({
        catIds: topCats.length ? topCats : ['__none__'],
        brandIds: topBrands.length ? topBrands : ['__none__'],
      })
      .orderBy('score', 'DESC')
      .addOrderBy('p.rating', 'DESC')
      .addOrderBy('p."reviewCount"', 'DESC')
      .take(limit)
      .getMany();

    const result = scored.length ? scored : await this.findPopular(limit);
    return result.map((p) => this.attachReturnPolicy(p));
  }

  async getCategoryAncestry(categoryId: string): Promise<Category | null> {
    return this.category.findOne({ where: { id: categoryId }, relations: { parent: { parent: true } } });
  }

  private attachReturnPolicy(product: Product) {
    (product as any).returnPolicy = this.returnPolicy.resolve(product as any);
    return product;
  }

  private async categoryIds(categoryId: string): Promise<string[]> {
    const rows: { id: string }[] = await this.category.query(
      `WITH RECURSIVE tree AS (
        SELECT id FROM category WHERE id = $1
        UNION ALL
        SELECT c.id FROM category c JOIN tree t ON c."parentId" = t.id
      ) SELECT id FROM tree`,
      [categoryId],
    );
    const ids = rows.map((r) => r.id);
    return ids.length ? ids : [categoryId];
  }

  private assertCanModify(product: Product, user: AuthUser) {
    if (user.role === 'admin') return;
    if (product.sellerId !== user.id) {
      throw new ForbiddenException('You can only modify your own products');
    }
  }
}
