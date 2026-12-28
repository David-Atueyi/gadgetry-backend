import { Body, Controller, DefaultValuePipe, Get, Param, ParseIntPipe, ParseUUIDPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guard/jwt-auth.guard.js';
import type { AuthUser } from '../auth/interfaces/auth-user.interface.js';
import { Roles, RolesGuard } from '../auth/guard/roles.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { PayoutsService } from './payouts.service.js';
import { BankAccountDto } from './dto/bank-account.dto.js';
import { RunPayoutDto } from './dto/run-payout.dto.js';
import { AdjustmentDto } from './dto/adjustment.dto.js';
import { ResolveFrozenLedgerDto } from './dto/resolve-frozen-ledger.dto.js';

@ApiTags('Payouts')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class PayoutsController {
  constructor(private readonly payouts: PayoutsService) {}

  @Get('sellers/me/balance')
  @Roles('seller')
  @ApiOperation({ summary: '[Seller] Get balance (held/available) and next payout date' })
  balance(@CurrentUser() user: AuthUser) { return this.payouts.getBalance(user.id); }

  @Get('sellers/me/payouts')
  @Roles('seller')
  @ApiOperation({ summary: '[Seller] List my payouts' })
  mine(@CurrentUser() user: AuthUser) { return this.payouts.listPayouts(user.id); }

  @Get('sellers/me/ledger')
  @Roles('seller')
  @ApiOperation({ summary: '[Seller] List my ledger entries' })
  ledger(
    @CurrentUser() user: AuthUser,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
  ) { return this.payouts.getLedger(user.id, page, Math.min(limit, 100)); }

  @Put('sellers/me/bank-account')
  @Roles('seller')
  @ApiOperation({ summary: '[Seller] Set/verify bank account for payouts' })
  upsertBank(@CurrentUser() user: AuthUser, @Body() dto: BankAccountDto) {
    return this.payouts.upsertBankAccount(user.id, dto);
  }

  @Get('admin/payouts')
  @Roles('admin')
  @ApiOperation({ summary: '[Admin] List all payouts' })
  adminList() { return this.payouts.listAllPayouts(); }

  @Post('admin/payouts/run-weekly')
  @Roles('admin')
  @ApiOperation({ summary: '[Admin] Trigger weekly payout run (idempotent, guarded)' })
  runWeekly(@Body() dto: RunPayoutDto) {
    const weekStart = dto.weekStart ? new Date(dto.weekStart) : undefined;
    return this.payouts.runWeekly(new Date(), weekStart);
  }

  @Post('admin/payouts/:id/retry')
  @Roles('admin')
  @ApiOperation({ summary: '[Admin] Retry a failed payout' })
  retry(@Param('id', ParseUUIDPipe) id: string) { return this.payouts.retryFailed(id); }

  @Post('admin/ledger/adjustments')
  @Roles('admin')
  @ApiOperation({ summary: '[Admin] Create manual ledger adjustment (requires reason)' })
  adjust(@CurrentUser() user: AuthUser, @Body() dto: AdjustmentDto) {
    return this.payouts.createAdjustment(user.id, dto);
  }

  @Post('admin/ledger/:id/resolve')
  @Roles('admin')
  @ApiOperation({ summary: '[Admin] Unfreeze or void a frozen ledger entry (requires note)' })
  resolveFrozen(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ResolveFrozenLedgerDto) {
    return this.payouts.resolveFrozenLedgerEntry(user.id, id, dto.action, dto.note);
  }
}
