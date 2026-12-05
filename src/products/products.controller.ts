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
import { CurrentUser } from '../auth/current-user.decorator.js';
import * as jwtAuthGuard from '../auth/guard/jwt-auth.guard.js';
import { Roles, RolesGuard } from '../auth/guard/roles.guard.js';
import { CreateProductDto } from './dto/create-product.dto.js';
import { FindProductsDto } from './dto/find-products.dto.js';
import { UpdateProductDto } from './dto/update-product.dto.js';
import { ProductsService } from './products.service.js';
import { ApiTags } from '@nestjs/swagger';

@ApiTags('products')
@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Post()
  @UseGuards(jwtAuthGuard.JwtAuthGuard, RolesGuard)
  @Roles('seller', 'admin')
  create(
    @CurrentUser() user: jwtAuthGuard.AuthUser,
    @Body() dto: CreateProductDto,
  ) {
    return this.productsService.create(user.id, dto);
  }

  @Get()
  findAll(@Query() query: FindProductsDto) {
    return this.productsService.findAll(query);
  }

  @Get('filters')
  getFilters(
    @Query('categoryId', new ParseUUIDPipe({ optional: true }))
    categoryId?: string,
  ) {
    return this.productsService.getFilters(categoryId);
  }

  @Get('trending')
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
  @UseGuards(jwtAuthGuard.JwtAuthGuard)
  recommended(
    @CurrentUser() user: jwtAuthGuard.AuthUser,
    @Query('limit', new ParseIntPipe({ optional: true })) limit = 12,
  ) {
    return this.productsService.recommendFor(
      user.id,
      Math.min(Math.max(limit, 1), 50),
    );
  }

  @Get('mine')
  @UseGuards(jwtAuthGuard.JwtAuthGuard, RolesGuard)
  @Roles('seller')
  mine(
    @CurrentUser() user: jwtAuthGuard.AuthUser,
    @Query() query: FindProductsDto,
  ) {
    return this.productsService.findAll(query, user.id);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.productsService.findOne(id);
  }

  @Patch(':id')
  @UseGuards(jwtAuthGuard.JwtAuthGuard, RolesGuard)
  @Roles('seller', 'admin')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: jwtAuthGuard.AuthUser,
    @Body() dto: UpdateProductDto,
  ) {
    return this.productsService.update(id, dto, user);
  }

  @Delete(':id')
  @HttpCode(204)
  @UseGuards(jwtAuthGuard.JwtAuthGuard, RolesGuard)
  @Roles('seller', 'admin')
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: jwtAuthGuard.AuthUser,
  ) {
    return this.productsService.remove(id, user);
  }
}
