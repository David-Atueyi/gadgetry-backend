import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { AuthUser } from '../auth/interfaces/auth-user.interface.js';
import { Product } from '../products/entities/product.entity.js';
import { CartItem } from './entities/cart.entity.js';
import { AddCartItemDto } from './dto/add-cart.dto.js';
import { MergeCartDto } from './dto/merge-cart.dto.js';

@Injectable()
export class CartService {
  constructor(
    @InjectRepository(CartItem) private readonly items: Repository<CartItem>,
    @InjectRepository(Product) private readonly products: Repository<Product>,
  ) {}

  async get(userId: string) {
    const rows = await this.items.find({
      where: { user: { id: userId } },
      relations: { product: true },
      order: { updatedAt: 'DESC' },
    });

    const lines = rows.map((r) => ({
      id: r.id,
      quantity: r.quantity,
      product: {
        id: r.product.id,
        name: r.product.name,
        image: r.product.imageUrls[0],
        price: r.product.price,
        currentPrice: r.product.currentPrice,
        stock: r.product.stock,
        sellerId: r.product.sellerId,
      },
      available: r.product.stock >= r.quantity,
      lineTotal: Math.round(r.product.currentPrice * r.quantity * 100) / 100,
    }));

    const subtotal = lines
      .filter((l) => l.available)
      .reduce((sum, l) => sum + l.lineTotal, 0);

    return {
      items: lines,
      subtotal: Math.round(subtotal * 100) / 100,
      count: lines.length,
    };
  }

  async add(user: AuthUser, { productId, quantity }: AddCartItemDto) {
    const product = await this.products.findOne({ where: { id: productId } });
    if (!product) throw new NotFoundException('Product not found');
    if (product.sellerId === user.id)
      throw new ForbiddenException('You cannot buy your own product');

    const existing = await this.items.findOne({
      where: { user: { id: user.id }, product: { id: productId } },
    });
    const qty = Math.min(
      (existing?.quantity ?? 0) + quantity,
      product.stock,
      20,
    );
    if (qty < 1) throw new ConflictException('Out of stock');

    if (existing) await this.items.update(existing.id, { quantity: qty });
    else
      await this.items.save(
        this.items.create({ user: { id: user.id }, product, quantity: qty }),
      );

    return this.get(user.id);
  }

  async setQuantity(user: AuthUser, id: string, quantity: number) {
    const item = await this.items.findOne({
      where: { id, user: { id: user.id } },
      relations: { product: true },
    });
    if (!item) throw new NotFoundException();
    item.quantity = Math.min(quantity, item.product.stock);
    await this.items.save(item);
    return this.get(user.id);
  }

  async remove(user: AuthUser, id: string) {
    await this.items.delete({ id, user: { id: user.id } });
    return this.get(user.id);
  }

  async clear(userId: string) {
    await this.items.delete({ user: { id: userId } });
  }

  async merge(user: AuthUser, dto: MergeCartDto) {
    for (const item of dto.items) {
      try {
        await this.add(user, item);
      } catch {
      }
    }
    return this.get(user.id);
  }
}
