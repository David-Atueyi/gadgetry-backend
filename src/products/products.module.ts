import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Category } from '../category/entities/category.entity.js';
import { ProductEvent } from '../events/entities/event.entity.js';
import { Review } from '../review/entities/review.entity.js';
import { User } from '../users/entities/user.entity.js';
import { Product } from './entities/product.entity.js';
import { ProductsController } from './products.controller.js';
import { ProductsService } from './products.service.js';
import { CacheModule } from '@nestjs/cache-manager';
import { AuthModule } from '../auth/auth.module.js';
import { ReturnsModule } from '../returns/returns.module.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Product, Category, Review, ProductEvent, User]),
    CacheModule.register(),
    AuthModule,
    ReturnsModule,
  ],
  controllers: [ProductsController],
  providers: [ProductsService],
  exports: [ProductsService],
})
export class ProductsModule {}
