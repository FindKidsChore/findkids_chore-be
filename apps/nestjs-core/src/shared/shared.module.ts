import { Global, Module } from '@nestjs/common';
import { AiModule } from '../modules/ai/ai.module';
import { EventsModule } from '../modules/events/events.module';
import { PrismaModule } from './prisma/prisma.module';
import { NotificationsModule } from '../modules/notifications/notifications.module';
import { RedisModule } from './redis/redis.module';

@Global()
@Module({
  imports: [
    AiModule,
    EventsModule,
    PrismaModule,
    NotificationsModule,
    RedisModule,
  ],
  exports: [
    AiModule,
    EventsModule,
    PrismaModule,
    NotificationsModule,
    RedisModule,
  ],
})
export class SharedModule {}
