import { Module } from '@nestjs/common';
import { DynamooseModule } from 'nestjs-dynamoose';
import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';
import { CHAT_MODEL_NAME, ChatSchema } from './schemas/chat.schema';
import { EventsModule } from '../events/events.module';
import { PromiseListener } from './promise.listener';
import { IntentListener } from './intent.listener';
import { BullModule } from '@nestjs/bullmq';
import { NotificationsModule } from '../notifications/notifications.module';
import { ChatThreadGuard } from './chat-thread.guard';

@Module({
  imports: [
    EventsModule,
    NotificationsModule,
    DynamooseModule.forFeature([
      {
        name: CHAT_MODEL_NAME,
        schema: ChatSchema,
        options: {
          create: true, // Tự động tạo bảng nếu chưa có
          waitForActive: true, // Đợi bảng Active mới thực thi
        },
      },
    ]),
    BullModule.registerQueue({
      name: 'ai-intent',
    }),
  ],
  controllers: [ChatController],
  providers: [ChatService, PromiseListener, IntentListener, ChatThreadGuard],
  exports: [ChatService],
})
export class ChatModule {}
