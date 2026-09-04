import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Logger } from '@nestjs/common';
import { AiService } from './ai.service';
import axios from 'axios';

/**
 * Processor (Worker) xử lý các Job trong hàng đợi `ai-intent` của BullMQ.
 * Nhận tin nhắn từ ChatModule (nestjs-core) và gửi qua gRPC cho FastAPI AI để phân tích ý định.
 */
@Processor('ai-intent')
export class IntentProcessor extends WorkerHost {
  private readonly logger = new Logger(IntentProcessor.name);

  constructor(private readonly aiService: AiService) {
    super();
  }

  /**
   * Xử lý Job lấy từ hàng đợi.
   * Giao tiếp với LLM qua gRPC, nếu phát hiện đó là Lời hứa, nó sẽ tự động
   * gửi HTTP Request về lại `nestjs-core` để tạo tin nhắn hệ thống (Gợi ý tạo Khế ước).
   *
   * @param job - Job object của BullMQ chứa payload tin nhắn.
   * @returns {Promise<any>}
   */
  async process(job: Job<any>): Promise<any> {
    this.logger.log(
      `Processing ai-intent job for message ${job.data.messageId}`,
    );
    try {
      const { content, threadId } = job.data;

      // Gửi sang AI qua gRPC để phân tích ý định
      // Ở đây dùng AiService
      const aiResponse = await this.aiService.detectPromiseIntent(content);

      if (aiResponse.isPromise) {
        this.logger.log(
          `AI detected a promise! Triggering suggestion for ${threadId}`,
        );

        // Gọi ngược về nestjs-core để gửi tin nhắn SYSTEM gợi ý tạo lời hứa
        const suggestionMsg = `Cú Mèo thấy mẹ vừa hứa phần thưởng: "${aiResponse.reward}". Mẹ có muốn tạo Khế ước chính thức không?`;

        // Tạm hardcode port 3001 của nestjs-core
        await axios.post(
          'http://localhost:3001/api/v1/chat/internal/system-message',
          {
            familyId: threadId.replace('FAMILY_', ''),
            content: suggestionMsg,
          },
        );
      }

      return { success: true };
    } catch (error: any) {
      this.logger.error(`Error processing ai-intent: ${error.message}`);
      throw error;
    }
  }
}
