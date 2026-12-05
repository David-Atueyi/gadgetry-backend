import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator.js';
import * as jwtAuthGuard from '../auth/guard/jwt-auth.guard.js';
import { CartService } from './cart.service.js';
import { AddCartItemDto } from './dto/add-cart.dto.js';
import { UpdateCartItemDto } from './dto/update-cart.dto.js';
import { MergeCartDto } from './dto/merge-cart.dto.js';
import { ApiTags } from '@nestjs/swagger';

@ApiTags('cart')
@Controller('cart')
@UseGuards(jwtAuthGuard.JwtAuthGuard)
export class CartController {
  constructor(private readonly cart: CartService) {}

  @Get()
  get(@CurrentUser() u: jwtAuthGuard.AuthUser) {
    return this.cart.get(u.id);
  }

  @Post('items')
  add(@CurrentUser() u: jwtAuthGuard.AuthUser, @Body() dto: AddCartItemDto) {
    return this.cart.add(u, dto);
  }

  @Patch('items/:id')
  update(
    @CurrentUser() u: jwtAuthGuard.AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCartItemDto,
  ) {
    return this.cart.setQuantity(u, id, dto.quantity);
  }

  @Delete('items/:id')
  remove(
    @CurrentUser() u: jwtAuthGuard.AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.cart.remove(u, id);
  }

  @Post('merge')
  merge(@CurrentUser() u: jwtAuthGuard.AuthUser, @Body() dto: MergeCartDto) {
    return this.cart.merge(u, dto);
  }
}
