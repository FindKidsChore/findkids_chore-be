import { Module, NestModule, MiddlewareConsumer } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { ConfigModule } from '@nestjs/config';
import { WinstonModule } from 'nest-winston';
import { validateEnv } from './config/env.config';
import { winstonConfig } from './config/logger.config';
import { LoggerMiddleware } from './common/middleware/logger.middleware';
import { BullModule } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';

import { PrismaModule } from './shared/prisma/prisma.module';
import { SharedModule } from './shared/shared.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { ChoreCronModule } from './modules/chore-cron/chore-cron.module';
import { AnalyticsCronModule } from './modules/analytics-cron/analytics-cron.module';
import { AiModule } from './modules/ai/ai.module';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
      validate: validateEnv,
    }),
    WinstonModule.forRoot(winstonConfig),

    // BullMQ (Redis) Setup
    BullModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        defaultJobOptions: { removeOnComplete: { count: 250 }, removeOnFail: { count: 100 } },
        connection: {
          host: configService.get<string>('REDIS_HOST'),
          port: configService.get<number>('REDIS_PORT'),
        },
      }),
      inject: [ConfigService],
    }),

    PrismaModule,
    SharedModule,
    NotificationsModule,
    ChoreCronModule,
    AnalyticsCronModule,
    AiModule,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(LoggerMiddleware).forRoutes('*');
  }
}
