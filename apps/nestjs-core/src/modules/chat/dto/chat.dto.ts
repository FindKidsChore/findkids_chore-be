import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

export const InternalSystemMessageSchema = z.object({
  familyId: z.string().describe('ID của gia đình (để tạo threadId FAMILY_...)'),
  content: z.string().describe('Nội dung tin nhắn hệ thống'),
});

export class InternalSystemMessageDto extends createZodDto(
  InternalSystemMessageSchema,
) {}

export const PromiseConditionSchema = z.object({
  type: z.enum(['STAR_TARGET', 'SPECIFIC_CHORE', 'CHORE_COUNT', 'MANUAL']),
  targetValue: z
    .number()
    .optional()
    .describe('Dùng cho STAR_TARGET hoặc CHORE_COUNT'),
  choreId: z.string().optional().describe('Dùng cho SPECIFIC_CHORE'),
  currentProgress: z.number().default(0).optional(),
});

export const PromiseMetadataSchema = z.object({
  status: z.enum(['ACTIVE', 'ACHIEVED', 'FAILED']).default('ACTIVE'),
  deadline: z.string().optional().describe('Thời hạn của lời hứa (ISO)'),
  reward: z.string().optional().describe('Phần thưởng'),
  condition: PromiseConditionSchema,
});

/**
 * Schema cho payload gửi tin nhắn mới
 */
export const SendMessageSchema = z.object({
  content: z
    .string()
    .min(1, 'Nội dung tin nhắn không được để trống')
    .describe('Nội dung tin nhắn'),
  type: z
    .enum(['TEXT', 'IMAGE', 'AUDIO', 'VIDEO', 'PROMISE', 'SYSTEM'])
    .default('TEXT')
    .describe('Loại tin nhắn (mặc định là TEXT)'),
  metadata: z
    .union([PromiseMetadataSchema, z.any()])
    .optional()
    .describe(
      'Dữ liệu meta đính kèm (Bắt buộc dùng PromiseMetadataSchema nếu type=PROMISE)',
    ),
  replyToMessageId: z
    .string()
    .optional()
    .describe('ID của tin nhắn được phản hồi (nếu có)'),
});

export class SendMessageDto extends createZodDto(SendMessageSchema) {}

/**
 * Schema cho dữ liệu trả về của một luồng chat (Thread)
 */
export const ChatThreadSchema = z.object({
  threadId: z.string().describe('ID của luồng chat'),
  threadName: z.string().optional().describe('Tên luồng chat (nếu có)'),
  threadAvatar: z
    .string()
    .optional()
    .describe('Ảnh đại diện của luồng chat (nếu có)'),
  isGroup: z
    .boolean()
    .default(false)
    .describe('Cờ đánh dấu là chat nhóm hay chat cá nhân'),
  lastMessage: z.string().optional().describe('Nội dung tin nhắn cuối cùng'),
  lastMessageSenderId: z
    .string()
    .optional()
    .describe('ID người gửi tin nhắn cuối cùng'),
  lastMessageAt: z
    .string()
    .optional()
    .describe('Thời gian gửi tin nhắn cuối cùng (ISO String)'),
  unreadCount: z
    .number()
    .default(0)
    .describe('Số lượng tin nhắn chưa đọc của người dùng hiện tại'),
  pinnedMessageIds: z
    .array(z.string())
    .optional()
    .describe('Danh sách ID các tin nhắn được ghim'),
});

export class ChatThreadResponseDto extends createZodDto(ChatThreadSchema) {}

/**
 * Schema cho dữ liệu trả về của một tin nhắn cụ thể
 */
export const ChatMessageSchema = z.object({
  messageId: z.string().describe('ID của tin nhắn'),
  senderId: z.string().describe('ID của người gửi'),
  content: z.string().describe('Nội dung tin nhắn'),
  type: z
    .string()
    .describe('Loại tin nhắn (TEXT, IMAGE, PROMISE, SYSTEM, vv.)'),
  status: z
    .string()
    .describe('Trạng thái gửi tin nhắn (SENT, DELIVERED, READ)'),
  createdAt: z.string().describe('Thời gian tạo tin nhắn (ISO String)'),
  metadata: z
    .record(z.string(), z.any())
    .optional()
    .describe('Dữ liệu meta đính kèm'),
  replyToMessageId: z
    .string()
    .optional()
    .describe('ID của tin nhắn được phản hồi'),
});

export class ChatMessageResponseDto extends createZodDto(ChatMessageSchema) {}

/**
 * Schema cho request đánh dấu đã đọc
 */
export const MarkAsReadSchema = z.object({
  messageId: z.string().describe('ID của tin nhắn cuối cùng người dùng đã đọc'),
});

export class MarkAsReadDto extends createZodDto(MarkAsReadSchema) {}
