import {
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AccessToken } from 'livekit-server-sdk';

/**
 * CallService
 * Chịu trách nhiệm tương tác trực tiếp với SDK của LiveKit để cấp phát Access Token.
 * Được sử dụng làm nền tảng cho tính năng Video Call / Audio Call (WebRTC).
 */
@Injectable()
export class CallService {
  private readonly logger = new Logger(CallService.name);

  constructor(private configService: ConfigService) {}

  /**
   * Tạo JWT Access Token để tham gia vào phòng LiveKit.
   * Token này cấp quyền cho user được phép tham gia (roomJoin),
   * truyền dẫn video/audio (canPublish) và nhận luồng dữ liệu (canSubscribe).
   *
   * @param roomName - Tên phòng giao tiếp (VD: FAMILY#123)
   * @param participantName - Tên hiển thị của người tham gia trên UI
   * @param participantId - ID định danh duy nhất của người tham gia (Thường là User ID)
   * @returns Chuỗi JWT Token bảo mật từ LiveKit
   * @throws InternalServerErrorException - Nếu server chưa cấu hình thông tin LiveKit
   */
  async generateToken(
    roomName: string,
    participantName: string,
    participantId: string,
  ): Promise<string> {
    try {
      const apiKey = this.configService.get<string>('LIVEKIT_API_KEY');
      const apiSecret = this.configService.get<string>('LIVEKIT_API_SECRET');

      if (!apiKey || !apiSecret) {
        throw new InternalServerErrorException(
          'LiveKit credentials not configured',
        );
      }

      const at = new AccessToken(apiKey, apiSecret, {
        identity: participantId,
        name: participantName,
        ttl: '5m',
      });

      at.addGrant({
        roomJoin: true,
        room: roomName,
        canPublish: true,
        canSubscribe: true,
      });

      return await at.toJwt();
    } catch (error: any) {
      this.logger.error(`Error generating LiveKit token: ${error.message}`);
      throw new InternalServerErrorException('Lỗi khi tạo token LiveKit');
    }
  }
}
