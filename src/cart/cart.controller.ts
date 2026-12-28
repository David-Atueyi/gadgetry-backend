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
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator.js';
import * as jwtAuthGuard from '../auth/guard/jwt-auth.guard.js';
import type { AuthUser } from '../auth/interfaces/auth-user.interface.js';
import { ApiWrappedResponse } from '../utils/swagger-response.decorator.js';
import { CartService } from './cart.service.js';
import { AddCartItemDto } from './dto/add-cart.dto.js';
import { MergeCartDto } from './dto/merge-cart.dto.js';
import { CartResponseDto } from './dto/responses/cart-response.dto.js';
import { UpdateCartItemDto } from './dto/update-cart.dto.js';

@ApiTags('Cart')
@ApiBearerAuth()
@Controller('cart')
@UseGuards(jwtAuthGuard.JwtAuthGuard)
export class CartController {
  constructor(private readonly cart: CartService) {}

  @Get()
  @ApiOperation({
    summary: '[Authenticated] Get the authenticated user cart',
    description: 'Authenticated users only.',
  })
  @ApiWrappedResponse(CartResponseDto)
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  get(@CurrentUser() u: AuthUser) {
    return this.cart.get(u.id);
  }

  @Post('items')
  @ApiOperation({
    summary: '[Authenticated] Add an item to the cart',
    description: 'Authenticated users only. Sellers cannot buy their own products.',
  })
  @ApiWrappedResponse(CartResponseDto, { status: 201 })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'You cannot buy your own product' })
  @ApiResponse({ status: 404, description: 'Product not found' })
  @ApiResponse({ status: 409, description: 'Out of stock' })
  add(@CurrentUser() u: AuthUser, @Body() dto: AddCartItemDto) {
    return this.cart.add(u, dto);
  }

  @Patch('items/:id')
  @ApiOperation({
    summary: '[Authenticated] Update cart item quantity',
    description: 'Authenticated users only (own cart item).',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'Cart item ID' })
  @ApiWrappedResponse(CartResponseDto)
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 404, description: 'Not Found' })
  update(
    @CurrentUser() u: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCartItemDto,
  ) {
    return this.cart.setQuantity(u, id, dto.quantity);
  }

  @Delete('items/:id')
  @ApiOperation({
    summary: '[Authenticated] Remove an item from the cart',
    description: 'Authenticated users only (own cart item).',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'Cart item ID' })
  @ApiWrappedResponse(CartResponseDto)
  @ApiResponse({ status: 400, description: 'Validation failed (uuid is expected)' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  remove(
    @CurrentUser() u: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.cart.remove(u, id);
  }

  @Post('merge')
  @ApiOperation({
    summary: '[Authenticated] Merge guest cart items into the user cart',
    description: 'Authenticated users only.',
  })
  @ApiWrappedResponse(CartResponseDto, { status: 201 })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  merge(@CurrentUser() u: AuthUser, @Body() dto: MergeCartDto) {
    return this.cart.merge(u, dto);
  }
}
