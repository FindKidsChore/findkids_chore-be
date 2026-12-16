import {
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  ForbiddenException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel, type Model } from 'nestjs-dynamoose';
import { v4 as uuidv4 } from 'uuid';
import { CHAT_MODEL_NAME } from './schemas/chat.schema';
import { EventsGateway } from '../events/events.gateway';
import { OnEvent, EventEmitter2 } from '@nestjs/event-emitter';
import { FamilyCreatedEvent, FamilyMemberAddedEvent } from './dto/chat.events';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { SortOrder } from 'dynamoose/dist/General';
import { NotificationService } from '../notifications/notification.service';

@Injectable()
export class ChatService implements OnModuleInit {
  private readonly logger = new Logger(ChatService.name);

  constructor(
    @InjectModel(CHAT_MODEL_NAME)
    private readonly chatModel: Model<any, any>,
    private readonly eventsGateway: EventsGateway,
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
    private readonly notifications: NotificationService,
  ) {}

  async onModuleInit() {
    // Other init logic if needed
  }

  async mediaReferences(familyId: string): Promise<string[]> {
    const members = await this.prisma.user.findMany({
      where: { familyId },
      select: { id: true },
    });
    if (!members.length) return [];
    const removed = await this.prisma.profileDeletion.findMany({
      where: { familyId },
      select: { userId: true },
    });
    const known = new Set([
      ...members.map((m) => m.id),
      ...removed.map((m) => m.userId),
    ]);
    const threads = new Set([`FAMILY_${familyId}`]);
    const each = async (pk: string, visit: (row: any) => void) => {
      let cursor: Record<string, unknown> | undefined;
      do {
        let query = this.chatModel.query('pk').eq(pk).limit(100);
        if (cursor) query = query.startAt(cursor);
        const rows = await query.exec();
        cursor = rows.lastKey;
        for (const row of rows) visit(row);
      } while (cursor);
    };
    for (const member of members)
      await each(`USER#${member.id}`, (row) => {
        const id = String(row.sk).replace(/^THREAD#/, '');
        const ids = id.split('_');
        if (
          ids.length === 2 &&
          ids.includes(member.id) &&
          ids.every((value) => known.has(value))
        )
          threads.add(id);
      });
    const references = new Set<string>();
    for (const id of threads)
      await each(`THREAD#${id}`, (row) => {
        const text = JSON.stringify([
          row.content,
          row.metadata,
          row.lastMessage,
        ]);
        for (const value of text.match(/https?:\/\/[^\s"<>]+/g) ?? []) {
          try {
            references.add(decodeURIComponent(new URL(value).pathname));
          } catch {
            /* non-URL prose */
          }
        }
      });
    return [...references];
  }

  async deletionThreadIds(
    userId: string,
    familyId: string,
    deleteFamily: boolean,
  ) {
    const threads = new Set<string>(deleteFamily ? [`FAMILY_${familyId}`] : []);
    let cursor: Record<string, unknown> | undefined;
    do {
      let query = this.chatModel.query('pk').eq(`USER#${userId}`).limit(100);
      if (cursor) query = query.startAt(cursor);
      const edges = await query.exec();
      cursor = edges.lastKey;
      for (const edge of edges) {
        const id = String(edge.sk).replace(/^THREAD#/, '');
        const ids = id.split('_');
        if (
          !id.startsWith('FAMILY_') &&
          ids.length === 2 &&
          ids.includes(userId)
        ) {
          const peerId = ids.find((value) => value !== userId)!;
          if (
            !(await this.prisma.user.findFirst({
              where: { id: peerId, familyId },
              select: { id: true },
            }))
          )
            threads.add(id);
        }
      }
    } while (cursor);
    return [...threads];
  }

  async purgeDeletedProfile(
    userId: string,
    familyId: string,
    deleteFamily: boolean,
  ) {
    const purgePartition = async (pk: string) => {
      let cursor: Record<string, unknown> | undefined;
      do {
        let query = this.chatModel.query('pk').eq(pk).limit(100);
        if (cursor) query = query.startAt(cursor);
        const rows = await query.exec();
        cursor = rows.lastKey;
        for (const row of rows)
          await this.chatModel.delete({ pk: row.pk, sk: row.sk });
      } while (cursor);
    };
    // Keep edges until thread work is finished so a retry rediscovers all work.
    let cursor: Record<string, unknown> | undefined;
    do {
      let query = this.chatModel.query('pk').eq(`USER#${userId}`).limit(100);
      if (cursor) query = query.startAt(cursor);
      const edges = await query.exec();
      cursor = edges.lastKey;
      for (const edge of edges) {
        const threadId = String(edge.sk).replace(/^THREAD#/, '');
        if (!threadId.startsWith('FAMILY_')) {
          const ids = threadId.split('_');
          if (ids.length !== 2 || !ids.includes(userId)) continue;
          const peerId = ids.find((id) => id !== userId)!;
          const peer = await this.prisma.user.findFirst({
            where: { id: peerId, familyId },
            select: { id: true },
          });
          if (!peer) await purgePartition(`THREAD#${threadId}`);
          else
            await this.chatModel.update(
              { pk: `USER#${peerId}`, sk: `THREAD#${threadId}` },
              { threadName: 'Thành viên đã xóa', threadAvatar: '' },
            );
        }
      }
    } while (cursor);
    if (deleteFamily) await purgePartition(`THREAD#FAMILY_${familyId}`);
    await purgePartition(`USER#${userId}`);
  }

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

      if (!threads || threads.length === 0) return [];

      const metaKeys = threads.map((t) => ({ pk: t.sk, sk: 'META#' }));
      const metas = await this.chatModel.batchGet(metaKeys);

      const metaMap = new Map();
      if (metas && metas.length > 0) {
        metas.forEach((m) => {
          metaMap.set(m.pk, m);
        });
      }

      return threads.map((t) => {
        const meta = metaMap.get(t.sk);
        return {
          threadId: t.sk.replace('THREAD#', ''),
          threadName: t.threadName,
          threadAvatar: t.threadAvatar,
          isGroup: t.isGroup,
          lastMessage: meta?.lastMessage || t.lastMessage,
          lastMessageAt: meta?.lastMessageAt || t.lastMessageAt,
          lastMessageSenderId:
            meta?.lastMessageSenderId || t.lastMessageSenderId,
          unreadCount: t.unreadCount || 0,
        };
      });
    } catch (e) {
      this.logger.error('Error fetching threads:', e);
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
      const sortType = 'descending' as SortOrder;
      let query = this.chatModel
        .query('pk')
        .eq(`THREAD#${threadId}`)
        .where('sk')
        .beginsWith('MSG#')
        .sort(sortType)
        .limit(limit);

      if (lastKey) {
        query = query.startAt({ pk: `THREAD#${threadId}`, sk: lastKey });
      }

      const messages = await query.exec();

      const readReceipts = {};
      try {
        let userIds: string[] = [];
        if (threadId.startsWith('FAMILY_')) {
          const familyId = threadId.replace('FAMILY_', '');
          const users = await this.prisma.user.findMany({
            where: { familyId },
            select: { id: true },
          });
          userIds = users.map((u) => u.id);
        } else if (threadId.includes('_')) {
          userIds = threadId.split('_');
        }

        if (userIds.length > 0) {
          const edges: { pk: string; lastReadMessageId?: string }[] = [];
          for (let i = 0; i < userIds.length; i += 100) {
            let keys = userIds
              .slice(i, i + 100)
              .map((id) => ({ pk: `USER#${id}`, sk: `THREAD#${threadId}` }));
            for (let attempt = 0; keys.length && attempt < 3; attempt++) {
              if (attempt)
                await new Promise((resolve) =>
                  setTimeout(resolve, attempt * 25),
                );
              const page = await this.chatModel.batchGet(keys);
              edges.push(...page);
              keys = (page.unprocessedKeys ?? []).map((key) => ({
                pk: key.pk,
                sk: key.sk,
              }));
            }
          }
          edges.forEach((edge) => {
            if (edge && edge.lastReadMessageId) {
              readReceipts[edge.pk.replace('USER#', '')] =
                edge.lastReadMessageId;
            }
          });
        }
      } catch (e) {
        this.logger.error('Error fetching read receipts: ' + e.message);
      }

      return {
        readReceipts,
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
    metadata?: Record<string, any>,
    replyToMessageId?: string,
  ) {
    if (senderId === 'SYSTEM') {
      const familyId = threadId.startsWith('FAMILY_') ? threadId.slice(7) : '';
      if (
        !familyId ||
        !(await this.prisma.family.findUnique({
          where: { id: familyId },
          select: { id: true },
        }))
      )
        throw new NotFoundException('NOT_FOUND_FAMILY');
    } else {
      const sender = await this.prisma.user.findUnique({
        where: { id: senderId },
        select: { familyId: true },
      });
      if (!sender?.familyId) throw new ForbiddenException();
      if (threadId.startsWith('FAMILY_')) {
        if (threadId !== `FAMILY_${sender.familyId}`)
          throw new ForbiddenException();
      } else {
        const ids = threadId.split('_');
        if (
          ids.length !== 2 ||
          ids[0] === ids[1] ||
          !ids.includes(senderId) ||
          (await this.prisma.user.count({
            where: { id: { in: ids }, familyId: sender.familyId },
          })) !== 2
        )
          throw new ForbiddenException();
      }
    }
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
        ...(metadata && { metadata }),
        ...(replyToMessageId && { replyToMessageId }),
      });

      // 2. Cập nhật Meta của Thread
      const metaUpdate: any = {
        $SET: {
          lastMessage:
            type === 'TEXT'
              ? content
              : type === 'AUDIO'
                ? 'Tin nhắn thoại'
                : type === 'IMAGE'
                  ? 'Hình ảnh'
                  : type === 'VIDEO'
                    ? 'Video'
                    : `[${type}]`,
          lastMessageAt: timestamp,
          lastMessageSenderId: senderId,
        },
      };

      if (type === 'PROMISE') {
        metaUpdate.$SET.pinnedPromiseId = messageId;
        if (metadata?.targetStars) {
          metaUpdate.$SET.promiseTargetStars = metadata.targetStars; // Legacy
        }
        metaUpdate.$ADD = { activePromiseIds: [messageId] };
      }

      await Promise.resolve(
        this.chatModel.update(
          { pk: `THREAD#${threadId}`, sk: 'META#' },
          metaUpdate,
        ),
      );
      // Tự động tạo hoặc cập nhật liên kết USER# cho chat 1-1 nếu chưa có
      if (!threadId.startsWith('FAMILY_') && threadId.includes('_')) {
        const userIds = threadId.split('_');
        await Promise.all(
          userIds.map((uid) =>
            this.chatModel
              .update(
                { pk: `USER#${uid}`, sk: `THREAD#${threadId}` },
                { $SET: { isGroup: false, threadName: 'Trò chuyện riêng' } },
              )
              .catch((e) =>
                this.logger.error(
                  'Error creating 1-1 thread edge: ' + e.message,
                ),
              ),
          ),
        );
      }

      const messageData = {
        messageId,
        senderId,
        content,
        type,
        status: 'SENT',
        createdAt: timestamp,
        ...(metadata && { metadata }),
        ...(replyToMessageId && { replyToMessageId }),
      };

      // 3. Tăng unreadCount cho tất cả các thành viên khác trong luồng
      try {
        let userIds: string[] = [];
        if (threadId.startsWith('FAMILY_')) {
          const familyId = threadId.replace('FAMILY_', '');
          const users = await this.prisma.user.findMany({
            where: { familyId },
            select: { id: true },
          });
          userIds = users.map((u) => u.id);
        } else if (threadId.includes('_')) {
          userIds = threadId.split('_');
        }

        const recipientIds = userIds.filter((id) => id !== senderId);
        await Promise.all(
          recipientIds.map((recipientId) =>
            this.chatModel
              .update(
                { pk: `USER#${recipientId}`, sk: `THREAD#${threadId}` },
                { $ADD: { unreadCount: 1 } },
              )
              .catch((e) =>
                this.logger.error(
                  'Error updating unreadCount for ' +
                    recipientId +
                    ': ' +
                    e.message,
                ),
              ),
          ),
        );
      } catch (e) {
        this.logger.error('Error fetching users for unreadCount: ' + e.message);
      }

      // 4. Bắn sự kiện Socket
      this.eventsGateway.broadcastNewMessage(threadId, messageData);
      if (['TEXT', 'AUDIO', 'IMAGE', 'VIDEO'].includes(type)) {
        void this.queueMessageNotifications(
          senderId,
          threadId,
          messageId,
        ).catch(() => {
          this.logger.warn('Chat push could not be queued');
        });
      }

      // 5. Pre-filter cho AI Intent Detection (Chỉ quét tin nhắn chữ của User)
      if (type === 'TEXT') {
        const intentKeywords =
          /(nếu|hứa|thưởng|mua cho|đạt được|xong thì|cho đi|tặng|đi chơi)/i;
        if (intentKeywords.test(content)) {
          this.logger.log(
            `Pre-filter passed for message: ${messageId}. Emitting chat.intent.detect`,
          );
          this.eventEmitter.emit('chat.intent.detect', messageData);
        }
      }

      // Trả về thông tin tin nhắn vừa gửi
      return messageData;
    } catch (error: any) {
      this.logger.error(`Error sending message: ${error.message}`);
      throw new InternalServerErrorException('Lỗi khi gửi tin nhắn');
    }
  }

  private async queueMessageNotifications(
    senderId: string,
    threadId: string,
    messageId: string,
  ) {
    const sender = await this.prisma.user.findUnique({
      where: { id: senderId },
      select: { familyId: true, name: true, status: true },
    });
    if (!sender?.familyId || sender.status !== 'ACTIVE') return;
    const direct = threadId.split('_');
    const isFamily = threadId === `FAMILY_${sender.familyId}`;
    if (!isFamily && (direct.length !== 2 || !direct.includes(senderId)))
      return;
    const recipients = await this.prisma.user.findMany({
      where: {
        familyId: sender.familyId,
        status: 'ACTIVE',
        id: { not: senderId, ...(!isFamily && { in: direct }) },
      },
      select: { id: true },
    });
    await Promise.all(
      recipients.map(({ id }) =>
        this.notifications.queuePush(
          {
            userId: id,
            title: 'Tin nhắn mới',
            body: `${sender.name} vừa gửi tin nhắn.`,
            template: { key: 'CHAT_MESSAGE', params: { sender: sender.name } },
            data: { type: 'CHAT_MESSAGE', threadId, messageId, senderId },
          },
          `chat-${messageId}-${id}`,
        ),
      ),
    );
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
   * Đánh dấu hoàn thành lời hứa (Thủ công hoặc qua Event-Driven)
   */
  async achievePromise(threadId: string, messageId: string) {
    try {
      // Vì Single-Table design, ta cần tìm ra SK của tin nhắn.
      // Quét các tin nhắn trong thread để tìm tin có id = messageId
      const messages = await this.chatModel
        .query('pk')
        .eq(`THREAD#${threadId}`)
        .where('sk')
        .beginsWith('MSG#')
        .exec();
      const promiseMsg = messages.find((m: any) =>
        (m.sk as string).includes(messageId),
      );

      if (!promiseMsg || promiseMsg.type !== 'PROMISE') {
        throw new NotFoundException(
          'Không tìm thấy lời hứa này trong nhóm chat',
        );
      }

      if (promiseMsg.metadata?.status === 'ACHIEVED') {
        return {
          success: true,
          message: 'Lời hứa đã được hoàn thành trước đó',
        };
      }

      // 1. Cập nhật trạng thái tin nhắn thành ACHIEVED
      const updatedMetadata = { ...promiseMsg.metadata, status: 'ACHIEVED' };
      await this.chatModel.update(
        { pk: `THREAD#${threadId}`, sk: promiseMsg.sk },
        { metadata: updatedMetadata },
      );

      // 2. Xóa lời hứa khỏi danh sách activePromiseIds trong META#
      await this.chatModel.update(
        { pk: `THREAD#${threadId}`, sk: 'META#' },
        { $DELETE: { activePromiseIds: [messageId] } },
      );

      // 3. Gửi tin nhắn chúc mừng (SYSTEM)
      await this.sendMessage(
        'system',
        threadId,
        `🎉 Chúc mừng! Lời hứa đã được hoàn thành!`,
        'SYSTEM',
      );

      return { success: true, messageId };
    } catch (error: any) {
      this.logger.error(`Error achieving promise: ${error.message}`);
      throw new InternalServerErrorException(
        'Lỗi hệ thống khi đánh dấu hoàn thành lời hứa',
      );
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
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { familyId: true },
      });
      if (!user?.familyId) return false;
      if (threadId.startsWith('FAMILY_')) {
        if (threadId !== `FAMILY_${user.familyId}`) return false;
      } else {
        const ids = threadId.split('_');
        if (ids.length !== 2 || !ids.includes(userId) || ids[0] === ids[1])
          return false;
        if (
          (await this.prisma.user.count({
            where: { id: { in: ids }, familyId: user.familyId },
          })) !== 2
        )
          return false;
      }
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

  // =========================================================================
  // Gamification & Social Loop (Tự động gửi System Message)
  // =========================================================================

  /**
   * Lắng nghe sự kiện Bé vừa nộp việc nhà
   */
  @OnEvent('chore.submitted')
  async handleChoreSubmitted(payload: {
    familyId: string;
    kidId: string;
    kidName: string;
    title: string;
  }) {
    try {
      const content = `📸 Bé ${payload.kidName} vừa nộp minh chứng cho việc "${payload.title}". Bố mẹ vào kiểm tra nhé!`;
      await this.sendMessage(
        'SYSTEM',
        `FAMILY_${payload.familyId}`,
        content,
        'SYSTEM',
      );
    } catch (error) {
      console.error('Lỗi khi gửi thông báo nộp việc vào Chat:', error);
    }
  }

  /**
   * Lắng nghe sự kiện Việc nhà được Duyệt thành công
   */
  @OnEvent('chore.approved')
  async handleChoreApproved(payload: {
    kidId: string;
    choreId: string;
    familyId: string;
    title?: string;
  }) {
    try {
      // Lấy thông tin bé
      const kid = await this.prisma.user.findUnique({
        where: { id: payload.kidId },
        select: { name: true, starBalance: true },
      });
      if (!kid) return;

      const content = `🎉 Việc nhà "${payload.title || 'gần đây'}" đã được duyệt thành công! Mọi người hãy thả tim động viên bé nào!`;
      const threadId = `FAMILY_${payload.familyId}`;
      await this.sendMessage('SYSTEM', threadId, content, 'SYSTEM');

      // Check Family Promise
      const meta = await this.chatModel.get({
        pk: `THREAD#${threadId}`,
        sk: 'META#',
      });
      if (meta && meta.pinnedPromiseId && meta.promiseTargetStars) {
        if (kid.starBalance >= meta.promiseTargetStars) {
          const promiseMsg = `🌟 Chúc mừng bé ${kid.name} đã đạt đủ mục tiêu ${meta.promiseTargetStars} Sao! Bố mẹ hãy thực hiện lời hứa đang ghim nhé!`;
          await this.sendMessage('SYSTEM', threadId, promiseMsg, 'SYSTEM');

          // Tháo ghim lời hứa
          await this.chatModel.update(
            { pk: `THREAD#${threadId}`, sk: 'META#' },
            { pinnedPromiseId: null, promiseTargetStars: null },
          );
        }
      }
    } catch (error) {
      console.error('Lỗi khi gửi thông báo duyệt việc vào Chat:', error);
    }
  }
  /**
   * Tính năng Advanced UX: Ghim hoặc tháo ghim một tin nhắn thông thường
   * @param threadId - ID của luồng chat
   * @param messageId - ID của tin nhắn muốn ghim/tháo ghim
   * @returns Danh sách các tin nhắn đang được ghim (pinnedMessageIds)
   */
  async togglePinMessage(
    threadId: string,
    messageId: string,
  ): Promise<string[]> {
    const meta = await this.chatModel.get({
      pk: `THREAD#${threadId}`,
      sk: 'META#',
    });
    if (!meta) {
      throw new Error('Thread không tồn tại');
    }

    let pinnedSet: string[] = meta.pinnedMessageIds
      ? Array.from(meta.pinnedMessageIds)
      : [];

    // Nếu đã có thì tháo ghim, chưa có thì thêm ghim
    if (pinnedSet.includes(messageId)) {
      pinnedSet = pinnedSet.filter((id) => id !== messageId);
    } else {
      pinnedSet.push(messageId);
    }

    await Promise.resolve(
      this.chatModel.update(
        { pk: `THREAD#${threadId}`, sk: 'META#' },
        { pinnedMessageIds: pinnedSet },
      ),
    );

    // Bắn sự kiện qua Socket để các máy khách cập nhật UI real-time
    this.eventsGateway.broadcastMessagePinned(threadId, pinnedSet);

    return pinnedSet;
  }
}
