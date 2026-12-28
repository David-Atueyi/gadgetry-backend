import { Body, Controller, DefaultValuePipe, Get, Param, ParseIntPipe, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiExtraModels, ApiOperation, ApiParam, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guard/jwt-auth.guard.js';
import type { AuthUser } from '../auth/interfaces/auth-user.interface.js';
import { Roles, RolesGuard } from '../auth/guard/roles.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { ApiPaginatedResponse, ApiWrappedResponse } from '../utils/swagger-response.decorator.js';
import { OrdersService } from './orders.service.js';
import { CheckoutDto } from './dto/checkout.dto.js';
import { CancelOrderDto } from './dto/cancel-order.dto.js';
import { CancelInTransitDto } from './dto/cancel-in-transit.dto.js';
import { DeliveryFailedDto } from './dto/delivery-failed.dto.js';
import { CourierClaimDto } from './dto/courier-claim.dto.js';
import { OrderStatus } from './enums/order-status.enum.js';
import {
  CancelInTransitResponseDto,
  CancelOrderResponseDto,
  CheckoutResponseDto,
  CourierClaimResponseDto,
  DeliveryFailedResponseDto,
  OrderResponseDto,
  RetryRefundSkippedResponseDto,
} from './dto/responses/order-response.dto.js';

@ApiTags('Orders')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiExtraModels(RetryRefundSkippedResponseDto)
@Controller()
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Post('orders/checkout')
  @Roles('customer')
  @ApiOperation({ summary: '[Customer] Checkout cart into seller-split orders and create payment' })
  @ApiWrappedResponse(CheckoutResponseDto, { status: 201, description: 'Checkout sessions created (per-seller orders)' })
  @ApiResponse({ status: 400, description: 'Validation failed or cart is empty' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden (customer role required) or cannot buy own product' })
  @ApiResponse({ status: 404, description: 'Address or product not found' })
  @ApiResponse({ status: 409, description: 'Price/stock changed, seller pickup unavailable, or shipping quote invalid' })
  checkout(@CurrentUser() user: AuthUser, @Body() dto: CheckoutDto) {
    return this.orders.checkout(user, dto);
  }

  @Post('orders/:id/cancel')
  @Roles('customer', 'admin')
  @ApiOperation({
    summary: '[Customer/Admin] Cancel an order before pickup',
    description: 'Allowed only while the scheduled Shipbubble shipment is still cancellable. Cancels the shipment, initiates a full refund and restocks items. After pickup, cancellation is rejected; use the return flow.',
  })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiWrappedResponse(CancelOrderResponseDto, { description: 'Order cancelled' })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden (not owner/admin)' })
  @ApiResponse({ status: 404, description: 'Order not found' })
  @ApiResponse({ status: 409, description: 'Order/shipment not cancellable (already cancelled/refunded/picked up/processed)' })
  cancel(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelOrderDto) {
    return this.orders.cancelOrder(user, id, dto.reason);
  }

  @Post('admin/orders/:id/cancel-in-transit')
  @Roles('admin')
  @ApiOperation({
    summary: '[Admin] Cancel an in-transit order with return-to-sender handling',
    description: 'Attempts return-to-sender handling for an in-transit order, charges the return fee to the responsible party with ledger deductions when a return label was created, and initiates the buyer refund.',
  })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiWrappedResponse(CancelInTransitResponseDto, { description: 'In-transit cancellation processed' })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden (admin only)' })
  @ApiResponse({ status: 404, description: 'Order not found' })
  @ApiResponse({ status: 409, description: 'Order not eligible for in-transit cancellation' })
  cancelInTransit(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelInTransitDto) {
    return this.orders.cancelInTransit(user, id, dto);
  }

  @Post('admin/orders/:id/delivery-failed')
  @Roles('admin')
  @ApiOperation({
    summary: '[Admin] Mark an order as delivery failed',
    description: 'Admin action for failed delivery / return-to-sender (ShipBubble has no delivery_failed status). Notifies buyer and seller with order.delivery_failed outside the transaction.',
  })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiWrappedResponse(DeliveryFailedResponseDto, { description: 'Order marked delivery failed' })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden (admin only)' })
  @ApiResponse({ status: 404, description: 'Order not found' })
  @ApiResponse({ status: 409, description: 'Order already cancelled/refunded or not in deliverable state' })
  markDeliveryFailed(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DeliveryFailedDto) {
    return this.orders.markDeliveryFailed(user, id, dto.reason);
  }

  @Post('admin/shipments/:id/claim')
  @Roles('admin')
  @ApiOperation({
    summary: '[Admin] Open a courier claim and refund the buyer',
    description: 'Records claim reference/status, initiates an immediate buyer refund, posts a platform ledger adjustment and notifies admins via claim.opened.',
  })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Shipment ID' })
  @ApiWrappedResponse(CourierClaimResponseDto, { description: 'Courier claim opened' })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden (admin only)' })
  @ApiResponse({ status: 404, description: 'Shipment not found' })
  openClaim(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CourierClaimDto) {
    return this.orders.openCourierClaim(user, id, dto);
  }

  @Post('admin/orders/:id/retry-refund')
  @Roles('admin')
  @ApiOperation({ summary: '[Admin] Retry a failed Bachs refund for an order' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Refund retry outcome (provider refund response or skipped result)' })
  @ApiResponse({ status: 400, description: 'No Bachs charge on this order or validation failed' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden (admin only)' })
  @ApiResponse({ status: 404, description: 'Order/payment not found' })
  retryRefund(@Param('id', ParseUUIDPipe) id: string) {
    return this.orders.retryRefund(id);
  }

  @Get('orders')
  @Roles('customer')
  @ApiOperation({ summary: '[Customer] List my orders' })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 20, description: 'Max 100' })
  @ApiPaginatedResponse(OrderResponseDto, { description: 'Paginated buyer orders' })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden (customer only)' })
  listMine(
    @CurrentUser() user: AuthUser,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
  ) {
    return this.orders.listForBuyer(user.id, page, Math.min(limit, 100));
  }

  @Get('orders/:id')
  @Roles('customer', 'seller', 'admin')
  @ApiOperation({ summary: '[Owner/Admin] Get order details' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiWrappedResponse(OrderResponseDto, { description: 'Order details' })
  @ApiResponse({ status: 400, description: 'Validation failed (uuid expected)' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden (not owner/seller/admin)' })
  @ApiResponse({ status: 404, description: 'Order not found' })
  getOne(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.getByIdForUser(id, user);
  }

  @Get('sellers/me/orders')
  @Roles('seller')
  @ApiOperation({ summary: '[Seller] List my seller orders' })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 20, description: 'Max 100' })
  @ApiPaginatedResponse(OrderResponseDto, { description: 'Paginated seller orders' })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden (seller only)' })
  listSeller(
    @CurrentUser() user: AuthUser,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
  ) {
    return this.orders.listForSeller(user.id, page, Math.min(limit, 100));
  }

  @Get('admin/orders')
  @Roles('admin')
  @ApiOperation({ summary: '[Admin] List orders' })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 20, description: 'Max 100' })
  @ApiQuery({ name: 'status', required: false, enum: OrderStatus })
  @ApiPaginatedResponse(OrderResponseDto, { description: 'Paginated admin order list' })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden (admin only)' })
  listAdmin(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
    @Query('status') status?: OrderStatus,
  ) {
    return this.orders.listForAdmin(page, Math.min(limit, 100), status);
  }
}
