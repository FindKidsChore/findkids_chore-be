import { Module } from '@nestjs/common';
import { CallController } from './call.controller';
import { CallService } from './call.service';
import { ChatModule } from '../chat/chat.module';
import { CallWebhookController } from './call-webhook.controller';
import { EventsModule } from '../events/events.module';

@Module({
  imports: [ChatModule, EventsModule],
  controllers: [CallController, CallWebhookController],
  providers: [CallService],
  exports: [CallService],
})
export class CallModule {}
