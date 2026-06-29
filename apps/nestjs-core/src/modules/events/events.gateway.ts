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

  constructor(private readonly jwtService: JwtService) {}

  afterInit() {
    this.logger.log('Socket.io Gateway Initialized');
  }

  handleConnection(client: Socket) {
    try {
      const token =
        client.handshake.auth?.token ||
        client.handshake.headers?.authorization?.split(' ')[1];

      if (!token) {
        throw new UnauthorizedException('Token not provided');
      }

      // 2. Xác thực JWT Token
      // Trong môi trường thực tế, nên dùng ConfigService để lấy secret,
      // ở đây tạm dùng process.env.JWT_SECRET hoặc config mặc định nếu chưa import ConfigService vào context này.
      const payload = this.jwtService.verify(token, {
        secret: process.env.JWT_SECRET || 'fallback_secret_key_change_me',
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
    this.server.to(familyId).emit(event, payload);
    this.logger.debug(`Emitted ${event} to family ${familyId}`);
  }

  /**
   * Nhận tin nhắn chat từ Client và broadcast cho toàn bộ Gia đình.
   */
  @SubscribeMessage('send_message')
  handleChatMessage(
    @MessageBody() payload: { text: string; timestamp: string },
    @ConnectedSocket() client: Socket,
  ) {
    const user = client.data.user;
    if (!user || !user.familyId) return;

    // Phát lại cho mọi người trong room
    this.server.to(user.familyId).emit('receive_message', {
      senderId: user.sub,
      senderName: user.name || 'Unknown',
      text: payload.text,
      timestamp: payload.timestamp || new Date().toISOString(),
    });
  }

  /**
   * Cập nhật vị trí GPS (Live Tracking)
   */
  @SubscribeMessage('update_location')
  handleLocationUpdate(
    @MessageBody() payload: { lat: number; lng: number },
    @ConnectedSocket() client: Socket,
  ) {
    const user = client.data.user;
    if (!user || !user.familyId) return;

    // Dùng client.broadcast để phát cho tất cả trừ người gửi
    client.broadcast.to(user.familyId).emit('location_updated', {
      userId: user.sub,
      lat: payload.lat,
      lng: payload.lng,
      timestamp: new Date().toISOString(),
    });
  }
}
