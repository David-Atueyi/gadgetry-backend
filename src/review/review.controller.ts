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
import { CreateReviewDto } from './dto/create-review.dto.js';
import { UpdateReviewDto } from './dto/update-review.dto.js';
import { ReviewService } from './review.service.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import * as jwtAuthGuard from '../auth/guard/jwt-auth.guard.js';
import { ApiTags } from '@nestjs/swagger';

@ApiTags('reviews')
@Controller('products/:productId/reviews')
export class ReviewController {
  constructor(private readonly reviewService: ReviewService) {}

  @Post()
  @UseGuards(jwtAuthGuard.JwtAuthGuard)
  create(
    @Param('productId', ParseUUIDPipe) productId: string,
    @CurrentUser() user: jwtAuthGuard.AuthUser,
    @Body() dto: CreateReviewDto,
  ) {
    return this.reviewService.create(productId, user, dto);
  }

  @Get()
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
  @UseGuards(jwtAuthGuard.JwtAuthGuard)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: jwtAuthGuard.AuthUser,
    @Body() dto: UpdateReviewDto,
  ) {
    return this.reviewService.update(id, user, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @UseGuards(jwtAuthGuard.JwtAuthGuard)
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: jwtAuthGuard.AuthUser,
  ) {
    return this.reviewService.remove(id, user);
  }
}