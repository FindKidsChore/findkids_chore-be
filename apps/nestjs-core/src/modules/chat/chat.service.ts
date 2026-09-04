import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { InjectModel, type Model } from 'nestjs-dynamoose';
import { v4 as uuidv4 } from 'uuid';
import { CHAT_MODEL_NAME } from './schemas/chat.schema';
import { EventsGateway } from '../events/events.gateway';
import { OnEvent } from '@nestjs/event-emitter';
import { FamilyCreatedEvent, FamilyMemberAddedEvent } from './dto/chat.events';

@Injectable()
export class ChatService {
  constructor(
    @InjectModel(CHAT_MODEL_NAME)
    private readonly chatModel: Model<any, any>,
    private readonly eventsGateway: EventsGateway,
  ) {}

  /**
   * Lấy danh sách các luồng chat (Threads) của một user.
   * Truy vấn bằng PK: USER#<userId>
   *
   * @param userId - ID của người dùng hiện tại
   * @returns Danh sách các luồng chat đã được format
   */
  async getThreads(userId: string) {
    try {
      const threads = await this.chatModel
        .query('pk')
        .eq(`USER#${userId}`)
        .exec();

      return threads.map((t) => ({
        threadId: t.sk.replace('THREAD#', ''),
        threadName: t.threadName,
        threadAvatar: t.threadAvatar,
        isGroup: t.isGroup,
        lastMessage: t.lastMessage,
        lastMessageAt: t.lastMessageAt,
        unreadCount: t.unreadCount || 0,
      }));
    } catch {
      throw new InternalServerErrorException('Lỗi khi lấy danh sách chat');
    }
  }

  /**
   * Lấy danh sách tin nhắn của một luồng chat.
   * Truy vấn bằng PK: THREAD#<threadId> và SK beginsWith MSG#
   *
   * @param threadId - ID của luồng chat
   * @param limit - Số lượng tin nhắn cần lấy (mặc định 20)
   * @param lastKey - Khóa phân trang (bắt đầu từ tin nhắn nào)
   * @returns Danh sách tin nhắn và khóa phân trang (lastKey)
   */
  async getMessages(threadId: string, limit: number = 20, lastKey?: string) {
    try {
      let query = this.chatModel
        .query('pk')
        .eq(`THREAD#${threadId}`)
        .where('sk')
        .beginsWith('MSG#')
        .limit(limit);

      if (lastKey) {
        query = query.startAt({ pk: `THREAD#${threadId}`, sk: lastKey });
      }

      const messages = await query.exec();

      return {
        messages: messages.map((m) => ({
          messageId: m.sk.split('#')[2],
          senderId: m.senderId,
          content: m.content,
          type: m.type,
          status: m.status,
          createdAt: m.createdAt,
        })),
        lastKey: messages.lastKey ? messages.lastKey.sk : null,
      };
    } catch {
      throw new InternalServerErrorException('Lỗi khi lấy tin nhắn');
    }
  }

  /**
   * Gửi tin nhắn vào luồng chat.
   * 1. Lưu tin nhắn mới vào DynamoDB.
   * 2. Cập nhật Meta của Thread (lastMessage, lastMessageAt).
   * 3. (TODO) Tăng unreadCount cho các user khác trong Thread.
   * 4. (TODO) Bắn sự kiện Socket.
   *
   * @param senderId - ID của người gửi tin nhắn
   * @param threadId - ID của luồng chat
   * @param content - Nội dung tin nhắn
   * @param type - Loại tin nhắn (TEXT, IMAGE, vv.)
   * @returns Thông tin chi tiết của tin nhắn vừa được gửi
   */
  async sendMessage(
    senderId: string,
    threadId: string,
    content: string,
    type: string,
  ) {
    try {
      const messageId = uuidv4();
      const timestamp = new Date().toISOString();
      const sk = `MSG#${timestamp}#${messageId}`;

      // 1. Lưu tin nhắn
      await this.chatModel.create({
        pk: `THREAD#${threadId}`,
        sk,
        senderId,
        content,
        type,
        status: 'SENT',
      });

      // 2. Cập nhật Meta của Thread
      // Update sử dụng method của dynamoose nếu cần thiết.
      // Ở đây dùng put/create cho bản ghi META#
      await this.chatModel.update(
        { pk: `THREAD#${threadId}`, sk: 'META#' },
        {
          lastMessage: type === 'TEXT' ? content : `[${type}]`,
          lastMessageAt: timestamp,
        },
      );

      const messageData = {
        messageId,
        senderId,
        content,
        type,
        status: 'SENT',
        createdAt: timestamp,
      };

      // 3. Tăng unreadCount (Thực hiện ngầm qua DynamoDB Update - TODO)

      // 4. Bắn sự kiện Socket
      this.eventsGateway.broadcastNewMessage(threadId, messageData);

      // Trả về thông tin tin nhắn vừa gửi
      return messageData;
    } catch {
      throw new InternalServerErrorException('Lỗi khi gửi tin nhắn');
    }
  }

  /**
   * Đánh dấu toàn bộ tin nhắn trong luồng là đã đọc đối với một user cụ thể.
   * Cập nhật unreadCount = 0 và lastReadMessageId
   *
   * @param userId - ID của người dùng cần đánh dấu đã đọc
   * @param threadId - ID của luồng chat
   * @param messageId - ID của tin nhắn cuối cùng đã đọc
   * @returns Trạng thái thành công
   */
  async markAsRead(userId: string, threadId: string, messageId: string) {
    try {
      await this.chatModel.update(
        { pk: `USER#${userId}`, sk: `THREAD#${threadId}` },
        {
          unreadCount: 0,
          lastReadMessageId: messageId,
        },
      );

      // Bắn sự kiện Socket
      this.eventsGateway.broadcastMessageRead(threadId, userId, messageId);

      return { success: true };
    } catch {
      throw new InternalServerErrorException('Lỗi khi đánh dấu đã đọc');
    }
  }

  /**
   * Kiểm tra xem user có quyền truy cập vào luồng chat này hay không.
   * Dùng để xác thực trước khi cấp quyền (VD: Gọi Video/Audio).
   *
   * @param userId - ID của người dùng
   * @param threadId - ID của luồng chat
   * @returns boolean
   */
  async verifyUserInThread(userId: string, threadId: string): Promise<boolean> {
    try {
      const record = await this.chatModel.get({
        pk: `USER#${userId}`,
        sk: `THREAD#${threadId}`,
      });
      return !!record;
    } catch {
      return false;
    }
  }

  /**
   * Lắng nghe sự kiện gia đình được tạo để khởi tạo Nhóm Gia Đình Mặc Định
   */
  @OnEvent('family.created')
  async handleFamilyCreated(payload: FamilyCreatedEvent) {
    try {
      const threadId = `FAMILY_${payload.familyId}`;
      const threadName = payload.familyName;
      const timestamp = new Date().toISOString();

      // 1. Tạo bản ghi META cho luồng
      await this.chatModel.create({
        pk: `THREAD#${threadId}`,
        sk: 'META#',
        threadName,
        isGroup: true,
        lastMessage: 'Nhóm gia đình đã được tạo',
        lastMessageAt: timestamp,
      });

      // 2. Thêm người tạo (Parent) vào luồng
      await this.chatModel.create({
        pk: `USER#${payload.parentId}`,
        sk: `THREAD#${threadId}`,
        threadName,
        isGroup: true,
        unreadCount: 0,
      });
    } catch (error) {
      console.error('Lỗi khi tự động tạo Family Group:', error);
    }
  }

  /**
   * Lắng nghe sự kiện thành viên được thêm vào gia đình để add vào Nhóm
   */
  @OnEvent('family.member.added')
  async handleFamilyMemberAdded(payload: FamilyMemberAddedEvent) {
    try {
      const threadId = `FAMILY_${payload.familyId}`;

      // 1. Lấy thông tin luồng để clone tên
      const meta = await this.chatModel.get({
        pk: `THREAD#${threadId}`,
        sk: 'META#',
      });

      const threadName = meta ? meta.threadName : 'Nhóm Gia đình';

      // 2. Thêm Member vào luồng
      await this.chatModel.create({
        pk: `USER#${payload.userId}`,
        sk: `THREAD#${threadId}`,
        threadName,
        isGroup: true,
        unreadCount: 0,
      });
    } catch (error) {
      console.error('Lỗi khi thêm Member vào Family Group:', error);
    }
  }
}
