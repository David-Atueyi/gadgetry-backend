import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator.js';
import * as jwtAuthGuard from '../auth/guard/jwt-auth.guard.js';
import { Roles, RolesGuard } from '../auth/guard/roles.guard.js';
import { ApplySellerDto } from './dto/apply-seller.dto.js';
import { FindSellersDto } from './dto/find-seller.dto.js';
import { UpdateSellerDto } from './dto/update-seller.dto.js';
import { SellersService } from './sellers.service.js';
import { ApiTags } from '@nestjs/swagger';

@ApiTags('sellers')
@Controller('sellers')
export class SellersController {
  constructor(private readonly sellers: SellersService) {}

  @Get()
  list(@Query() q: FindSellersDto) {
    return this.sellers.list(q);
  }

  @Get('filters')
  filters() {
    return this.sellers.filters();
  }

  @Get('stats')
  stats() {
    return this.sellers.stats();
  }

  @Get('me')
  @UseGuards(jwtAuthGuard.JwtAuthGuard, RolesGuard)
  @Roles('seller')
  me(@CurrentUser() user: jwtAuthGuard.AuthUser) {
    return this.sellers.getMine(user);
  }

  @Patch('me')
  @UseGuards(jwtAuthGuard.JwtAuthGuard, RolesGuard)
  @Roles('seller')
  updateMe(
    @CurrentUser() user: jwtAuthGuard.AuthUser,
    @Body() dto: UpdateSellerDto,
  ) {
    return this.sellers.updateMine(user, dto);
  }

  @Post('apply')
  @UseGuards(jwtAuthGuard.JwtAuthGuard)
  apply(
    @CurrentUser() user: jwtAuthGuard.AuthUser,
    @Body() dto: ApplySellerDto,
  ) {
    return this.sellers.apply(user, dto);
  }

  @Get('applications')
  @UseGuards(jwtAuthGuard.JwtAuthGuard, RolesGuard)
  @Roles('admin')
  applications(@Query('status') status?: 'pending' | 'approved' | 'rejected') {
    return this.sellers.findAll(status);
  }

  @Patch('applications/:id/approve')
  @UseGuards(jwtAuthGuard.JwtAuthGuard, RolesGuard)
  @Roles('admin')
  approve(@Param('id', ParseUUIDPipe) id: string) {
    return this.sellers.approve(id);
  }

  @Patch('applications/:id/reject')
  @HttpCode(204)
  @UseGuards(jwtAuthGuard.JwtAuthGuard, RolesGuard)
  @Roles('admin')
  reject(@Param('id', ParseUUIDPipe) id: string) {
    return this.sellers.reject(id);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.sellers.findOne(id);
  }
}
