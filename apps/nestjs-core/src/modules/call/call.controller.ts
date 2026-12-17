import {
  Controller,
  Get,
  Query,
  UseGuards,
  Req,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  Param,
  Post,
  HttpCode,
} from '@nestjs/common';
import { CallService } from './call.service';
import { ChatService } from '../chat/chat.service';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiQuery,
  ApiResponse,
  ApiOkResponse,
  ApiParam,
} from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { RedisService } from '../../shared/redis/redis.service';
import { RateLimited } from '../../common/rate-limit/rate-limit.decorator';
import { ZodValidationPipe } from 'nestjs-zod';
import { EventsGateway } from '../events/events.gateway';
import {
  CallActionParamsDto,
  CallRejectResponseDto,
} from './dto/call-action.dto';

/**
 * CallController
 * Cung cấp các REST API cho tính năng Giao tiếp thời gian thực (WebRTC Video/Audio).
 * Được bảo mật nghiêm ngặt thông qua JwtAuthGuard và kiểm tra phân quyền (Zero Trust).
 */
@ApiTags('Chat Call (WebRTC)')
@Controller('chat/call')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class CallController {
  constructor(
    private readonly callService: CallService,
    private readonly chatService: ChatService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly events: EventsGateway,
  ) {}

  /** Reject an invitation using authenticated HTTP, including while the app's
   * Socket connection is suspended on the lock screen. Repeats are safe. */
  @Post(':callId/reject')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Reject an incoming call without requiring a Socket connection',
  })
  @ApiParam({
    name: 'callId',
    schema: { type: 'string', minLength: 8, maxLength: 128 },
  })
  @ApiOkResponse({ type: CallRejectResponseDto })
  @ApiResponse({ status: 400, description: 'Invalid call identifier' })
  @ApiResponse({ status: 401, description: 'Authentication required' })
  @ApiResponse({
    status: 403,
    description: 'Only an invited user in the call family may reject',
  })
  async rejectCall(
    @Req() req: { user: { sub?: string; id?: string; familyId: string } },
    @Param(new ZodValidationPipe(CallActionParamsDto))
    params: CallActionParamsDto,
  ): Promise<CallRejectResponseDto> {
    return this.events.rejectCallForUser(params.callId, {
      sub: req.user.sub || req.user.id || '',
      familyId: req.user.familyId,
    });
  }

  @Get('session/:callId')
  @ApiOperation({ summary: 'Khôi phục trạng thái một phiên cuộc gọi' })
  async getSession(@Req() req: any, @Param('callId') callId: string) {
    const raw = await this.redis.get(`call:session:${callId}`);
    if (!raw) throw new NotFoundException('Cuộc gọi đã kết thúc hoặc hết hạn');

    const call = JSON.parse(raw) as {
      callId: string;
      threadId: string;
      roomName: string;
      callerId: string;
      callerName: string;
      callerAvatarUrl?: string;
      targetUserIds: string[];
      callType: 'AUDIO' | 'VIDEO';
      callMode: 'DIRECT' | 'GROUP';
      status: 'RINGING' | 'CONNECTED';
      createdAt: string;
    };
    const participantId = req.user.sub || req.user.id;
    if (
      call.callerId !== participantId &&
      !call.targetUserIds.includes(participantId)
    ) {
      throw new ForbiddenException('Bạn không thuộc phiên cuộc gọi này');
    }
    return call;
  }

  @Get('history')
  @ApiOperation({ summary: 'Lấy lịch sử cuộc gọi của người dùng hiện tại' })
  async getHistory(@Req() req: any, @Query('limit') limit?: string) {
    const participantId = req.user.sub || req.user.id;
    const take = Math.min(Math.max(Number(limit) || 30, 1), 100);
    return this.prisma.callLog.findMany({
      where: {
        familyId: req.user.familyId,
        OR: [
          { callerId: participantId },
          { targetUserIds: { has: participantId } },
        ],
      },
      orderBy: { startedAt: 'desc' },
      take,
    });
  }

  /**
   * API Endpoint: GET /chat/call/token
   *
   * Nhiệm vụ: Cấp phát Token để người dùng được phép tham gia vào phòng gọi LiveKit.
   * Luồng bảo mật (Security Flow):
   * 1. Xác thực danh tính User thông qua JWT Guard.
   * 2. Kiểm tra phòng gọi (Thread) có thực sự tồn tại trong CSDL hay không.
   * 3. Áp dụng Zero Trust: Chặn hoàn toàn các nỗ lực gọi chéo gia đình (Cross-family attack).
   *
   * @param req - Request object chứa Payload của người dùng đã xác thực
   * @param roomName - Tên phòng yêu cầu kết nối (Ví dụ: thread:FAMILY#123)
   * @returns Đối tượng chứa `token` (JWT) và `wsUrl` (URL máy chủ LiveKit)
   * @throws BadRequestException - Nếu thiếu tham số roomName
   * @throws ForbiddenException - Nếu người dùng vi phạm nguyên tắc bảo mật phòng
   */
  @Get('token')
  @RateLimited('callToken')
  @ApiOperation({
    summary: 'Lấy Access Token để tham gia phòng gọi Video/Audio qua LiveKit',
  })
  @ApiQuery({
    name: 'roomName',
    required: true,
    description: 'Tên phòng (ví dụ: thread:FAMILY#123)',
  })
  @ApiResponse({ status: 200, description: 'Token LiveKit và Websocket URL' })
  async getToken(@Req() req: any, @Query('roomName') roomName: string) {
    if (!roomName) {
      throw new BadRequestException('roomName is required');
    }

    const user = req.user;
    const participantName = user.parentAlias || user.name || 'Unknown User';
    // Passport JWT thường lưu userId vào sub
    const participantId = user.sub || user.id;

    // Bóc tách threadId từ roomName (vd: thread:FAMILY#123 -> FAMILY#123)
    const threadId = roomName.startsWith('thread:')
      ? roomName.replace('thread:', '')
      : roomName;

    // 1. Kiểm tra quyền truy cập vào phòng (đã tồn tại trong DynamoDB)
    const isAuthorized = await this.chatService.verifyUserInThread(
      participantId,
      threadId,
    );
    if (!isAuthorized) {
      throw new ForbiddenException(
        'Bạn không có quyền tham gia phòng gọi này hoặc phòng không tồn tại',
      );
    }

    // 2. Bảo mật bổ sung (Zero Trust): Chặn gọi chéo gia đình
    if (threadId.startsWith('FAMILY_')) {
      const familyId = threadId.replace('FAMILY_', '');
      if (user.familyId !== familyId) {
        throw new ForbiddenException(
          'Chỉ có thể tham gia phòng gọi của gia đình mình',
        );
      }
    } else if (threadId.includes('_')) {
      // Chat 1-1 sử dụng định dạng <userId>_<userId> như ChatService.
      const usersInThread = threadId.split('_');
      const targetUserId = usersInThread.find((id) => id !== participantId);

      if (targetUserId) {
        const targetUser = await this.prisma.user.findUnique({
          where: { id: targetUserId },
          select: { familyId: true },
        });

        if (!targetUser || targetUser.familyId !== user.familyId) {
          throw new ForbiddenException(
            'Lỗi bảo mật: Không thể gọi điện cho thành viên ngoài gia đình!',
          );
        }
      }
    }

    const token = await this.callService.generateToken(
      roomName,
      participantName,
      participantId,
    );

    return {
      token,
      wsUrl: this.configService.get<string>('LIVEKIT_URL'),
    };
  }
}
