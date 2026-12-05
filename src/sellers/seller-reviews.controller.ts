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
import { CreateSellerReviewDto } from './dto/create-seller-review.dto.js';
import { UpdateSellerReviewDto } from './dto/update-seller-review.dto.js';
import { SellerReviewsService } from './seller-reviews.service.js';
import { ApiTags } from '@nestjs/swagger';

@ApiTags('sellers/')
@Controller('sellers/:storeId/reviews')
export class SellerReviewsController {
  constructor(private readonly service: SellerReviewsService) {}

  @Get()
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
  @UseGuards(jwtAuthGuard.JwtAuthGuard)
  create(
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @CurrentUser() user: jwtAuthGuard.AuthUser,
    @Body() dto: CreateSellerReviewDto,
  ) {
    return this.service.create(storeId, user, dto);
  }

  @Patch(':id')
  @UseGuards(jwtAuthGuard.JwtAuthGuard)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: jwtAuthGuard.AuthUser,
    @Body() dto: UpdateSellerReviewDto,
  ) {
    return this.service.update(id, user, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @UseGuards(jwtAuthGuard.JwtAuthGuard)
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: jwtAuthGuard.AuthUser,
  ) {
    return this.service.remove(id, user);
  }
}
