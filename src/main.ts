import { ClassSerializerInterceptor, ValidationPipe } from '@nestjs/common';
import { NestFactory, Reflector } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NextFunction, Request, Response } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { AppModule, ObserveInstrument } from './app.module.js';
import config from './config/keys.js';
import { TransformInterceptor } from './utils/transform.interceptor.js';

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    instrument: ObserveInstrument,
  });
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
        'REST API for Gadgetry marketplace (auth, products, categories, reviews, sellers, cart, events, notifications).',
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
