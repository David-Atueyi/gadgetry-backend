import { Module } from '@nestjs/common';
import { SellersService } from './sellers.service.js';
import { SellersController } from './sellers.controller.js';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../users/entities/user.entity.js';
import { SellerApplication } from './entities/seller.entity.js';
import { Product } from '../products/entities/product.entity.js';
import { SellerReviewsService } from './seller-reviews.service.js';
import { SellerReviewsController } from './seller-reviews.controller.js';
import { SellerReview } from './entities/seller-review.entity.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { ShipmentsModule } from '../shipments/shipments.module.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([SellerApplication, SellerReview, User, Product]),
    PaymentsModule,
    ShipmentsModule,
  ],
  controllers: [SellersController, SellerReviewsController],
  providers: [SellersService, SellerReviewsService],
})
export class SellersModule {}
