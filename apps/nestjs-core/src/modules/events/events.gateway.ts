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
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  ChatMessage,
  ChatMessageDocument,
} from './schemas/chat-message.schema';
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
    @InjectModel(ChatMessage.name)
    private readonly chatMessageModel: Model<ChatMessageDocument>,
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
      const decoded = this.jwtService.decode(token) as any;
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

      // 3. Gắn user vào client socket để truy xuất sau này
      client.data.user = payload;
      const familyId = payload.familyId;

      // 4. Chia Room theo familyId (Mọi thành viên trong nhà sẽ nhận event chung nếu cần)
      if (familyId) {
        client.join(familyId);
        this.logger.log(`Client ${client.id} joined room ${familyId}`);
      }

      this.logger.log(`Client connected: ${client.id} (User: ${payload.sub})`);
    } catch (error) {
      this.logger.error(`Connection rejected: ${error.message}`);
      client.disconnect();
    }
  }

  handleDisconnect(client: Socket) {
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
    // Also emit broadcast so clients connected without room join receive it
    this.server.emit(event, { ...payload, familyId });
  }

  /**
   * Nhận tin nhắn chat từ Client (người dùng) và Broadcast cho toàn bộ thành viên trong Gia đình.
   * Kết hợp lưu trữ MongoDB (Lưu dữ liệu cấu trúc linh hoạt) và phát sóng Real-time.
   *
   * @param payload Nội dung tin nhắn và thời gian
   * @param client Kết nối Socket của người gửi
   */
  @SubscribeMessage('send_message')
  async handleChatMessage(
    @MessageBody() payload: { text: string; timestamp: string },
    @ConnectedSocket() client: Socket,
  ) {
    const user = client.data.user;
    if (!user || !user.familyId) return;

    // Lưu vào MongoDB
    await this.chatMessageModel.create({
      familyId: user.familyId,
      senderId: user.sub,
      senderName: user.name || 'Unknown',
      content: payload.text,
      metadata: { timestamp: payload.timestamp || new Date().toISOString() },
    });

    // Phát lại cho mọi người trong room
    this.server.to(user.familyId).emit('receive_message', {
      senderId: user.sub,
      senderName: user.name || 'Unknown',
      text: payload.text,
      timestamp: payload.timestamp || new Date().toISOString(),
    });
  }

  /**
   * Cập nhật vị trí GPS (Live Tracking) của người dùng liên tục.
   * Thay vì gọi REST API tốn kém, Client push qua Socket để giảm tải băng thông và Overhead.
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
    const user = client.data.user;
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
