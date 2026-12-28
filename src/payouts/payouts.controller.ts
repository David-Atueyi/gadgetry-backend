import { Body, Controller, DefaultValuePipe, Get, Param, ParseIntPipe, ParseUUIDPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guard/jwt-auth.guard.js';
import type { AuthUser } from '../auth/interfaces/auth-user.interface.js';
import { Roles, RolesGuard } from '../auth/guard/roles.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { ApiPaginatedResponse, ApiWrappedResponse } from '../utils/swagger-response.decorator.js';
import { PayoutsService } from './payouts.service.js';
import { BankAccountDto } from './dto/bank-account.dto.js';
import { RunPayoutDto } from './dto/run-payout.dto.js';
import { AdjustmentDto } from './dto/adjustment.dto.js';
import { ResolveFrozenLedgerDto } from './dto/resolve-frozen-ledger.dto.js';
import {
  BankAccountResponseDto,
  LedgerEntryResponseDto,
  PayoutActionSkippedResponseDto,
  PayoutResponseDto,
  PayoutRunResponseDto,
  SellerBalanceResponseDto,
} from './dto/responses/payout-response.dto.js';

@ApiTags('Payouts')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class PayoutsController {
  constructor(private readonly payouts: PayoutsService) {}

  @Get('sellers/me/balance')
  @Roles('seller')
  @ApiOperation({ summary: '[Seller] Get balance (held/available) and next payout date' })
  @ApiWrappedResponse(SellerBalanceResponseDto, { description: 'Seller balance summary' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden (seller only)' })
  balance(@CurrentUser() user: AuthUser) { return this.payouts.getBalance(user.id); }

  @Get('sellers/me/payouts')
  @Roles('seller')
  @ApiOperation({ summary: '[Seller] List my payouts' })
  @ApiWrappedResponse(PayoutResponseDto, { isArray: true, description: 'Seller payouts' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden (seller only)' })
  mine(@CurrentUser() user: AuthUser) { return this.payouts.listPayouts(user.id); }

  @Get('sellers/me/ledger')
  @Roles('seller')
  @ApiOperation({ summary: '[Seller] List my ledger entries' })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 20, description: 'Max 100' })
  @ApiPaginatedResponse(LedgerEntryResponseDto, { description: 'Paginated seller ledger entries' })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden (seller only)' })
  ledger(
    @CurrentUser() user: AuthUser,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
  ) { return this.payouts.getLedger(user.id, page, Math.min(limit, 100)); }

  @Put('sellers/me/bank-account')
  @Roles('seller')
  @ApiOperation({ summary: '[Seller] Set/verify bank account for payouts' })
  @ApiWrappedResponse(BankAccountResponseDto, { description: 'Saved verified bank account' })
  @ApiResponse({ status: 400, description: 'Validation failed, bank resolution mismatch, seller not ready, or destination pending approval' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden (seller only)' })
  @ApiResponse({ status: 404, description: 'Seller not found' })
  upsertBank(@CurrentUser() user: AuthUser, @Body() dto: BankAccountDto) {
    return this.payouts.upsertBankAccount(user.id, dto);
  }

  @Get('admin/payouts')
  @Roles('admin')
  @ApiOperation({ summary: '[Admin] List all payouts' })
  @ApiWrappedResponse(PayoutResponseDto, { isArray: true, description: 'All payouts' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden (admin only)' })
  adminList() { return this.payouts.listAllPayouts(); }

  @Post('admin/payouts/run-weekly')
  @Roles('admin')
  @ApiOperation({ summary: '[Admin] Trigger weekly payout run (idempotent, guarded)' })
  @ApiWrappedResponse(PayoutRunResponseDto, { description: 'Weekly payout run result (or skipped result)' })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden (admin only)' })
  runWeekly(@Body() dto: RunPayoutDto) {
    const weekStart = dto.weekStart ? new Date(dto.weekStart) : undefined;
    return this.payouts.runWeekly(new Date(), weekStart);
  }

  @Post('admin/payouts/:id/retry')
  @Roles('admin')
  @ApiOperation({ summary: '[Admin] Retry a failed payout' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Payout ID' })
  @ApiWrappedResponse(PayoutActionSkippedResponseDto, { description: 'Retry outcome (or skipped result)' })
  @ApiResponse({ status: 400, description: 'Validation failed (uuid expected)' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden (admin only)' })
  @ApiResponse({ status: 404, description: 'Payout not found' })
  retry(@Param('id', ParseUUIDPipe) id: string) { return this.payouts.retryFailed(id); }

  @Post('admin/ledger/adjustments')
  @Roles('admin')
  @ApiOperation({ summary: '[Admin] Create manual ledger adjustment (requires reason)' })
  @ApiWrappedResponse(LedgerEntryResponseDto, { status: 201, description: 'Ledger adjustment created' })
  @ApiResponse({ status: 400, description: 'Validation failed or invalid amount/reason' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden (admin only)' })
  adjust(@CurrentUser() user: AuthUser, @Body() dto: AdjustmentDto) {
    return this.payouts.createAdjustment(user.id, dto);
  }

  @Post('admin/ledger/:id/resolve')
  @Roles('admin')
  @ApiOperation({ summary: '[Admin] Unfreeze or void a frozen ledger entry (requires note)' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Ledger entry ID' })
  @ApiWrappedResponse(LedgerEntryResponseDto, { description: 'Resolved ledger entry' })
  @ApiResponse({ status: 400, description: 'Validation failed or entry is not frozen' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden (admin only)' })
  @ApiResponse({ status: 404, description: 'Ledger entry not found' })
  resolveFrozen(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ResolveFrozenLedgerDto) {
    return this.payouts.resolveFrozenLedgerEntry(user.id, id, dto.action, dto.note);
  }
}
