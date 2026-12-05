import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Product } from '../products/entities/product.entity.js';
import { CartController } from './cart.controller.js';
import { CartService } from './cart.service.js';
import { CartItem } from './entities/cart.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([Product, CartItem])],
  controllers: [CartController],
  providers: [CartService],
})
export class CartModule {}
