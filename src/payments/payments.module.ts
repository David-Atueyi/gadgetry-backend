import { Module } from '@nestjs/common';
import { BachsService } from './bachs.service.js';
import { BachsFeeService } from './bachs-fee.service.js';
import { RefundsService } from './refunds.service.js';
import { Payment } from './entities/payment.entity.js';
import { TypeOrmModule } from '@nestjs/typeorm';

@Module({
  imports: [TypeOrmModule.forFeature([Payment])],
  providers: [BachsService, BachsFeeService, RefundsService],
  exports: [BachsService, BachsFeeService, RefundsService],
})
export class PaymentsModule {}
