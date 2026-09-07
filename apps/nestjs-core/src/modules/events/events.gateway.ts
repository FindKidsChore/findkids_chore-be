import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets';
import { Logger, UnauthorizedException } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { ConfigService } from '@nestjs/config';
import { RedisService } from '../../shared/redis/redis.service';

/**
 * Gateway quản lý kết nối WebSocket cho toàn bộ hệ thống FINDKIDS CHORE.
 * Đóng vai trò là Real-time Engine, xử lý Chat gia đình và Tracking vị trí GPS.
 * Sử dụng kiến trúc Event-Driven kết hợp với Socket.io Rooms để cô lập dữ liệu.
 */
@WebSocketGateway({
  cors: {
    origin: '*',
  },
})
export class EventsGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(EventsGateway.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly redisService: RedisService,
  ) {}

  /**
   * Callback vòng đời: Được gọi ngay khi WebSocket Server khởi tạo thành công.
   */
  afterInit() {
    this.logger.log('Socket.io Gateway Initialized');
  }

  /**
   * Xử lý khi có Client kết nối tới WebSocket Server.
   * Tại đây thực hiện xác thực (Authentication) và cấp quyền truy cập vào Room gia đình.
   * Nếu xác thực thất bại, kết nối sẽ bị ngắt lập tức để bảo mật.
   *
   * @param client Socket client vừa kết nối
   */
  async handleConnection(client: Socket) {
    try {
      // 1. Trích xuất Token (Hỗ trợ cả Auth Handshake của socket.io và Header chuẩn)
      const token =
        client.handshake.auth?.token ||
        client.handshake.headers?.authorization?.split(' ')[1];

      if (!token) {
        throw new UnauthorizedException('UNAUTHORIZED_TOKEN_MISSING');
      }

      // 2. Bóc tách token để lấy userId
      const decoded = this.jwtService.decode(token);
      if (!decoded || !decoded.sub) {
        throw new UnauthorizedException('INVALID_TOKEN_PAYLOAD');
      }

      // 3. Lấy Public Key của phiên làm việc từ Redis
      const redisKey = decoded.sid
        ? `jwt:public_key:${decoded.sub}:${decoded.sid}`
        : `jwt:public_key:${decoded.sub}`;
      const publicKey = await this.redisService.get(redisKey);
      if (!publicKey) {
        throw new UnauthorizedException('SESSION_EXPIRED_OR_KEY_NOT_FOUND');
      }

      // 4. Xác thực JWT Token bằng Public Key RSA 256
      const payload = this.jwtService.verify(token, {
        secret: publicKey,
        algorithms: ['RS256'],
      });

      // 5. Gắn user vào client socket để truy xuất sau này
      client.data.user = payload;
      const familyId = payload.familyId;
      const userId = payload.sub;

      // 6. Ghi nhận trạng thái Online vào Redis (Socket Presence)
      await this.redisService.setPresence(userId, client.id);

      // 7. Chia Room
      // - Room gia đình chung (Giữ nguyên logic cũ để tương thích với các module khác)
      if (familyId) {
        client.join(familyId);

        // Room riêng cho Thread Chat
        client.join(`thread:FAMILY#${familyId}`);
        this.logger.log(`Client ${client.id} joined family rooms ${familyId}`);
      }

      // - Room cá nhân (để nhận direct messages hoặc notifications)
      if (userId) {
        client.join(`USER#${userId}`);
      }

      this.logger.log(`Client connected: ${client.id} (User: ${userId})`);
    } catch (error: any) {
      this.logger.error(`Connection rejected: ${error.message}`);
      client.disconnect();
    }
  }

  /**
   * Xử lý khi Client ngắt kết nối (Đóng app, mất mạng, vv).
   * Tiến hành xóa trạng thái Online của người dùng khỏi hệ thống Redis Presence.
   *
   * @param client Socket client vừa ngắt kết nối
   */
  async handleDisconnect(client: Socket) {
    const user = client.data?.user;
    if (user && user.sub) {
      await this.redisService.removePresence(user.sub, client.id);
    }
    this.logger.log(`Client disconnected: ${client.id}`);
  }

  /**
   * Phát sự kiện tới một gia đình cụ thể
   * @param familyId ID của gia đình
   * @param event Tên sự kiện (VD: 'chore_submitted')
   * @param payload Dữ liệu đính kèm
   */
  emitToFamily(familyId: string, event: string, payload: any) {
    this.logger.log(`Emitting event '${event}' to family room '${familyId}'`);
    if (familyId) {
      this.server.to(familyId).emit(event, payload);
    }
  }

  // =========================================================================
  // HELPER METHODS FOR CHAT SERVICE (REST API CALLS THIS)
  // =========================================================================

  /**
   * Phát sự kiện (Broadcast) tin nhắn mới tới toàn bộ thành viên đang online trong Thread.
   * Phương thức này được gọi bởi ChatService sau khi lưu tin nhắn thành công vào CSDL.
   *
   * @param threadId - ID của luồng chat (VD: FAMILY#123 hoặc USER#A_USER#B)
   * @param messageData - Toàn bộ dữ liệu của tin nhắn vừa tạo
   */
  broadcastNewMessage(threadId: string, messageData: any) {
    this.server.to(`thread:${threadId}`).emit('receive_message', messageData);

    if (!threadId.startsWith('FAMILY_') && threadId.includes('_')) {
      const userIds = threadId.split('_');
      userIds.forEach((uId) => {
        this.server.to(`USER#${uId}`).emit('receive_message', messageData);
      });
    }
  }

  /**
   * Phát sự kiện cập nhật trạng thái "đang gõ phím" tới các thành viên khác trong Thread.
   *
   * @param threadId - ID của luồng chat
   * @param userId - ID của người đang gõ phím
   * @param isTyping - Trạng thái: true (đang gõ), false (ngừng gõ)
   */
  broadcastUserTyping(threadId: string, userId: string, isTyping: boolean) {
    this.server
      .to(`thread:${threadId}`)
      .emit('user_typing', { userId, isTyping });
  }

  /**
   * Phát sự kiện cập nhật trạng thái tin nhắn (VD: Đã đọc).
   * Giúp Client hiển thị icon "Seen" theo thời gian thực.
   *
   * @param threadId - ID của luồng chat
   * @param userId - ID của người vừa xem tin nhắn
   * @param messageId - ID của tin nhắn cuối cùng được xem
   */
  broadcastMessageRead(threadId: string, userId: string, messageId: string) {
    this.server
      .to(`thread:${threadId}`)
      .emit('message_status_update', { userId, messageId, status: 'READ' });

    if (!threadId.startsWith('FAMILY_') && threadId.includes('_')) {
      const userIds = threadId.split('_');
      userIds.forEach((uId) => {
        this.server
          .to(`USER#${uId}`)
          .emit('message_status_update', { userId, messageId, status: 'READ' });
      });
    }
  }

  /**
   * Phát sự kiện khi danh sách ghim tin nhắn thay đổi (Ghim / Tháo ghim).
   *
   * @param threadId - ID của luồng chat
   * @param pinnedMessageIds - Mảng chứa các ID tin nhắn đang được ghim
   */
  broadcastMessagePinned(threadId: string, pinnedMessageIds: string[]) {
    this.server
      .to(`thread:${threadId}`)
      .emit('message_pinned_update', { pinnedMessageIds });
  }

  // =========================================================================
  // SOCKET EVENT LISTENERS (FROM CLIENT)
  // =========================================================================

  /**
   * Lắng nghe sự kiện 'typing' trực tiếp từ phía Client.
   * Tự động Broadcast trạng thái gõ phím này tới những người dùng khác trong Thread
   * (Ngoại trừ chính người gửi nhờ `client.broadcast.to`).
   *
   * @param payload - Payload chứa threadId và trạng thái isTyping
   * @param client - Socket kết nối của người gửi để xác định danh tính (userId)
   */
  @SubscribeMessage('typing')
  handleTyping(
    @MessageBody() payload: { threadId: string; isTyping: boolean },
    @ConnectedSocket() client: Socket,
  ) {
    if (!payload || typeof payload.threadId !== 'string') return;
    const user = client.data?.user;
    if (!user) return;
    client.broadcast.to(`thread:${payload.threadId}`).emit('user_typing', {
      userId: user.sub,
      isTyping: payload.isTyping,
    });
    if (
      !payload.threadId.startsWith('FAMILY_') &&
      payload.threadId.includes('_')
    ) {
      const userIds = payload.threadId.split('_');
      userIds.forEach((uId) => {
        if (uId !== user.sub) {
          client.broadcast.to(`USER#${uId}`).emit('user_typing', {
            userId: user.sub,
            isTyping: payload.isTyping,
          });
        }
      });
    }
  }

  /**
   * Cập nhật vị trí GPS (Live Tracking) của người dùng liên tục.
   * Dữ liệu được lưu vào PostgreSQL (Bảng User) và Broadcast cho mọi người trong gia đình.
   *
   * @param payload Tọa độ Kinh độ (lng) - Vĩ độ (lat)
   * @param client Kết nối Socket của người gửi
   */
  @SubscribeMessage('update_location')
  async handleLocationUpdate(
    @MessageBody() payload: { lat: number; lng: number },
    @ConnectedSocket() client: Socket,
  ) {
    const user = client.data?.user;
    if (!user || !user.familyId) return;

    const timestamp = new Date().toISOString();

    // Lưu đè vào PostgreSQL User profile
    await this.prisma.user.update({
      where: { id: user.sub },
      data: {
        lastLocation: {
          lat: payload.lat,
          lng: payload.lng,
          updatedAt: timestamp,
        },
      },
    });

    // Dùng client.broadcast để phát cho tất cả trừ người gửi
    client.broadcast.to(user.familyId).emit('location_updated', {
      userId: user.sub,
      lat: payload.lat,
      lng: payload.lng,
      timestamp,
    });
  }
}
