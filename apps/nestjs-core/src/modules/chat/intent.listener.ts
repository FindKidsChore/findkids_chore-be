import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';

/**
 * Listener phụ trách hứng các sự kiện liên quan đến AI Intent Detection (Nhận diện ý định bằng AI).
 * Đóng vai trò là cầu nối đẩy dữ liệu sang Message Queue (BullMQ) để xử lý bất đồng bộ.
 */
@Injectable()
export class IntentListener {
  private readonly logger = new Logger(IntentListener.name);

  constructor(
    @InjectQueue('ai-intent') private readonly aiIntentQueue: Queue,
  ) {}

  /**
   * Lắng nghe sự kiện 'chat.intent.detect' được phát ra khi tin nhắn vượt qua vòng lọc tĩnh (Pre-filter Regex).
   * Đẩy dữ liệu tin nhắn vào hàng đợi `ai-intent` để Worker xử lý nhận diện lời hứa.
   *
   * @param payload - Payload chứa thông tin tin nhắn (messageId, content, senderId, threadId).
   */
  @OnEvent('chat.intent.detect')
  async handleChatIntentDetect(payload: any) {
    this.logger.log(`Pushing message ${payload.messageId} to ai-intent queue`);
    try {
      await this.aiIntentQueue.add(
        'detect-promise',
        {
          messageId: payload.messageId,
          content: payload.content,
          senderId: payload.senderId,
          threadId: payload.threadId, // Usually FAMILY_<id>
        },
        {
          removeOnComplete: true,
          removeOnFail: 10,
          attempts: 3,
          backoff: { type: 'exponential', delay: 1000 },
        },
      );
    } catch (error: any) {
      this.logger.error(
        `Failed to push job to ai-intent queue: ${error.message}`,
      );
    }
  }
}
