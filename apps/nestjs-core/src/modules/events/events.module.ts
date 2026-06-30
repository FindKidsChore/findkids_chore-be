import { Module } from '@nestjs/common';
import { EventsGateway } from './events.gateway';
import { JwtModule } from '@nestjs/jwt';
import { MongooseModule } from '@nestjs/mongoose';
import { PrismaModule } from '../../shared/prisma/prisma.module';
import { ChatMessage, ChatMessageSchema } from './schemas/chat-message.schema';

/**
 * Module quản lý toàn bộ hệ thống WebSockets (Real-time).
 * - Tích hợp JWT để xác thực kết nối.
 * - Tích hợp Prisma (PostgreSQL) để cập nhật GPS.
 * - Tích hợp Mongoose (MongoDB) để lưu lịch sử Chat tin nhắn.
 */
@Module({
  imports: [
    JwtModule,
    PrismaModule,
    MongooseModule.forFeature([
      { name: ChatMessage.name, schema: ChatMessageSchema },
    ]),
  ],
  providers: [EventsGateway],
  exports: [EventsGateway],
})
export class EventsModule {}
