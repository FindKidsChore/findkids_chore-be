import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

/**
 * Schema cho payload gửi tin nhắn mới
 */
export const SendMessageSchema = z.object({
  content: z
    .string()
    .min(1, 'Nội dung tin nhắn không được để trống')
    .describe('Nội dung tin nhắn'),
  type: z
    .enum(['TEXT', 'IMAGE', 'PROMISE', 'SYSTEM'])
    .default('TEXT')
    .describe('Loại tin nhắn (mặc định là TEXT)'),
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
  lastMessageAt: z
    .string()
    .optional()
    .describe('Thời gian gửi tin nhắn cuối cùng (ISO String)'),
  unreadCount: z
    .number()
    .default(0)
    .describe('Số lượng tin nhắn chưa đọc của người dùng hiện tại'),
});

export class ChatThreadResponseDto extends createZodDto(ChatThreadSchema) {}

/**
 * Schema cho dữ liệu trả về của một tin nhắn cụ thể
 */
export const ChatMessageSchema = z.object({
  messageId: z.string().describe('ID của tin nhắn'),
  senderId: z.string().describe('ID của người gửi'),
  content: z.string().describe('Nội dung tin nhắn'),
  type: z.string().describe('Loại tin nhắn (TEXT, IMAGE, vv.)'),
  status: z
    .string()
    .describe('Trạng thái gửi tin nhắn (SENT, DELIVERED, READ)'),
  createdAt: z.string().describe('Thời gian tạo tin nhắn (ISO String)'),
});

export class ChatMessageResponseDto extends createZodDto(ChatMessageSchema) {}

/**
 * Schema cho request đánh dấu đã đọc
 */
export const MarkAsReadSchema = z.object({
  messageId: z.string().describe('ID của tin nhắn cuối cùng người dùng đã đọc'),
});

export class MarkAsReadDto extends createZodDto(MarkAsReadSchema) {}
