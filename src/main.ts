import { ClassSerializerInterceptor, ValidationPipe } from '@nestjs/common';
import { NestFactory, Reflector } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NextFunction, Request, Response } from 'express';
import { timingSafeEqual } from 'node:crypto';
import express from 'express';
import { AppModule, ObserveInstrument } from './app.module.js';
import config from './config/keys.js';
import { TransformInterceptor } from './utils/transform.interceptor.js';

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function assertRequiredEnv() {
  const required = [
    'JWT_SECRET',
    'DATABASE_URL',
    'BACHS_API_BASE_URL',
    'BACHS_SECRET_KEY',
    'BACHS_WEBHOOK_SECRET',
    'SHIPBUBBLE_API_BASE_URL',
    'SHIPBUBBLE_API_KEY',
  ];
  const missing = required.filter((k) => !process.env[k]);
  if (missing.length) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }
}

async function bootstrap() {
  assertRequiredEnv();
  const app = await NestFactory.create(AppModule, {
    instrument: ObserveInstrument,
    bodyParser: false,
  });

  // Preserve raw body for webhook signature verification.
  app.use(express.json({
    limit: '2mb',
    verify: (req: any, _res, buf) => { req.rawBody = Buffer.from(buf); },
  }));
  app.use(express.urlencoded({
    extended: true,
    limit: '2mb',
    verify: (req: any, _res, buf) => { if (!req.rawBody) req.rawBody = Buffer.from(buf); },
  }));

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalInterceptors(
    new TransformInterceptor(),
    new ClassSerializerInterceptor(app.get(Reflector)),
  );
  app.setGlobalPrefix('api');
  app.enableCors({
    origin: ['https://gadgetry-chi.vercel.app', 'http://localhost:3000'],
    credentials: true,
  });

  if (config.swaggerEnabled) {
    const swaggerUser = config.swaggerUser;
    const swaggerPassword = config.swaggerPassword;

    if (swaggerUser && swaggerPassword) {
      app.use(
        ['/docs', '/docs-json'],
        (req: Request, res: Response, next: NextFunction) => {
          const auth = req.headers.authorization;
          if (auth?.startsWith('Basic ')) {
            const decoded = Buffer.from(auth.slice(6), 'base64').toString(
              'utf8',
            );
            const sep = decoded.indexOf(':');
            if (sep !== -1) {
              const user = decoded.slice(0, sep);
              const pass = decoded.slice(sep + 1);
              if (
                safeEqual(user, swaggerUser) &&
                safeEqual(pass, swaggerPassword)
              ) {
                return next();
              }
            }
          }
          res.setHeader('WWW-Authenticate', 'Basic realm="Swagger Docs"');
          return res.status(401).send('Authentication required');
        },
      );
    }

    const docBuilder = new DocumentBuilder()
      .setTitle('Gadgetry API')
      .setVersion('1.0')
      .setDescription(
        'REST API for Gadgetry marketplace (auth, products, categories, reviews, sellers, cart, orders, payments, shipments, returns, payouts, notifications).',
      )
      .addBearerAuth()
      .addTag('Auth')
      .addTag('Users')
      .addTag('Addresses')
      .addTag('Products')
      .addTag('Categories')
      .addTag('Reviews')
      .addTag('Sellers')
      .addTag('Seller reviews')
      .addTag('Cart')
      .addTag('Orders')
      .addTag('Shipments')
      .addTag('Returns')
      .addTag('Payouts')
      .addTag('Webhooks')
      .addTag('Events')
      .addTag('Notifications')
      .addTag('Health');

    if (config.publicUrl) {
      docBuilder.addServer(config.publicUrl.replace(/\/+$/, ''));
    }

    const document = SwaggerModule.createDocument(app, docBuilder.build());
    SwaggerModule.setup('docs', app, document, {
      jsonDocumentUrl: 'docs-json',
      swaggerOptions: {
        persistAuthorization: true,
        tagsSorter: 'alpha',
        operationsSorter: 'alpha',
      },
    });
  }

  await app.listen(config.port || 3000, '0.0.0.0');
}
await bootstrap();
