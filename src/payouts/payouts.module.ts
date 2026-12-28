import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Payout } from './entities/payout.entity.js';
import { SellerBankAccount } from './entities/seller-bank-account.entity.js';
import { LedgerEntry } from '../ledger/entities/ledger-entry.entity.js';
import { PayoutsService } from './payouts.service.js';
import { PayoutsController } from './payouts.controller.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { User } from '../users/entities/user.entity.js';
import { SellerApplication } from '../sellers/entities/seller.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([Payout, SellerBankAccount, LedgerEntry, User, SellerApplication]), PaymentsModule, AuthModule],
  controllers: [PayoutsController],
  providers: [PayoutsService],
  exports: [PayoutsService],
})
export class PayoutsModule {}
