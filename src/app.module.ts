import { Module } from '@nestjs/common';
import { createObserveModule } from '@nestjs/observe';
import config from './config/keys.js';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProductsModule } from './products/products.module.js';
import { CategoryModule } from './category/category.module.js';
import { ReviewModule } from './review/review.module.js';
import { UsersModule } from './users/users.module.js';
import { AuthModule } from './auth/auth.module.js';
import { EventsModule } from './events/events.module.js';
import { SellersModule } from './sellers/sellers.module.js';
import { CartModule } from './cart/cart.module.js';
import { AddressesModule } from './addresses/addresses.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { ScheduleModule } from '@nestjs/schedule';
export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'postgres',
      url: config.databaseUrl,
      ssl: config.databaseUrl?.includes('sslmode=disable')
        ? false
        : {
            rejectUnauthorized: false,
          },
      autoLoadEntities: true,
      synchronize: config.dbSync,
    }),
    ScheduleModule.forRoot(),
    ObserveModule.forRoot({
      appKey: config.appKey,
      appSecret: config.appSecret,
      serviceId: 'gadgetry-backend',
    }),
    ProductsModule,
    CategoryModule,
    ReviewModule,
    UsersModule,
    AuthModule,
    EventsModule,
    SellersModule,
    CartModule,
    AddressesModule,
    NotificationsModule,
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}
