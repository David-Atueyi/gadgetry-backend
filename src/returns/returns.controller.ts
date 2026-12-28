import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guard/jwt-auth.guard.js';
import type { AuthUser } from '../auth/interfaces/auth-user.interface.js';
import { Roles, RolesGuard } from '../auth/guard/roles.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { ReturnsService } from './returns.service.js';
import { ReturnStatus } from './enums/return.enum.js';
import { CreateReturnDto } from './dto/create-return.dto.js';
import { SellerDecisionDto } from './dto/seller-decision.dto.js';
import { AdminDecisionDto } from './dto/admin-decision.dto.js';
import { AdminInspectDto } from './dto/admin-inspect.dto.js';
import { AppealDto } from './dto/appeal.dto.js';

@ApiTags('Returns')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class ReturnsController {
  constructor(private readonly returns: ReturnsService) {}

  @Post('returns')
  @Roles('customer')
  @ApiOperation({ summary: '[Customer] Request a return', description: 'Validates return policy, photos and delivery state; low-value seller-fault returns go to the seller for a 24h decision.' })
  @ApiResponse({ status: 201, description: 'Return request created' })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateReturnDto) {
    return this.returns.createReturn(user, dto as any);
  }

  @Get('returns')
  @Roles('customer')
  @ApiOperation({ summary: '[Customer] List my returns' })
  mine(@CurrentUser() user: AuthUser) { return this.returns.listForBuyer(user.id); }

  @Get('returns/:id')
  @Roles('customer', 'seller', 'admin')
  @ApiOperation({ summary: '[Owner/Admin] Get return details' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.returns.getById(user, id); }

  @Post('returns/:id/appeal')
  @Roles('customer')
  @ApiOperation({ summary: '[Customer] Appeal a rejected return once', description: 'Allows exactly one appeal; an admin then makes the final decision.' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 201, description: 'Appeal submitted for final admin decision' })
  @ApiResponse({ status: 400, description: 'Return is not rejected or already appealed' })
  appeal(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AppealDto) {
    return this.returns.appeal(user, id, dto.note);
  }

  @Get('sellers/me/returns')
  @Roles('seller')
  @ApiOperation({ summary: '[Seller] List returns for my orders' })
  sellerMine(@CurrentUser() user: AuthUser) { return this.returns.listForSeller(user.id); }

  @Post('sellers/me/returns/:id/decision')
  @Roles('seller')
  @ApiOperation({ summary: '[Seller] Decide whether to receive low-value return item', description: 'wantItemBack=true arranges a return shipment; false issues a refund-only decision.' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  sellerDecision(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SellerDecisionDto) {
    return this.returns.sellerDecision(user, id, dto.wantItemBack);
  }

  @Get('admin/returns')
  @Roles('admin')
  @ApiOperation({ summary: '[Admin] List return requests' })
  @ApiQuery({ name: 'status', enum: ReturnStatus, required: false })
  adminList(@Query('status') status?: ReturnStatus) { return this.returns.listForAdmin(status); }

  @Post('admin/returns/:id/decision')
  @Roles('admin')
  @ApiOperation({ summary: '[Admin] Approve or reject return' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  adminDecision(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AdminDecisionDto) {
    return this.returns.adminDecision(user, id, dto.action, dto.note);
  }

  @Post('admin/returns/:id/appeal-decision')
  @Roles('admin')
  @ApiOperation({ summary: '[Admin] Final decision on a buyer appeal' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Appeal finally decided' })
  @ApiResponse({ status: 400, description: 'Return is not awaiting a final appeal decision' })
  adminAppealDecision(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AdminDecisionDto) {
    return this.returns.adminAppealDecision(user, id, dto.action, dto.note);
  }

  @Post('admin/returns/:id/inspect')
  @Roles('admin')
  @ApiOperation({ summary: '[Admin] Inspect received return and issue refund/reject' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  adminInspect(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AdminInspectDto) {
    return this.returns.adminInspect(user, id, dto.conditionOk, dto.notes);
  }
}
