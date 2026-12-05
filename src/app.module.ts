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
export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: config.dbHost,
      port: Number(config.dbPort) || 5432,
      username: config.dbUsername,
      password: config.dbPassword,
      database: config.dbName,
      ssl: {
        rejectUnauthorized: false,
      },
      autoLoadEntities: true,
      synchronize: true,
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
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}
