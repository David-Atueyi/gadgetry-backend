import { Body, Controller, Get, Param, ParseIntPipe, ParseUUIDPipe, Post, Query, UseGuards, DefaultValuePipe } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guard/jwt-auth.guard.js';
import type { AuthUser } from '../auth/interfaces/auth-user.interface.js';
import { Roles, RolesGuard } from '../auth/guard/roles.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { OrdersService } from './orders.service.js';
import { CheckoutDto } from './dto/checkout.dto.js';
import { CancelOrderDto } from './dto/cancel-order.dto.js';
import { CancelInTransitDto } from './dto/cancel-in-transit.dto.js';
import { DeliveryFailedDto } from './dto/delivery-failed.dto.js';
import { CourierClaimDto } from './dto/courier-claim.dto.js';

@ApiTags('Orders')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Post('orders/checkout')
  @Roles('customer')
  @ApiOperation({ summary: '[Customer] Checkout cart into seller-split orders and create payment' })
  @ApiResponse({ status: 201, description: 'Payment created' })
  checkout(@CurrentUser() user: AuthUser, @Body() dto: CheckoutDto) {
    return this.orders.checkout(user, dto);
  }

  @Post('orders/:id/cancel')
  @Roles('customer', 'admin')
  @ApiOperation({
    summary: '[Customer/Admin] Cancel an order before pickup',
    description: 'Allowed only while the scheduled Shipbubble shipment is still cancellable. Cancels the shipment, initiates a full refund and restocks items. After pickup, cancellation is rejected; use the return flow.',
  })
  @ApiResponse({ status: 200, description: 'Order cancelled' })
  @ApiResponse({ status: 409, description: 'Shipment already picked up/processed or non-cancellable' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  cancel(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelOrderDto) {
    return this.orders.cancelOrder(user, id, dto.reason);
  }

  @Post('admin/orders/:id/cancel-in-transit')
  @Roles('admin')
  @ApiOperation({
    summary: '[Admin] Cancel an in-transit order with return-to-sender handling',
    description: 'Fetches return rates, records return-to-sender handling, charges the return fee to the responsible party with ledger deductions and initiates the buyer refund.',
  })
  @ApiResponse({ status: 200, description: 'In-transit cancellation processed' })
  @ApiResponse({ status: 409, description: 'Order not eligible or return rates unavailable' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  cancelInTransit(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelInTransitDto) {
    return this.orders.cancelInTransit(user, id, dto);
  }

  @Post('admin/orders/:id/delivery-failed')
  @Roles('admin')
  @ApiOperation({
    summary: '[Admin] Mark an order as delivery failed',
    description: 'Admin action for failed delivery / return-to-sender (ShipBubble has no delivery_failed status). Notifies buyer and seller with order.delivery_failed outside the transaction.',
  })
  @ApiResponse({ status: 200, description: 'Order marked delivery failed' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  markDeliveryFailed(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DeliveryFailedDto) {
    return this.orders.markDeliveryFailed(user, id, dto.reason);
  }

  @Post('admin/shipments/:id/claim')
  @Roles('admin')
  @ApiOperation({
    summary: '[Admin] Open a courier claim and refund the buyer',
    description: 'Records claim reference/status, initiates an immediate buyer refund, posts a platform ledger adjustment and notifies admins via claim.opened.',
  })
  @ApiResponse({ status: 200, description: 'Courier claim opened' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  openClaim(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CourierClaimDto) {
    return this.orders.openCourierClaim(user, id, dto);
  }

  @Post('admin/orders/:id/retry-refund')
  @Roles('admin')
  @ApiOperation({ summary: '[Admin] Retry a failed Bachs refund for an order' })
  @ApiResponse({ status: 200, description: 'Refund retry outcome' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  retryRefund(@Param('id', ParseUUIDPipe) id: string) {
    return this.orders.retryRefund(id);
  }

  @Get('orders')
  @Roles('customer')
  @ApiOperation({ summary: '[Customer] List my orders' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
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
  getOne(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.getByIdForUser(id, user);
  }

  @Get('sellers/me/orders')
  @Roles('seller')
  @ApiOperation({ summary: '[Seller] List my seller orders' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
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
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'status', required: false, type: String })
  listAdmin(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
    @Query('status') status?: any,
  ) {
    return this.orders.listForAdmin(page, Math.min(limit, 100), status);
  }
}
