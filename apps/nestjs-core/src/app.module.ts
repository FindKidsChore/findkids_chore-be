import { Module, NestModule, MiddlewareConsumer } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { ConfigModule } from '@nestjs/config';
import { WinstonModule } from 'nest-winston';
import { validateEnv } from './config/env.config';
import { winstonConfig } from './config/logger.config';

import { LoggerMiddleware } from './common/middleware/logger.middleware';
import { BullModule } from '@nestjs/bullmq';
import { BullBoardModule } from '@bull-board/nestjs';
import { ExpressAdapter } from '@bull-board/express';
import { ConfigService } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { APP_FILTER } from '@nestjs/core';

import { PrismaModule } from './shared/prisma/prisma.module';
import { CatalogBootstrapService } from './shared/prisma/catalog-bootstrap.service';
import { AuthModule } from './modules/auth/auth.module';
import { FamilyModule } from './modules/family/family.module';
import { ChoreModule } from './modules/chore/chore.module';
import { PetStreakModule } from './modules/pet-streak/pet-streak.module';
import { AchievementsModule } from './modules/achievements/achievements.module';
import { ShopModule } from './modules/shop/shop.module';
import { LedgerModule } from './modules/ledger/ledger.module';
import { SharedModule } from './shared/shared.module';
import { GamificationModule } from './modules/gamification/gamification.module';
import { UploadModule } from './modules/upload/upload.module';
import { ChatModule } from './modules/chat/chat.module';
import { CallModule } from './modules/call/call.module';
import { ChildStatisticsModule } from './modules/analytics/child-statistics.module';
import { HttpExceptionFilter } from './shared/filters/http-exception.filter';
import { RateLimitModule } from './common/rate-limit/rate-limit.module';
import { DynamooseModule } from 'nestjs-dynamoose';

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

    // 2. BullMQ (Redis) Setup
    BullModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => {
        const isProd = configService.get<string>('NODE_ENV') === 'production';
        return {
          connection: {
            host: configService.get<string>('REDIS_HOST'),
            port: configService.get<number>('REDIS_PORT'),
          },
          // Áp dụng luật dọn dẹp tự động cho TẤT CẢ các Queue trong dự án
          defaultJobOptions: {
            removeOnComplete: isProd ? true : false,
            removeOnFail: isProd ? 100 : false, // Giữ lại 100 lỗi gần nhất trên Prod để debug
          },
        };
      },
      inject: [ConfigService],
    }),

    // 3. Bull-Board (Tracking UI)
    BullBoardModule.forRoot({
      route: '/api/queues',
      adapter: ExpressAdapter,
    }),

    // 5. DynamoDB Setup
    DynamooseModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        aws: {
          region: configService.get<string>('CLOUD_REGION'),
          credentials: {
            accessKeyId: configService.get<string>('CLOUD_ACCESS_KEY_ID'),
            secretAccessKey: configService.get<string>(
              'CLOUD_SECRET_ACCESS_KEY',
            ),
          },
        },
      }),
      inject: [ConfigService],
    }),

    PrismaModule,
    AuthModule,
    FamilyModule,
    ChoreModule,
    PetStreakModule,
    AchievementsModule,
    ShopModule,
    LedgerModule,
    GamificationModule,
    UploadModule,
    ChatModule,
    CallModule,
    // Register the report endpoint independently of the legacy analytics scheduler.
    ChildStatisticsModule,
    SharedModule,
    RateLimitModule,
  ],
  controllers: [],
  providers: [
    CatalogBootstrapService,
    {
      provide: APP_FILTER,
      useClass: HttpExceptionFilter,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(LoggerMiddleware).forRoutes('*'); // Áp dụng cho mọi route
  }
}
