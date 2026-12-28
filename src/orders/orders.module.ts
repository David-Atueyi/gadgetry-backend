import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Order } from './entities/order.entity.js';
import { OrderItem } from './entities/order-item.entity.js';
import { OrdersService } from './orders.service.js';
import { OrdersController } from './orders.controller.js';
import { Address } from '../addresses/entities/address.entity.js';
import { CartItem } from '../cart/entities/cart.entity.js';
import { Product } from '../products/entities/product.entity.js';
import { User } from '../users/entities/user.entity.js';
import { Payment } from '../payments/entities/payment.entity.js';
import { Shipment } from '../shipments/entities/shipment.entity.js';
import { ReturnsModule } from '../returns/returns.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { ShipmentsModule } from '../shipments/shipments.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { EscrowService } from './escrow.service.js';
import { MarketplaceJobsService } from './marketplace-jobs.service.js';
import { PayoutsModule } from '../payouts/payouts.module.js';
import { LedgerModule } from '../ledger/ledger.module.js';
import { WebhooksController } from './webhooks.controller.js';
import { WebhooksService } from './webhooks.service.js';
import { WebhookEvent } from './entities/webhook-event.entity.js';
import { ReturnRequest } from '../returns/entities/return-request.entity.js';
import { LedgerEntry } from '../ledger/entities/ledger-entry.entity.js';
import { Payout } from '../payouts/entities/payout.entity.js';
import { SellerApplication } from '../sellers/entities/seller.entity.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Order, OrderItem, Payment, Address, CartItem, Product, User, Shipment, WebhookEvent, ReturnRequest, LedgerEntry, SellerApplication, Payout]),
    ReturnsModule,
    PaymentsModule,
    ShipmentsModule,
    AuthModule,
    LedgerModule,
    PayoutsModule,
  ],
  controllers: [OrdersController, WebhooksController],
  providers: [OrdersService, EscrowService, MarketplaceJobsService, WebhooksService],
  exports: [OrdersService, EscrowService],
})
export class OrdersModule {}
