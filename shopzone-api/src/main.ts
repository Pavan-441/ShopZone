import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { json, urlencoded } from 'express';
import { AppModule } from './app.module';
import { GlobalHttpExceptionFilter } from './common/filters/http-exception.filter';
import {
  assertBootConfig,
  securityHeadersMiddleware,
} from './common/security/boot-security';

(BigInt.prototype as unknown as { toJSON: () => number }).toJSON = function () {
  return Number(this);
};

async function bootstrap() {
  assertBootConfig(process.env);

  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const config = app.get(ConfigService);

  app.disable('x-powered-by');
  app.set('trust proxy', Number(config.get<string>('TRUST_PROXY_HOPS', '0')));
  app.use(securityHeadersMiddleware);
  // Razorpay signs the exact bytes of a webhook, so keep them for that one route (re-serialised JSON may differ).
  app.use(
    json({
      limit: '5mb',
      verify: (req, _res, buf) => {
        if (req.url?.startsWith('/payments/razorpay-webhook')) {
          Object.defineProperty(req, 'rawBody', { value: buf, enumerable: false });
        }
      },
    }),
  );
  app.use(urlencoded({ extended: true, limit: '5mb' }));

  const origins = config
    .get<string>('FRONTEND_ORIGIN', 'http://localhost:5173,http://localhost:5174,http://localhost:4200')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.enableCors({
    origin: (origin, callback) => {
      if (!origin || origins.includes(origin) || /^https?:\/\/[a-z0-9-]+\.localhost:(5173|5174|4200)$/i.test(origin)) {
        callback(null, true);
      } else {
        callback(new Error(`CORS blocked for origin: ${origin}`));
      }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-User-Id', 'X-User-Role', 'x-store-id', 'X-Store-Id'],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
    }),
  );

  app.useGlobalFilters(new GlobalHttpExceptionFilter());
  app.enableShutdownHooks();

  const port = Number(config.get<string>('PORT', '8080'));
  await app.listen(port);
}
void bootstrap();
