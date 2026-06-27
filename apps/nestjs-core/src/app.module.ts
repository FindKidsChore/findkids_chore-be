import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './config/env.config';
import { AppController } from './app.controller';
import { AppService } from './app.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true, // Biến env sẽ dùng được ở mọi Module
      validate: validateEnv, // Ép Zod kiểm duyệt
    }),
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
