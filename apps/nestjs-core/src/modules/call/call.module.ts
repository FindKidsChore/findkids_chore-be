import { Module } from '@nestjs/common';
import { CallController } from './call.controller';
import { CallService } from './call.service';
import { ChatModule } from '../chat/chat.module';
import { CallWebhookController } from './call-webhook.controller';

@Module({
  imports: [ChatModule],
  controllers: [CallController, CallWebhookController],
  providers: [CallService],
  exports: [CallService],
})
export class CallModule {}
