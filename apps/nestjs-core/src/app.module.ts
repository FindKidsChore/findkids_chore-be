import { Module, NestModule, MiddlewareConsumer } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { ConfigModule } from '@nestjs/config';
import { WinstonModule } from 'nest-winston';
import { validateEnv } from './config/env.config';
import { winstonConfig } from './config/logger.config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { LoggerMiddleware } from './common/middleware/logger.middleware';
import { MongooseModule } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bullmq';
import { BullBoardModule } from '@bull-board/nestjs';
import { ExpressAdapter } from '@bull-board/express';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { AI_PROTO_PATH, AI_PACKAGE_NAME } from '@findkids/grpc-protos';
import { ConfigService } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { APP_FILTER } from '@nestjs/core';

import { PrismaModule } from './shared/prisma/prisma.module';
import { AuthModule } from './modules/auth/auth.module';
import { FamilyModule } from './modules/family/family.module';
import { ChoreModule } from './modules/chore/chore.module';
import { ShopModule } from './modules/shop/shop.module';
import { LedgerModule } from './modules/ledger/ledger.module';
import { SharedModule } from './shared/shared.module';
import { GamificationModule } from './modules/gamification/gamification.module';
import { HttpExceptionFilter } from './shared/filters/http-exception.filter';

@Module({
  imports: [
    EventEmitterModule.forRoot(),
    ScheduleModule.forRoot(),
    ConfigModule.forRoot({
      isGlobal: true, // Biến env sẽ dùng được ở mọi Module
      envFilePath: ['.env', '../../.env'],
      validate: validateEnv, // Ép Zod kiểm duyệt
    }),
    WinstonModule.forRoot(winstonConfig),

    // 1. Mongoose (MongoDB) Setup
    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        uri: configService.get<string>('MONGO_URI'),
      }),
      inject: [ConfigService],
    }),

    // 2. BullMQ (Redis) Setup
    BullModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        connection: {
          host: configService.get<string>('REDIS_HOST'),
          port: configService.get<number>('REDIS_PORT'),
        },
      }),
      inject: [ConfigService],
    }),

    // 3. Bull-Board (Tracking UI)
    BullBoardModule.forRoot({
      route: '/api/queues',
      adapter: ExpressAdapter,
    }),

    // 4. gRPC Client (FastAPI)
    ClientsModule.register([
      {
        name: 'AI_SERVICE',
        transport: Transport.GRPC,
        options: {
          package: AI_PACKAGE_NAME,
          protoPath: AI_PROTO_PATH,
          url: 'localhost:50051', // Địa chỉ của FastAPI gRPC server
        },
      },
    ]),

    PrismaModule,
    AuthModule,
    FamilyModule,
    ChoreModule,
    ShopModule,
    LedgerModule,
    GamificationModule,
    SharedModule,
  ],
  controllers: [AppController],
  providers: [
    {
      provide: APP_FILTER,
      useClass: HttpExceptionFilter,
    },
    AppService,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(LoggerMiddleware).forRoutes('*'); // Áp dụng cho mọi route
  }
}
