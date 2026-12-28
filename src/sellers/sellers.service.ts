import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository } from 'typeorm';
import type { AuthUser } from '../auth/interfaces/auth-user.interface.js';
import config from '../config/keys.js';
import { Product } from '../products/entities/product.entity.js';
import { User } from '../users/entities/user.entity.js';
import { ApplySellerDto } from './dto/apply-seller.dto.js';
import { FindSellersDto } from './dto/find-seller.dto.js';
import { UpdateSellerDto } from './dto/update-seller.dto.js';
import { SellerApplication } from './entities/seller.entity.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { BachsService } from '../payments/bachs.service.js';
import { ShipbubbleService } from '../shipments/shipbubble.service.js';

const PRODUCT_TOTAL = `(SELECT COUNT(*) FROM product p WHERE p."sellerId" = s."userId")`;
const DISTANCE = `CASE
  WHEN s.latitude IS NULL OR s.longitude IS NULL THEN NULL
  ELSE 6371 * 2 * ASIN(SQRT(LEAST(1.0,
    POWER(SIN(RADIANS(s.latitude - :lat) / 2), 2) +
    COS(RADIANS(:lat)) * COS(RADIANS(s.latitude)) *
    POWER(SIN(RADIANS(s.longitude - :lng) / 2), 2)
  )))
END`;

@Injectable()
export class SellersService {
  private readonly log = new Logger(SellersService.name);

  constructor(
    @InjectRepository(SellerApplication)
    private readonly apps: Repository<SellerApplication>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Product) private readonly product: Repository<Product>,
    private readonly notifications: NotificationsService,
    private readonly bachs: BachsService,
    private readonly shipbubble: ShipbubbleService,
  ) {}

  async apply(user: AuthUser, dto: ApplySellerDto) {
    if (user.role !== 'customer')
      throw new ConflictException('Already a seller');

    const existing = await this.apps.findOne({
      where: { user: { id: user.id } },
    });
    if (existing?.status === 'pending')
      throw new ConflictException('Application already pending');

    const app = existing ?? this.apps.create({ user: { id: user.id } });
    Object.assign(app, dto, { status: 'pending' });
    await this.apps.save(app);

    await this.safeNotify(() =>
      this.notifications.notifyRole('admin', {
        type: 'seller.application',
        title: 'New seller application',
        body: `${dto.storeName} applied to sell.`,
        data: { url: '/admin/applications' },
      }),
    );

    if (config.sellerAutoApprove) return this.approve(app.id);
    return { status: app.status };
  }

  findAll(status: 'pending' | 'approved' | 'rejected' = 'pending') {
    return this.apps.find({
      where: { status },
      relations: { user: true },
      select: {
        id: true,
        storeName: true,
        phone: true,
        status: true,
        createdAt: true,
        user: { id: true, name: true, email: true },
      },
      order: { createdAt: 'ASC' },
    });
  }

  async approve(id: string) {
    const app = await this.apps.findOne({
      where: { id },
      relations: { user: true },
    });
    if (!app) throw new NotFoundException();
    if (app.status === 'approved') return { status: app.status };

    // shipbubble.md §3 + §11: validate the seller's pickup address and persist address_code.
    const validated = await this.shipbubble.validateAddress({
      name: app.user.name,
      email: app.user.email,
      phone: app.phone,
      address: [app.address, app.city, 'Nigeria'].filter(Boolean).join(', '),
      ...(app.latitude != null && app.longitude != null
        ? { latitude: app.latitude, longitude: app.longitude }
        : {}),
    });
    if (validated?.address_code == null) {
      throw new ConflictException('Unable to validate seller pickup address');
    }
    app.addressCode = Number(validated.address_code);
    app.formattedAddress = validated.formatted_address ?? null;
    app.addressCountryCode = validated.country_code ?? null;
    app.addressCity = validated.city ?? null;
    app.addressState = validated.state ?? null;
    app.addressPostalCode = validated.postal_code ?? null;

    // bachs.md §3: create the connected account with seller's own email and gate on active payouts capability.
    const names = String(app.user.name ?? '').trim().split(/\s+/);
    const account = await this.bachs.createConnectedAccount(
      {
        contact_email: app.user.email,
        display_name: app.storeName,
        first_name: names[0] ?? app.storeName,
        last_name: names.slice(1).join(' ') || app.storeName,
        country: 'NG',
        entity_type: 'individual',
        capabilities: { payouts: { requested: true } },
        responsibilities: { losses: { collector: 'platform' } },
        dashboard: 'none',
      },
      `seller-${app.user.id}`,
    );
    const capabilityStatus = account?.capabilities?.payouts?.status ?? null;
    const transfersStatus = account?.capabilities?.platform_transfers?.status ?? null;
    if (capabilityStatus !== 'active') {
      throw new ConflictException('Bachs payouts capability is not active for this seller');
    }
    if (transfersStatus !== 'active') {
      throw new ConflictException('Bachs platform_transfers capability is not active for this seller');
    }
    app.bachsAccountId = account.id;
    app.payoutsCapabilityStatus = capabilityStatus;
    app.transfersCapabilityStatus = transfersStatus;

    app.status = 'approved';
    await this.apps.save(app);
    await this.users.update(app.user.id, { role: 'seller' });

    await this.safeNotify(() =>
      this.notifications.notify(app.user.id, {
        type: 'seller.approved',
        title: 'Your store is approved',
        body: 'You can now list products. Sign in again to refresh your account.',
        data: { url: '/seller/dashboard' },
      }),
    );

    return { status: app.status };
  }

  async reject(id: string) {
    const app = await this.apps.findOne({
      where: { id },
      relations: { user: true },
    });
    if (!app) throw new NotFoundException();

    app.status = 'rejected';
    await this.apps.save(app);

    await this.safeNotify(() =>
      this.notifications.notify(app.user.id, {
        type: 'seller.rejected',
        title: 'Your application was not approved',
        body: 'You can update your details and apply again.',
        data: { url: '/seller/apply' },
      }),
    );
  }

  private toPublic(s: SellerApplication, raw?: any) {
    return {
      id: s.id,
      storeName: s.storeName,
      subTitle: s.subTitle,
      description: s.description,
      city: s.city,
      address: s.address,
      categories: s.categories,
      logoUrl: s.logoUrl,
      bannerUrl: s.bannerUrl,
      onlineStatus: s.onlineStatus,
      totalSales: s.totalSales,
      rating: s.rating,
      reviewCount: s.reviewCount,
      createdAt: s.createdAt,
      ...(raw && {
        productCount: Number(raw.productTotal),
        distanceKm:
          raw.distanceKm != null
            ? Math.round(Number(raw.distanceKm) * 10) / 10
            : undefined,
      }),
    };
  }

  async list(q: FindSellersDto) {
    const qb = this.apps.createQueryBuilder('s').where(`s.status = 'approved'`);
    const hasGeo = q.lat !== undefined && q.lng !== undefined;
    if (hasGeo) qb.setParameters({ lat: q.lat, lng: q.lng });

    if (q.search) {
      qb.andWhere(
        new Brackets((w) => {
          w.where('s."storeName" ILIKE :t')
            .orWhere('s.city ILIKE :t')
            .orWhere('s.address ILIKE :t')
            .orWhere('s.categories ILIKE :t')
            .orWhere(
              `EXISTS (SELECT 1 FROM product p WHERE p."sellerId" = s."userId" AND p.name ILIKE :t)`,
            );
        }),
        { t: `%${q.search}%` },
      );
    }
    if (q.category)
      qb.andWhere(`:cat = ANY(string_to_array(s.categories, ','))`, {
        cat: q.category,
      });
    if (q.city) qb.andWhere('s.city = :city', { city: q.city });
    if (q.status)
      qb.andWhere('s."onlineStatus" = :status', { status: q.status });
    if (q.minRating !== undefined)
      qb.andWhere('s.rating >= :minRating', { minRating: q.minRating });

    // typed place that could not be turned into coordinates: plain text match
    if (q.location && !hasGeo) {
      qb.andWhere(
        new Brackets((w) => {
          w.where('s.city ILIKE :loc').orWhere('s.address ILIKE :loc');
        }),
        { loc: `%${q.location}%` },
      );
    }

    // nearby: only stores with coordinates inside the radius
    if (hasGeo && q.radiusKm) {
      const latDelta = q.radiusKm / 111.0;
      const cosLat = Math.abs(Math.cos((q.lat! * Math.PI) / 180));
      const lngDelta =
        cosLat > 0.01 ? Math.min(180, q.radiusKm / (111.0 * cosLat)) : 180;
      qb.andWhere('s.latitude IS NOT NULL AND s.longitude IS NOT NULL')
        .andWhere('s.latitude BETWEEN :minLat AND :maxLat', {
          minLat: q.lat! - latDelta,
          maxLat: q.lat! + latDelta,
        })
        .andWhere('s.longitude BETWEEN :minLng AND :maxLng', {
          minLng: q.lng! - lngDelta,
          maxLng: q.lng! + lngDelta,
        })
        .andWhere(`${DISTANCE} <= :radius`, { radius: q.radiusKm });
    }

    const total = await qb.getCount();

    qb.addSelect(PRODUCT_TOTAL, 'productTotal');

    if (hasGeo) {
      qb.addSelect(DISTANCE, 'distanceKm').addSelect(
        '(s.latitude IS NULL OR s.longitude IS NULL)',
        'noCoords',
      );
    }

    switch (q.sort) {
      case 'nearest':
        if (hasGeo)
          qb.orderBy('"noCoords"', 'ASC').addOrderBy('"distanceKm"', 'ASC');
        else qb.orderBy('s."createdAt"', 'DESC');
        break;
      case 'rating':
        qb.orderBy('s.rating', 'DESC').addOrderBy('s."reviewCount"', 'DESC');
        break;
      case 'products':
        qb.orderBy('"productTotal"', 'DESC');
        break;
      case 'newest':
        qb.orderBy('s."createdAt"', 'DESC');
        break;
      default:
        qb.orderBy('s."totalSales"', 'DESC').addOrderBy(
          's."createdAt"',
          'DESC',
        );
    }
    qb.addOrderBy('s.id', 'ASC');

    const { entities, raw } = await qb
      .offset((q.page - 1) * q.limit)
      .limit(q.limit)
      .getRawAndEntities();

    return {
      data: entities.map((s, i) => this.toPublic(s, raw[i])),
      total,
      page: q.page,
      limit: q.limit,
      totalPages: Math.ceil(total / q.limit),
    };
  }

  async filters() {
    const rows = await this.apps.find({
      where: { status: 'approved' },
      select: { city: true, categories: true },
    });

    const count = (items: string[]) =>
      [
        ...items.reduce(
          (m, k) => m.set(k, (m.get(k) ?? 0) + 1),
          new Map<string, number>(),
        ),
      ]
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => a.name.localeCompare(b.name));

    return {
      cities: count(rows.map((r) => r.city).filter(Boolean)),
      categories: count(rows.flatMap((r) => r.categories)),
      radiusOptions: [5, 10, 25, 50],
    };
  }

  async findOne(id: string) {
    const s = await this.apps
      .createQueryBuilder('s')
      .addSelect(PRODUCT_TOTAL, 'productTotal')
      .addSelect('s."userId"', 'ownerId')
      .where(`s.id = :id AND s.status = 'approved'`, { id })
      .getRawAndEntities();

    if (!s.entities.length) throw new NotFoundException('Store not found');

    const sellerId = s.raw[0].ownerId;
    const [products, total] = await this.product.findAndCount({
      where: { sellerId },
      relations: { category: true },
      order: { createdAt: 'DESC' },
      take: 8,
    });

    return {
      ...this.toPublic(s.entities[0], s.raw[0]),
      sellerId,
      products: { data: products, total },
    };
  }

  async stats() {
    const where = { status: 'approved' as const };
    const [totalStores, activeNow, rows] = await Promise.all([
      this.apps.count({ where }),
      this.apps.count({ where: { ...where, onlineStatus: 'online' } }),
      this.apps.find({ where, select: { categories: true } }),
    ]);
    return {
      totalStores,
      activeNow,
      specialties: new Set(rows.flatMap((r) => r.categories)).size,
    };
  }

  private async mine(userId: string) {
    const s = await this.apps.findOne({ where: { user: { id: userId } } });
    if (!s) throw new NotFoundException('No store profile');
    return s;
  }

  private async safeNotify(fn: () => Promise<unknown>) {
    try {
      await fn();
    } catch (e: any) {
      this.log.warn(`notification failed: ${e?.message ?? e}`);
    }
  }

  getMine(user: AuthUser) {
    return this.mine(user.id);
  }

  async updateMine(user: AuthUser, dto: UpdateSellerDto) {
    const s = await this.mine(user.id);
    if (s.status !== 'approved')
      throw new ForbiddenException('Store not approved');
    Object.assign(s, dto);
    return this.apps.save(s);
  }
}
