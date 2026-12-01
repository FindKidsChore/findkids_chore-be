import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { ChatService } from './chat.service';
import { InjectModel } from 'nestjs-dynamoose';
import { CHAT_MODEL_NAME } from './schemas/chat.schema';

/**
 * Listener phụ trách theo dõi tiến độ của các Khế ước (Lời hứa gia đình).
 * Hoạt động hoàn toàn tự động ở chế độ nền (Background) bằng cách lắng nghe các sự kiện hệ thống.
 */
@Injectable()
export class PromiseListener {
  private readonly logger = new Logger(PromiseListener.name);

  constructor(
    private readonly chatService: ChatService,
    @InjectModel(CHAT_MODEL_NAME)
    private readonly chatModel: any,
  ) {}

  /**
   * Lắng nghe sự kiện cộng sao (`ledger.stars.added`).
   * Cập nhật tiến độ (Progress) cho các Lời hứa có loại điều kiện là `STAR_TARGET`.
   * Tự động hoàn thành Lời hứa nếu số sao cộng dồn đạt mục tiêu.
   *
   * @param payload - Payload sự kiện chứa thông tin bé được cộng sao (`kidId`), số sao (`amount`), và `familyId`.
   */
  @OnEvent('ledger.stars.added')
  async handleStarsAddedEvent(payload: {
    familyId: string;
    amount: number;
    userId: string;
  }) {
    this.logger.log(
      `Received ledger.stars.added event for family ${payload.familyId}`,
    );
    try {
      const threadId = `FAMILY_${payload.familyId}`; // Giả định ID nhóm chat gia đình

      // 1. Lấy danh sách activePromiseIds từ bản ghi META#
      const metaRecord = await this.chatModel.get({
        pk: `THREAD#${threadId}`,
        sk: 'META#',
      });

      if (
        !metaRecord ||
        !metaRecord.activePromiseIds ||
        metaRecord.activePromiseIds.length === 0
      ) {
        return; // Không có lời hứa nào đang chờ
      }

      // 2. Lấy thông tin chi tiết các lời hứa
      // Trong thực tế sẽ dùng BatchGetItem, ở đây truy vấn danh sách để nhanh gọn.
      const messages = await this.chatModel
        .query('pk')
        .eq(`THREAD#${threadId}`)
        .where('sk')
        .beginsWith('MSG#')
        .exec();
      const activePromises = messages.filter(
        (m: any) =>
          metaRecord.activePromiseIds.includes(m.messageId) ||
          metaRecord.activePromiseIds.some((id: string) => m.sk.includes(id)),
      );

      for (const promise of activePromises) {
        const condition = promise.metadata?.condition;
        if (condition?.type === 'STAR_TARGET') {
          // 3. Cộng dồn tiến độ
          const currentProgress =
            (condition.currentProgress || 0) + payload.amount;
          const targetValue = condition.targetValue || 0;

          if (currentProgress >= targetValue) {
            // Đã đạt mục tiêu, đánh dấu hoàn thành
            await this.chatService.achievePromise(
              threadId,
              promise.sk.split('#')[2],
            );
          } else {
            // Chưa đạt, chỉ cập nhật tiến độ
            const updatedMetadata = {
              ...promise.metadata,
              condition: {
                ...condition,
                currentProgress,
              },
            };
            await this.chatModel.update(
              { pk: promise.pk, sk: promise.sk },
              { metadata: updatedMetadata },
            );
          }
        }
      }
    } catch (error: any) {
      this.logger.error(
        `Error processing stars added for promises: ${error.message}`,
      );
    }
  }

  /**
   * Lắng nghe sự kiện duyệt việc nhà (`chore.approved`).
   * Cập nhật tiến độ hoặc hoàn thành các Lời hứa có loại điều kiện là `SPECIFIC_CHORE` (làm đúng 1 việc cụ thể)
   * hoặc `CHORE_COUNT` (làm đủ số lượng việc nhà).
   *
   * @param payload - Payload sự kiện chứa `familyId`, ID của việc nhà vừa được duyệt (`choreId`), và người làm (`userId`).
   */
  @OnEvent('chore.approved')
  async handleChoreApprovedEvent(payload: {
    familyId: string;
    choreId: string;
    userId: string;
  }) {
    this.logger.log(
      `Received chore.approved event for chore ${payload.choreId}`,
    );
    try {
      const threadId = `FAMILY_${payload.familyId}`;

      const metaRecord = await this.chatModel.get({
        pk: `THREAD#${threadId}`,
        sk: 'META#',
      });

      if (
        !metaRecord ||
        !metaRecord.activePromiseIds ||
        metaRecord.activePromiseIds.length === 0
      ) {
        return;
      }

      const messages = await this.chatModel
        .query('pk')
        .eq(`THREAD#${threadId}`)
        .where('sk')
        .beginsWith('MSG#')
        .exec();
      const activePromises = messages.filter(
        (m: any) =>
          metaRecord.activePromiseIds.includes(m.messageId) ||
          metaRecord.activePromiseIds.some((id: string) => m.sk.includes(id)),
      );

      for (const promise of activePromises) {
        const condition = promise.metadata?.condition;

        if (
          condition?.type === 'SPECIFIC_CHORE' &&
          condition.choreId === payload.choreId
        ) {
          // Đúng việc nhà được giao -> Hoàn thành
          await this.chatService.achievePromise(
            threadId,
            promise.sk.split('#')[2],
          );
        } else if (condition?.type === 'CHORE_COUNT') {
          // Cộng dồn số lượng
          const currentProgress = (condition.currentProgress || 0) + 1;
          const targetValue = condition.targetValue || 0;

          if (currentProgress >= targetValue) {
            await this.chatService.achievePromise(
              threadId,
              promise.sk.split('#')[2],
            );
          } else {
            const updatedMetadata = {
              ...promise.metadata,
              condition: {
                ...condition,
                currentProgress,
              },
            };
            await this.chatModel.update(
              { pk: promise.pk, sk: promise.sk },
              { metadata: updatedMetadata },
            );
          }
        }
      }
    } catch (error: any) {
      this.logger.error(
        `Error processing chore approved for promises: ${error.message}`,
      );
    }
  }
}
