import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Gắn Winston làm logger mặc định của NestJS
  app.useLogger(app.get(WINSTON_MODULE_NEST_PROVIDER));

  const port = process.env.WORKER_PORT ?? 3001;
  await app.listen(port);

  console.log(`🚀 NestJS Worker is running on: http://localhost:${port}`);
}
bootstrap().catch((err) => {
  console.error(err);
  process.exit(1);
});
