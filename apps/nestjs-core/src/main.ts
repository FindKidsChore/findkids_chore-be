import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { cleanupOpenApiDoc } from 'nestjs-zod';

import { RedisIoAdapter } from './shared/redis/redis-io.adapter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { rawBody: true });

  // Gắn Winston làm logger mặc định của NestJS
  app.useLogger(app.get(WINSTON_MODULE_NEST_PROVIDER));

  const configService = app.get(ConfigService);
  const port = configService.get<number>('PORT') || 3000;
  const localUrl = `http://localhost:${port}`;
  const productionUrl = 'https://api.finkidschore.site';
  const servers = [
    { url: localUrl, description: 'Local' },
    { url: productionUrl, description: 'Production' },
  ];
  if (configService.get<string>('NODE_ENV') === 'production') {
    servers.reverse();
  }

  // Allow Swagger's server selector to call either environment with bearer auth.
  app.enableCors({
    origin: [localUrl, productionUrl],
    exposedHeaders: ['x-token', 'Retry-After'],
  });

  const config = new DocumentBuilder()
    .setTitle('FindKids Chore API')
    .setDescription('The FindKids Chore API documentation')
    .setVersion('1.0')
    .addBearerAuth();
  for (const server of servers) {
    config.addServer(server.url, server.description);
  }
  const document = cleanupOpenApiDoc(
    SwaggerModule.createDocument(app, config.build()),
  );
  SwaggerModule.setup('api/docs', app, document);

  // Khởi tạo Redis Adapter cho Socket.io
  const redisHost = configService.get<string>('REDIS_HOST', 'localhost');
  const redisPort = configService.get<number>('REDIS_PORT', 6379);
  const redisIoAdapter = new RedisIoAdapter(app);
  await redisIoAdapter.connectToRedis(redisHost, redisPort);
  app.useWebSocketAdapter(redisIoAdapter);

  await app.listen(port);

  console.log(`🚀 Application is running on: http://localhost:${port}`);
  console.log(
    `📚 Swagger documentation is running on: http://localhost:${port}/api/docs`,
  );
}
bootstrap().catch((err) => {
  console.error(err);
  process.exit(1);
});
