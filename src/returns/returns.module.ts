import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ReturnRequest } from './entities/return-request.entity.js';
import { ReturnsService } from './returns.service.js';
import { ReturnPolicyService } from './return-policy.service.js';
import { ReturnsController } from './returns.controller.js';
import { Order } from '../orders/entities/order.entity.js';
import { OrderItem } from '../orders/entities/order-item.entity.js';
import { Shipment } from '../shipments/entities/shipment.entity.js';
import { LedgerEntry } from '../ledger/entities/ledger-entry.entity.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { ShipmentsModule } from '../shipments/shipments.module.js';
import { LedgerModule } from '../ledger/ledger.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { Payment } from '../payments/entities/payment.entity.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([ReturnRequest, Order, OrderItem, Shipment, LedgerEntry, Payment]),
    PaymentsModule,
    ShipmentsModule,
    LedgerModule,
    AuthModule,
  ],
  controllers: [ReturnsController],
  providers: [ReturnsService, ReturnPolicyService],
  exports: [ReturnsService, ReturnPolicyService],
})
export class ReturnsModule {}
