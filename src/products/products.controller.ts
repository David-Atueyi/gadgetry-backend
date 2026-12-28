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
import { Roles, RolesGuard } from '../auth/guard/roles.guard.js';
import {
  ApiPaginatedResponse,
  ApiWrappedResponse,
} from '../utils/swagger-response.decorator.js';
import { CreateProductDto } from './dto/create-product.dto.js';
import { FindProductsDto } from './dto/find-products.dto.js';
import {
  ProductFiltersResponseDto,
  ProductResponseDto,
} from './dto/responses/product-response.dto.js';
import { UpdateProductDto } from './dto/update-product.dto.js';
import { ProductsService } from './products.service.js';

@ApiTags('Products')
@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Post()
  @ApiBearerAuth()
  @UseGuards(jwtAuthGuard.JwtAuthGuard, RolesGuard)
  @Roles('seller', 'admin')
  @ApiOperation({
    summary: '[Seller/Admin] Create a product',
    description: 'Seller or admin only.',
  })
  @ApiWrappedResponse(ProductResponseDto, { status: 201 })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden resource' })
  @ApiResponse({ status: 404, description: 'Category {categoryId} not found' })
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateProductDto,
  ) {
    return this.productsService.create(user.id, dto);
  }

  @Get()
  @ApiOperation({
    summary: '[Public] List products with filters, sorting, and pagination',
    description: 'Public.',
  })
  @ApiPaginatedResponse(ProductResponseDto)
  @ApiResponse({ status: 400, description: 'Validation failed' })
  findAll(@Query() query: FindProductsDto) {
    return this.productsService.findAll(query);
  }

  @Get('filters')
  @ApiOperation({
    summary: '[Public] Get available product brands and price range',
    description: 'Public.',
  })
  @ApiQuery({
    name: 'categoryId',
    required: false,
    type: String,
    format: 'uuid',
    description: 'Optional category ID to scope filter values',
  })
  @ApiWrappedResponse(ProductFiltersResponseDto)
  @ApiResponse({ status: 400, description: 'Validation failed (uuid is expected)' })
  getFilters(
    @Query('categoryId', new ParseUUIDPipe({ optional: true }))
    categoryId?: string,
  ) {
    return this.productsService.getFilters(categoryId);
  }

  @Get('trending')
  @ApiOperation({
    summary: '[Public] Get trending products based on recent user events',
    description: 'Public. Falls back to popular products when no recent events exist.',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    default: 12,
    description: 'Number of products to return (clamped 1-50)',
  })
  @ApiQuery({
    name: 'categoryId',
    required: false,
    type: String,
    format: 'uuid',
    description: 'Optional category ID filter',
  })
  @ApiWrappedResponse(ProductResponseDto, { isArray: true })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  trending(
    @Query('limit', new ParseIntPipe({ optional: true })) limit = 12,
    @Query('categoryId', new ParseUUIDPipe({ optional: true }))
    categoryId?: string,
  ) {
    return this.productsService.findTrending(
      Math.min(Math.max(limit, 1), 50),
      categoryId,
    );
  }

  @Get('recommended')
  @ApiBearerAuth()
  @UseGuards(jwtAuthGuard.JwtAuthGuard)
  @ApiOperation({
    summary: '[Authenticated] Get personalized product recommendations',
    description: 'Authenticated users only.',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    default: 12,
    description: 'Number of products to return (clamped 1-50)',
  })
  @ApiWrappedResponse(ProductResponseDto, { isArray: true })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  recommended(
    @CurrentUser() user: AuthUser,
    @Query('limit', new ParseIntPipe({ optional: true })) limit = 12,
  ) {
    return this.productsService.recommendFor(
      user.id,
      Math.min(Math.max(limit, 1), 50),
    );
  }

  @Get('mine')
  @ApiBearerAuth()
  @UseGuards(jwtAuthGuard.JwtAuthGuard, RolesGuard)
  @Roles('seller')
  @ApiOperation({
    summary: '[Seller] List products belonging to the authenticated seller',
    description: 'Seller only.',
  })
  @ApiPaginatedResponse(ProductResponseDto)
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden resource' })
  mine(
    @CurrentUser() user: AuthUser,
    @Query() query: FindProductsDto,
  ) {
    return this.productsService.findAll(query, user.id);
  }

  @Get(':id')
  @ApiOperation({
    summary: '[Public] Get product details by ID',
    description: 'Public.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'Product ID' })
  @ApiWrappedResponse(ProductResponseDto)
  @ApiResponse({ status: 400, description: 'Validation failed (uuid is expected)' })
  @ApiResponse({ status: 404, description: 'Product {id} not found' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.productsService.findOne(id);
  }

  @Patch(':id')
  @ApiBearerAuth()
  @UseGuards(jwtAuthGuard.JwtAuthGuard, RolesGuard)
  @Roles('seller', 'admin')
  @ApiOperation({
    summary: '[Owner/Admin] Update a product',
    description: 'Owner or admin only.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'Product ID' })
  @ApiWrappedResponse(ProductResponseDto)
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Product {id} not found or Category {categoryId} not found' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateProductDto,
  ) {
    return this.productsService.update(id, dto, user);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiBearerAuth()
  @UseGuards(jwtAuthGuard.JwtAuthGuard, RolesGuard)
  @Roles('seller', 'admin')
  @ApiOperation({
    summary: '[Owner/Admin] Delete a product',
    description: 'Owner or admin only.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'Product ID' })
  @ApiResponse({ status: 204, description: 'Product deleted' })
  @ApiResponse({ status: 400, description: 'Validation failed (uuid is expected)' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Product {id} not found' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.productsService.remove(id, user);
  }
}
