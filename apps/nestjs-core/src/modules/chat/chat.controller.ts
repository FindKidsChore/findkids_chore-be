import {
  Controller,
  Get,
  Post,
  Put,
  Body,
  Param,
  Query,
  UseGuards,
  HttpCode,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery,
} from '@nestjs/swagger';
import { ChatService } from './chat.service';
import {
  SendMessageDto,
  ChatThreadResponseDto,
  ChatMessageResponseDto,
  MarkAsReadDto,
  InternalSystemMessageDto,
} from './dto/chat.dto';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ChatThreadGuard } from './chat-thread.guard';

@ApiTags('Chat')
@ApiResponse({
  status: 403,
  description:
    'Current thread membership required; deleted peer threads are read-only',
})
@Controller('api/v1/chat')
export class ChatController {
  constructor(private readonly chatService: ChatService) {}
  /**
   * API: GET /api/v1/chat/threads
   * Lấy danh sách toàn bộ các luồng chat (cá nhân và nhóm) của người dùng hiện tại
   */
  @Get('threads')
  @UseGuards(JwtAuthGuard, ChatThreadGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Lấy danh sách các luồng chat của người dùng' })
  @ApiResponse({
    status: 200,
    description: 'Trả về mảng danh sách các luồng chat',
    type: [ChatThreadResponseDto],
  })
  async getThreads(@CurrentUser() user: any) {
    return this.chatService.getThreads(user.id);
  }

  /**
   * API: GET /api/v1/chat/threads/:threadId/messages
   * Phân trang danh sách tin nhắn của một luồng chat cụ thể
   */
  @Get('threads/:threadId/messages')
  @UseGuards(JwtAuthGuard, ChatThreadGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Lấy danh sách tin nhắn trong một luồng chat' })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Số lượng tin nhắn trả về (mặc định 20)',
  })
  @ApiQuery({
    name: 'lastKey',
    required: false,
    type: String,
    description: 'Khóa phân trang (ID tin nhắn cuối cùng của trang trước)',
  })
  @ApiResponse({
    status: 200,
    description: 'Trả về mảng danh sách tin nhắn cùng khóa phân trang',
    type: [ChatMessageResponseDto],
  })
  async getMessages(
    @Param('threadId') threadId: string,
    @Query('limit') limit?: number,
    @Query('lastKey') lastKey?: string,
  ) {
    return this.chatService.getMessages(
      threadId,
      limit ? Number(limit) : 20,
      lastKey,
    );
  }

  /**
   * API: POST /api/v1/chat/threads/:threadId/messages
   * Gửi một tin nhắn mới vào luồng chat
   */
  @Post('threads/:threadId/messages')
  @UseGuards(JwtAuthGuard, ChatThreadGuard)
  @ApiBearerAuth()
  @HttpCode(201)
  @ApiOperation({ summary: 'Gửi tin nhắn vào luồng chat' })
  @ApiResponse({
    status: 201,
    description: 'Gửi tin nhắn thành công, trả về thông tin tin nhắn vừa gửi',
    type: ChatMessageResponseDto,
  })
  async sendMessage(
    @CurrentUser() user: any,
    @Param('threadId') threadId: string,
    @Body() dto: SendMessageDto,
  ) {
    return this.chatService.sendMessage(
      user.id,
      threadId,
      dto.content,
      dto.type,
      dto.metadata,
      dto.replyToMessageId,
    );
  }

  /**
   * API: PUT /api/v1/chat/threads/:threadId/read
   * Đánh dấu toàn bộ tin nhắn trong luồng là đã đọc đối với người dùng hiện tại
   */
  @Put('threads/:threadId/read')
  @UseGuards(JwtAuthGuard, ChatThreadGuard)
  @ApiBearerAuth()
  @HttpCode(200)
  @ApiOperation({ summary: 'Đánh dấu toàn bộ tin nhắn trong luồng là đã đọc' })
  @ApiResponse({
    status: 200,
    description: 'Đã cập nhật trạng thái đã đọc thành công',
  })
  async markAsRead(
    @CurrentUser() user: any,
    @Param('threadId') threadId: string,
    @Body() dto: MarkAsReadDto,
  ) {
    return this.chatService.markAsRead(user.id, threadId, dto.messageId);
  }

  /**
   * API: PUT /api/v1/chat/threads/:threadId/promises/:messageId/achieve
   * Đánh dấu thủ công một lời hứa là hoàn thành (dành cho Phụ huynh)
   */
  @Put('threads/:threadId/promises/:messageId/achieve')
  @UseGuards(JwtAuthGuard, ChatThreadGuard)
  @ApiBearerAuth()
  @HttpCode(200)
  @ApiOperation({
    summary: 'Đánh dấu lời hứa đã hoàn thành (Dành cho Phụ huynh)',
  })
  @ApiResponse({
    status: 200,
    description: 'Đã cập nhật trạng thái thành công',
  })
  async achievePromise(
    @CurrentUser() user: any,
    @Param('threadId') threadId: string,
    @Param('messageId') messageId: string,
  ) {
    // Trong thực tế cần RoleGuard để chỉ PARENT mới được gọi
    // if (user.role !== 'PARENT') throw new ForbiddenException();

    return this.chatService.achievePromise(threadId, messageId);
  }

  /**
   * API: PUT /api/v1/chat/threads/:threadId/messages/:messageId/pin
   * Tính năng Advanced UX: Ghim hoặc tháo ghim tin nhắn
   */
  @Put('threads/:threadId/messages/:messageId/pin')
  @UseGuards(JwtAuthGuard, ChatThreadGuard)
  @ApiBearerAuth()
  @HttpCode(200)
  @ApiOperation({
    summary: 'Ghim hoặc tháo ghim tin nhắn',
  })
  @ApiResponse({
    status: 200,
    description: 'Trả về danh sách ID các tin nhắn đang được ghim',
    type: [String],
  })
  async togglePinMessage(
    @Param('threadId') threadId: string,
    @Param('messageId') messageId: string,
  ) {
    return this.chatService.togglePinMessage(threadId, messageId);
  }

  /**
   * API: POST /api/v1/chat/internal/system-message
   * Endpoint nội bộ dùng cho microservice khác (worker) gửi thông báo vào chat (Recap).
   * Do gọi ở localhost nên tạm thời không check Auth.
   */
  @Post('internal/system-message')
  @HttpCode(201)
  @ApiOperation({ summary: 'Nội bộ: Gửi tin nhắn hệ thống vào phòng chat' })
  async sendSystemMessage(@Body() dto: InternalSystemMessageDto) {
    return this.chatService.sendMessage(
      'SYSTEM',
      `FAMILY_${dto.familyId}`,
      dto.content,
      'SYSTEM',
    );
  }
}
