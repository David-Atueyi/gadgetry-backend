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
import { ApplySellerDto } from './dto/apply-seller.dto.js';
import { FindSellersDto } from './dto/find-seller.dto.js';
import {
  SellerApplicationAdminResponseDto,
  SellerApplicationStatusResponseDto,
  SellerDetailResponseDto,
  SellerFiltersResponseDto,
  SellerMineResponseDto,
  SellerPublicResponseDto,
  SellerStatsResponseDto,
} from './dto/responses/seller-response.dto.js';
import { UpdateSellerDto } from './dto/update-seller.dto.js';
import { SellersService } from './sellers.service.js';

@ApiTags('Sellers')
@Controller('sellers')
export class SellersController {
  constructor(private readonly sellers: SellersService) {}

  @Get()
  @ApiOperation({
    summary: '[Public] List approved sellers with filters, geo-distance, and sorting',
    description: 'Public.',
  })
  @ApiPaginatedResponse(SellerPublicResponseDto)
  @ApiResponse({ status: 400, description: 'Validation failed' })
  list(@Query() q: FindSellersDto) {
    return this.sellers.list(q);
  }

  @Get('filters')
  @ApiOperation({
    summary: '[Public] Get available seller filter options with store counts',
    description: 'Public.',
  })
  @ApiWrappedResponse(SellerFiltersResponseDto)
  filters() {
    return this.sellers.filters();
  }

  @Get('stats')
  @ApiOperation({
    summary: '[Public] Get marketplace seller statistics',
    description: 'Public.',
  })
  @ApiWrappedResponse(SellerStatsResponseDto)
  stats() {
    return this.sellers.stats();
  }

  @Get('me')
  @ApiBearerAuth()
  @UseGuards(jwtAuthGuard.JwtAuthGuard, RolesGuard)
  @Roles('seller')
  @ApiOperation({
    summary: '[Seller] Get the authenticated seller store profile',
    description: 'Seller only.',
  })
  @ApiWrappedResponse(SellerMineResponseDto)
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden resource' })
  @ApiResponse({ status: 404, description: 'No store profile' })
  me(@CurrentUser() user: AuthUser) {
    return this.sellers.getMine(user);
  }

  @Patch('me')
  @ApiBearerAuth()
  @UseGuards(jwtAuthGuard.JwtAuthGuard, RolesGuard)
  @Roles('seller')
  @ApiOperation({
    summary: '[Seller] Update the authenticated seller store profile',
    description: 'Seller only. Store must be approved.',
  })
  @ApiWrappedResponse(SellerMineResponseDto)
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Store not approved' })
  @ApiResponse({ status: 404, description: 'No store profile' })
  updateMe(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateSellerDto,
  ) {
    return this.sellers.updateMine(user, dto);
  }

  @Post('apply')
  @ApiBearerAuth()
  @UseGuards(jwtAuthGuard.JwtAuthGuard)
  @ApiOperation({
    summary: '[Customer] Submit a seller application',
    description: 'Customer only.',
  })
  @ApiWrappedResponse(SellerApplicationStatusResponseDto, { status: 201 })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({
    status: 409,
    description: 'Already a seller or Application already pending',
  })
  apply(
    @CurrentUser() user: AuthUser,
    @Body() dto: ApplySellerDto,
  ) {
    return this.sellers.apply(user, dto);
  }

  @Get('applications')
  @ApiBearerAuth()
  @UseGuards(jwtAuthGuard.JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @ApiOperation({
    summary: '[Admin] List seller applications by status',
    description: 'Admin only.',
  })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: ['pending', 'approved', 'rejected'],
    default: 'pending',
  })
  @ApiWrappedResponse(SellerApplicationAdminResponseDto, { isArray: true })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden resource' })
  applications(@Query('status') status?: 'pending' | 'approved' | 'rejected') {
    return this.sellers.findAll(status);
  }

  @Patch('applications/:id/approve')
  @ApiBearerAuth()
  @UseGuards(jwtAuthGuard.JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @ApiOperation({
    summary: '[Admin] Approve a seller application',
    description: 'Admin only.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'Application ID' })
  @ApiWrappedResponse(SellerApplicationStatusResponseDto)
  @ApiResponse({ status: 400, description: 'Validation failed (uuid is expected)' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden resource' })
  @ApiResponse({ status: 404, description: 'Not Found' })
  approve(@Param('id', ParseUUIDPipe) id: string) {
    return this.sellers.approve(id);
  }

  @Patch('applications/:id/reject')
  @HttpCode(204)
  @ApiBearerAuth()
  @UseGuards(jwtAuthGuard.JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @ApiOperation({
    summary: '[Admin] Reject a seller application',
    description: 'Admin only.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'Application ID' })
  @ApiResponse({ status: 204, description: 'Application rejected' })
  @ApiResponse({ status: 400, description: 'Validation failed (uuid is expected)' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden resource' })
  @ApiResponse({ status: 404, description: 'Not Found' })
  reject(@Param('id', ParseUUIDPipe) id: string) {
    return this.sellers.reject(id);
  }

  @Get(':id')
  @ApiOperation({
    summary: '[Public] Get public store details and product preview',
    description: 'Public.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'Store ID' })
  @ApiWrappedResponse(SellerDetailResponseDto)
  @ApiResponse({ status: 400, description: 'Validation failed (uuid is expected)' })
  @ApiResponse({ status: 404, description: 'Store not found' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.sellers.findOne(id);
  }
}
