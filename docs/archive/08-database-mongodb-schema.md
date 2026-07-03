# Kế hoạch Thiết kế Database: MongoDB (Mongoose Schema)

Tài liệu này định nghĩa cấu trúc của các Collections trong **MongoDB**. MongoDB được sử dụng để lưu trữ các dữ liệu phi cấu trúc, dữ liệu có tốc độ tăng trưởng nhanh và kích thước lớn (như Bảng tin Locket, Tin nhắn Chat, Logs của AI). Các schema này sẽ được triển khai bằng `Mongoose` bên phía NestJS.

## 1. Social Feed Collections (Mạng xã hội & Locket)

### 1.1. Collection `FeedPost` (Bài đăng)

Bảng tin (Feed) kiểu Locket, hiển thị dưới dạng cuộn dọc các bức ảnh lớn.

```typescript
import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document } from "mongoose";

export type FeedPostDocument = FeedPost & Document;

export enum PostType {
  CHORE_PROOF = "chore_proof",
  ACHIEVEMENT = "achievement",
}

@Schema({ timestamps: true })
export class FeedPost {
  @Prop({ required: true, index: true })
  familyId: string; // uuid từ PostgreSQL

  @Prop({ required: true })
  userId: string; // uuid của người đăng (Trẻ hoặc Bố mẹ)

  @Prop({ required: true, enum: PostType })
  postType: PostType;

  @Prop({ required: true })
  imageUrl: string; // URL ảnh full-size

  @Prop()
  content?: string; // Text đi kèm (VD: "Bé đã rửa bát xong!")

  @Prop({ type: Object, default: {} })
  metadata?: any; // Lưu thông tin bổ sung (VD: ID của huy hiệu nếu postType = achievement)
}

export const FeedPostSchema = SchemaFactory.createForClass(FeedPost);
```

### 1.2. Collection `FeedReaction` (Thả cảm xúc)

Quản lý các lượt thả tim, vỗ tay liên tục (sủi bọt) trên từng bức ảnh.

```typescript
@Schema({ timestamps: true })
export class FeedReaction {
  @Prop({ required: true, index: true })
  postId: string; // Liên kết tới FeedPost._id

  @Prop({ required: true })
  userId: string; // Người thả react

  @Prop({ required: true })
  emoji: string; // VD: '❤️', '🔥', '🌟'

  @Prop({ default: 1 })
  count: number; // Tích lũy số lần bấm liên tục trong 1 phiên
}

export const FeedReactionSchema = SchemaFactory.createForClass(FeedReaction);
```

## 2. Community Collections (Cộng đồng Phụ huynh)

### 2.1. Collection `CommunityPost`

Bảng tin chia sẻ kinh nghiệm nuôi dạy con hoặc khoe thành tích ra toàn cầu. Khác với `FeedPost`, bảng này KHÔNG bị giới hạn bởi `familyId`.

```typescript
@Schema({ timestamps: true })
export class CommunityPost {
  @Prop({ required: true })
  authorId: string; // uuid của Phụ huynh đăng bài

  @Prop({ required: true })
  title: string;

  @Prop({ required: true })
  content: string;

  @Prop()
  imageUrl?: string;

  @Prop({ default: 0 })
  likesCount: number;

  @Prop({ default: 0 })
  commentsCount: number;
}

export const CommunityPostSchema = SchemaFactory.createForClass(CommunityPost);
```

### 2.2. Collection `CommunityComment`

```typescript
@Schema({ timestamps: true })
export class CommunityComment {
  @Prop({ required: true, index: true })
  postId: string; // Liên kết tới CommunityPost._id

  @Prop({ required: true })
  authorId: string; // Người bình luận

  @Prop({ required: true })
  content: string;
}

export const CommunityCommentSchema =
  SchemaFactory.createForClass(CommunityComment);
```

## 3. Chat Collections (Phòng trò chuyện Gia đình)

### 2.1. Collection `ChatMessage`

Lưu trữ tin nhắn nội bộ của gia đình. MongoDB rất phù hợp vì tin nhắn có thể chứa nhiều loại nội dung (Text, Audio, Sticker, Brag Card) mà không cần cấu trúc bảng cứng nhắc.

```typescript
export enum MessageType {
  TEXT = "text",
  VOICE = "voice",
  STICKER = "sticker",
  BRAG_CARD = "brag_card",
}

@Schema({ timestamps: true })
export class ChatMessage {
  @Prop({ required: true, index: true })
  familyId: string; // Gộp chung phòng chat theo gia đình

  @Prop({ required: true })
  senderId: string; // Người gửi

  @Prop({ required: true, enum: MessageType })
  messageType: MessageType;

  @Prop()
  contentUrl?: string; // URL của file âm thanh (voice) hoặc nội dung text

  @Prop({ type: Object })
  metadata?: any; // Lưu thông tin thẻ Brag (VD: Hình ảnh huy hiệu, số sao)
}

export const ChatMessageSchema = SchemaFactory.createForClass(ChatMessage);
```

## 4. AI Logs & Analytics Collections

### 4.1. Collection `AiProcessLog`

Lưu lại lịch sử phân tích của FastAPI (YOLO). Dữ liệu này rất lớn (chứa array các tọa độ bounding box) nên KHÔNG ĐƯỢC lưu trong PostgreSQL để tránh làm chậm hệ thống thanh toán/ví sao.

```typescript
@Schema({ timestamps: true })
export class AiProcessLog {
  @Prop({ required: true, index: true })
  choreId: string; // Liên kết với AssignedChore bên PG

  @Prop({ required: true })
  originalImageUrl: string; // URL ảnh gốc bé nộp

  @Prop({ required: true })
  confidenceScore: number; // Độ tin cậy (0 - 100)

  @Prop({ type: [Object] })
  boundingBoxes: Array<{
    label: string; // VD: "messy_bed"
    confidence: number;
    x: number;
    y: number;
    w: number;
    h: number;
  }>;

  @Prop()
  processedImageUrl?: string; // Ảnh sau khi AI đã vẽ ô vuông (nếu có)

  @Prop({ default: false })
  isManuallyOverridden: boolean; // Phụ huynh có can thiệp sửa kết quả của AI không?
}

export const AiProcessLogSchema = SchemaFactory.createForClass(AiProcessLog);
```
