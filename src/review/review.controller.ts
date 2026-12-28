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
import { CreateReviewDto } from './dto/create-review.dto.js';
import {
  CreatedReviewResponseDto,
  ReviewResponseDto,
  UpdatedReviewResponseDto,
} from './dto/responses/review-response.dto.js';
import { UpdateReviewDto } from './dto/update-review.dto.js';
import { ReviewService } from './review.service.js';

@ApiTags('Reviews')
@Controller('products/:productId/reviews')
export class ReviewController {
  constructor(private readonly reviewService: ReviewService) {}

  @Post()
  @ApiBearerAuth()
  @UseGuards(jwtAuthGuard.JwtAuthGuard)
  @ApiOperation({
    summary: '[Authenticated] Create a review for a product',
    description: 'Authenticated users only. Sellers cannot review their own products.',
  })
  @ApiParam({ name: 'productId', format: 'uuid', description: 'Product ID' })
  @ApiWrappedResponse(CreatedReviewResponseDto, { status: 201 })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'You cannot review your own product' })
  @ApiResponse({ status: 404, description: 'Product {productId} not found' })
  @ApiResponse({ status: 409, description: 'You already reviewed this product' })
  create(
    @Param('productId', ParseUUIDPipe) productId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateReviewDto,
  ) {
    return this.reviewService.create(productId, user, dto);
  }

  @Get()
  @ApiOperation({
    summary: '[Public] List reviews for a product',
    description: 'Public.',
  })
  @ApiParam({ name: 'productId', format: 'uuid', description: 'Product ID' })
  @ApiQuery({ name: 'page', required: false, type: Number, default: 1 })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    default: 10,
    description: 'Page size (clamped 1-50)',
  })
  @ApiPaginatedResponse(ReviewResponseDto, { includeTotalPages: false })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  findAll(
    @Param('productId', ParseUUIDPipe) productId: string,
    @Query('page', new ParseIntPipe({ optional: true })) page = 1,
    @Query('limit', new ParseIntPipe({ optional: true })) limit = 10,
  ) {
    return this.reviewService.findByProduct(
      productId,
      Math.max(page, 1),
      Math.min(Math.max(limit, 1), 50),
    );
  }

  @Patch(':id')
  @ApiBearerAuth()
  @UseGuards(jwtAuthGuard.JwtAuthGuard)
  @ApiOperation({
    summary: '[Owner] Update a product review',
    description: 'Review owner only.',
  })
  @ApiParam({ name: 'productId', format: 'uuid', description: 'Product ID' })
  @ApiParam({ name: 'id', format: 'uuid', description: 'Review ID' })
  @ApiWrappedResponse(UpdatedReviewResponseDto)
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Review {id} not found' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateReviewDto,
  ) {
    return this.reviewService.update(id, user, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiBearerAuth()
  @UseGuards(jwtAuthGuard.JwtAuthGuard)
  @ApiOperation({
    summary: '[Owner/Admin] Delete a product review',
    description: 'Owner or admin only.',
  })
  @ApiParam({ name: 'productId', format: 'uuid', description: 'Product ID' })
  @ApiParam({ name: 'id', format: 'uuid', description: 'Review ID' })
  @ApiResponse({ status: 204, description: 'Review deleted' })
  @ApiResponse({ status: 400, description: 'Validation failed (uuid is expected)' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Review {id} not found' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.reviewService.remove(id, user);
  }
}