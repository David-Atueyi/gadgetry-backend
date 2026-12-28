import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator.js';
import * as jwtAuthGuard from '../auth/guard/jwt-auth.guard.js';
import type { AuthUser } from '../auth/interfaces/auth-user.interface.js';
import {
  ApiPaginatedResponse,
  ApiWrappedResponse,
} from '../utils/swagger-response.decorator.js';
import { CreateSellerReviewDto } from './dto/create-seller-review.dto.js';
import {
  CreatedSellerReviewResponseDto,
  SellerReviewResponseDto,
  UpdatedSellerReviewResponseDto,
} from './dto/responses/seller-review-response.dto.js';
import { UpdateSellerReviewDto } from './dto/update-seller-review.dto.js';
import { SellerReviewsService } from './seller-reviews.service.js';

@ApiTags('Seller reviews')
@Controller('sellers/:storeId/reviews')
export class SellerReviewsController {
  constructor(private readonly service: SellerReviewsService) {}

  @Get()
  @ApiOperation({
    summary: '[Public] List reviews for a store',
    description: 'Public.',
  })
  @ApiParam({ name: 'storeId', format: 'uuid', description: 'Store ID' })
  @ApiQuery({ name: 'page', required: false, type: Number, default: 1 })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    default: 10,
    description: 'Page size (clamped 1-50)',
  })
  @ApiPaginatedResponse(SellerReviewResponseDto, { includeTotalPages: false })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  list(
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Query('page', new ParseIntPipe({ optional: true })) page = 1,
    @Query('limit', new ParseIntPipe({ optional: true })) limit = 10,
  ) {
    return this.service.findByStore(
      storeId,
      Math.max(page, 1),
      Math.min(Math.max(limit, 1), 50),
    );
  }

  @Post()
  @ApiBearerAuth()
  @UseGuards(jwtAuthGuard.JwtAuthGuard)
  @ApiOperation({
    summary: '[Authenticated] Create a review for a store',
    description: 'Authenticated users only. Sellers cannot review their own store.',
  })
  @ApiParam({ name: 'storeId', format: 'uuid', description: 'Store ID' })
  @ApiWrappedResponse(CreatedSellerReviewResponseDto, { status: 201 })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'You cannot review your own store' })
  @ApiResponse({ status: 404, description: 'Store not found' })
  @ApiResponse({ status: 409, description: 'You already reviewed this store' })
  create(
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateSellerReviewDto,
  ) {
    return this.service.create(storeId, user, dto);
  }

  @Patch(':id')
  @ApiBearerAuth()
  @UseGuards(jwtAuthGuard.JwtAuthGuard)
  @ApiOperation({
    summary: '[Owner] Update a store review',
    description: 'Review owner only.',
  })
  @ApiParam({ name: 'storeId', format: 'uuid', description: 'Store ID' })
  @ApiParam({ name: 'id', format: 'uuid', description: 'Seller review ID' })
  @ApiWrappedResponse(UpdatedSellerReviewResponseDto)
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Review not found' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateSellerReviewDto,
  ) {
    return this.service.update(id, user, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiBearerAuth()
  @UseGuards(jwtAuthGuard.JwtAuthGuard)
  @ApiOperation({
    summary: '[Owner/Admin] Delete a store review',
    description: 'Owner or admin only.',
  })
  @ApiParam({ name: 'storeId', format: 'uuid', description: 'Store ID' })
  @ApiParam({ name: 'id', format: 'uuid', description: 'Seller review ID' })
  @ApiResponse({ status: 204, description: 'Review deleted' })
  @ApiResponse({ status: 400, description: 'Validation failed (uuid is expected)' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Review not found' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.remove(id, user);
  }
}
