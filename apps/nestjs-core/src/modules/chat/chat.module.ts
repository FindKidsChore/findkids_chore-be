import { Module } from '@nestjs/common';
import { DynamooseModule } from 'nestjs-dynamoose';
import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';
import { CHAT_MODEL_NAME, ChatSchema } from './schemas/chat.schema';
import { EventsModule } from '../events/events.module';
import { PromiseListener } from './promise.listener';
import { IntentListener } from './intent.listener';
import { BullModule } from '@nestjs/bullmq';

@Module({
  imports: [
    EventsModule,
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
  providers: [ChatService, PromiseListener, IntentListener],
  exports: [ChatService],
})
export class ChatModule {}
