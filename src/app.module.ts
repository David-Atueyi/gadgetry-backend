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
export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'postgres',
      url: process.env.DATABASE_URL,
      ssl: process.env.DATABASE_URL?.includes('sslmode=disable')
        ? false
        : {
            rejectUnauthorized: false,
          },
      autoLoadEntities: true,
      synchronize: process.env.DB_SYNC === 'true',
    }),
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
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}
