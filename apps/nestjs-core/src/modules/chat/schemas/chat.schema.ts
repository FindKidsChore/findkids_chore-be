import { Schema } from 'dynamoose';

export const CHAT_MODEL_NAME = 'findkids_chat';

/**
 * Lược đồ (Schema) DynamoDB cho Chat theo mô hình Single-Table Design.
 * Toàn bộ dữ liệu của Chat (Thread Meta, Message, User Status) sẽ nằm chung trong bảng này.
 * Bảng: FindKids_Chat
 */
export const ChatSchema = new Schema(
  {
    pk: {
      type: String,
      hashKey: true,
      required: true,
      // Định dạng:
      // THREAD#<threadId> (Cho Message và Thread Meta)
      // USER#<userId> (Cho User Status)
    },
    sk: {
      type: String,
      rangeKey: true,
      required: true,
      // Định dạng:
      // MSG#<timestamp>#<messageId> (Cho Message)
      // META# (Cho Thread Meta)
      // THREAD#<threadId> (Cho User Status)
    },

    // ==========================================
    // Attributes cho Message (Tin nhắn)
    // ==========================================
    senderId: {
      type: String,
      required: false, // ID của người gửi tin nhắn (bắt buộc đối với Record Message)
    },
    content: {
      type: String,
      required: false, // Nội dung tin nhắn text hoặc URL ảnh (Tin nhắn ảnh có thể không có text)
    },
    type: {
      type: String,
      enum: ['TEXT', 'IMAGE', 'AUDIO', 'VIDEO', 'PROMISE', 'SYSTEM'],
      required: false, // Phân loại tin nhắn (TEXT: chữ, IMAGE: ảnh minh chứng, PROMISE: thưởng, SYSTEM: hệ thống báo cáo)
    },
    status: {
      type: String,
      enum: ['SENT', 'DELIVERED', 'READ'],
      required: false, // Trạng thái của tin nhắn (Đã gửi, Đã nhận, Đã đọc)
    },
    metadata: {
      type: Object,
      required: false, // Dữ liệu mở rộng (VD: targetStars, promise status)
    },
    replyToMessageId: {
      type: String,
      required: false, // ID của tin nhắn được phản hồi (Reply)
    },

    // ==========================================
    // Attributes cho Thread Meta (META#) - Dữ liệu chung của đoạn chat
    // ==========================================
    lastMessage: {
      type: String,
      required: false, // Nội dung tin nhắn cuối cùng (dùng để hiển thị ngoài danh sách chat)
    },
    lastMessageSenderId: {
      type: String,
      required: false, // ID của người gửi tin nhắn cuối cùng
    },
    lastMessageAt: {
      type: String,
      required: false, // Thời gian gửi tin nhắn cuối (ISO String) để sắp xếp danh sách chat
    },
    pinnedPromiseId: {
      type: String,
      required: false, // ID của tin nhắn PROMISE đang ghim
    },
    activePromiseIds: {
      type: Set,
      schema: [String],
      required: false, // Danh sách ID các lời hứa đang hoạt động (để tối ưu truy vấn Event-Driven)
    },
    promiseTargetStars: {
      type: Number,
      required: false, // (Legacy) Số sao mục tiêu của lời hứa
    },
    pinnedMessageIds: {
      type: Set,
      schema: [String],
      required: false, // Danh sách ID các tin nhắn được ghim thông thường
    },

    // ==========================================
    // Attributes cho User Status (USER#<userId>) - Dữ liệu cá nhân của từng user
    // ==========================================
    unreadCount: {
      type: Number,
      required: false, // Số lượng tin nhắn chưa đọc của user này trong thread
    },
    lastReadMessageId: {
      type: String,
      required: false, // ID của tin nhắn cuối cùng mà user này đã đọc (dùng để sync trạng thái đọc)
    },

    // ==========================================
    // Các trường dùng chung khác (có thể nằm ở User Status hoặc Thread Meta tùy query)
    // ==========================================
    isGroup: {
      type: Boolean,
      required: false, // Cờ xác định đây là chat nhóm (true) hay chat 1-1 (false)
    },
    threadName: {
      type: String,
      required: false, // Tên của đoạn chat (chỉ dùng cho chat nhóm, chat 1-1 sẽ lấy tên đối phương)
    },
    threadAvatar: {
      type: String,
      required: false, // URL ảnh đại diện của đoạn chat (chủ yếu dùng cho chat nhóm)
    },
  },
  {
    timestamps: true, // Tự động thêm createdAt và updatedAt
  },
);
