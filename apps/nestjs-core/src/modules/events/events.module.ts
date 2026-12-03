import { Module } from '@nestjs/common';
import { EventsGateway } from './events.gateway';
import { JwtModule } from '@nestjs/jwt';
import { PrismaModule } from '../../shared/prisma/prisma.module';
import { NotificationsModule } from '../notifications/notifications.module';
/**
 * Module quản lý toàn bộ hệ thống WebSockets (Real-time).
 * - Tích hợp JWT để xác thực kết nối.
 * - Tích hợp Prisma (PostgreSQL) để cập nhật GPS.
 */
@Module({
  imports: [JwtModule, PrismaModule, NotificationsModule],
  providers: [EventsGateway],
  exports: [EventsGateway],
})
export class EventsModule {}
