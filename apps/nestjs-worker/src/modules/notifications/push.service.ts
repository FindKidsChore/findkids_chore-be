import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { initializeApp, cert } from 'firebase-admin/app';
import { getMessaging, MulticastMessage } from 'firebase-admin/messaging';
import { SendPushPayload } from '@findkids/ts-types';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { localizePush } from './localization';
import { buildCallPush } from './call-push';
export type PushDeliveryResult = { accepted: boolean; reason?: string };

@Injectable()
export class PushService implements OnModuleInit {
  private readonly logger = new Logger(PushService.name);
  private isFirebaseInitialized = false;

  constructor(
    private configService: ConfigService,
    private prisma: PrismaService,
  ) {}

  /**
   * Khởi tạo module, đọc cấu hình từ biến môi trường (.env) và khởi tạo Firebase Admin SDK.
   * Yêu cầu các biến: FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY_B64.
   * Nếu thiếu cấu hình, hệ thống sẽ log cảnh báo và chạy ở chế độ MOCK (không gửi thông báo thật).
   */
  onModuleInit() {
    const firebaseProjectId = this.configService.get<string>(
      'FIREBASE_PROJECT_ID',
    );
    const firebaseClientEmail = this.configService.get<string>(
      'FIREBASE_CLIENT_EMAIL',
    );

    // Config này được mã hóa Base64 trong ENV để tránh lỗi ký tự xuống dòng
    const firebasePrivateKeyB64 = this.configService.get<string>(
      'FIREBASE_PRIVATE_KEY_B64',
    );

    if (firebaseProjectId && firebaseClientEmail && firebasePrivateKeyB64) {
      try {
        const privateKey = Buffer.from(firebasePrivateKeyB64, 'base64')
          .toString('utf8')
          .replace(/\\n/g, '\n');

        initializeApp({
          credential: cert({
            projectId: firebaseProjectId,
            clientEmail: firebaseClientEmail,
            privateKey: privateKey,
          }),
        });

        this.isFirebaseInitialized = true;
        this.logger.log('Firebase Admin SDK initialized successfully!');
      } catch (error) {
        this.logger.error(
          'Failed to initialize Firebase Admin SDK',
          error.stack,
        );
      }
    } else {
      this.logger.warn(
        'Firebase configuration is missing in .env. PushService will run in MOCK mode.',
      );
    }
  }

  /**
   * Xử lý lệnh gửi thông báo đẩy (Push Notification) qua dịch vụ Firebase Cloud Messaging (FCM).
   * Dựa vào `userId`, hệ thống sẽ lấy mảng `deviceTokens` từ Database (nơi lưu các token đăng ký FCM của thiết bị).
   * Sau đó gửi theo dạng Multicast.
   *
   * @param payload - Đối tượng chứa thông tin người nhận (userId), tiêu đề (title), nội dung (body) và dữ liệu bổ sung (data).
   * @throws {Error} Ném ra lỗi nếu Firebase từ chối hoặc lỗi đường truyền.
   * @returns {Promise<void>} Hoàn thành khi đã gửi/MOCK thành công.
   */
  async sendPushNotification(
    payload: SendPushPayload,
  ): Promise<PushDeliveryResult> {
    try {
      this.logger.log(
        `Preparing push notification for User ID: ${payload.userId}`,
      );

      // Lấy deviceTokens từ DB
      const user = await this.prisma.user.findUnique({
        where: { id: payload.userId },
        select: {
          deviceTokens: true,
          language: true,
          role: true,
          familyId: true,
          pushNotificationsEnabled: true,
        },
      });

      if (user?.pushNotificationsEnabled === false)
        return { accepted: false, reason: 'DISABLED' };

      if (!user || !user.deviceTokens || user.deviceTokens.length === 0) {
        this.logger.warn(
          `User ${payload.userId} has no device tokens. Push skipped.`,
        );
        return { accepted: false, reason: 'NO_DEVICE' };
      }

      const localized = localizePush(
        payload,
        user.role === 'KID' ? 'vi' : user.language,
      );
      const sourceId = payload.data?.choreId || payload.data?.taskId;
      if (payload.data?.type === 'REWARD_REDEEMED' && !payload.data.kidId)
        return { accepted: false, reason: 'SOURCE_UNVERIFIABLE' };
      if (payload.data?.type === 'CHAT_MESSAGE' && !payload.data.senderId)
        return { accepted: false, reason: 'SOURCE_UNVERIFIABLE' };
      if (
        sourceId &&
        (!user.familyId ||
          !(await this.prisma.assignedChore.findFirst({
            where: { id: sourceId, familyId: user.familyId },
            select: { id: true },
          })))
      )
        return { accepted: false, reason: 'SOURCE_REMOVED' };
      for (const id of [
        payload.data?.kidId,
        payload.data?.senderId,
        payload.data?.callerId,
      ]) {
        if (
          id &&
          (!user.familyId ||
            !(await this.prisma.user.findFirst({
              where: { id, familyId: user.familyId },
              select: { id: true },
            })))
        )
          return { accepted: false, reason: 'SOURCE_REMOVED' };
      }
      const callPush = buildCallPush(payload, user.deviceTokens, localized);
      if (callPush === null) return { accepted: false, reason: 'EXPIRED' };
      const message: MulticastMessage = callPush ?? {
        tokens: user.deviceTokens,
        notification: localized,
        data: {
          ...payload.data,
          ...(payload.template && { recipientId: payload.userId }),
        },
        android: {
          priority: 'high',
          notification: {
            channelId:
              payload.data?.type === 'INCOMING_CALL'
                ? 'incoming-calls'
                : 'default',
            priority: 'max',
            tag: payload.data?.callId,
          },
        },
        apns: {
          headers: { 'apns-priority': '10' },
          payload: { aps: { sound: 'default', contentAvailable: true } },
        },
      };

      if (!this.isFirebaseInitialized) {
        this.logger.log('[MOCK PUSH] Notification prepared');
        return { accepted: false, reason: 'MOCK' };
      }

      // Gửi thật qua Firebase
      const response = await getMessaging().sendEachForMulticast(message);
      if (!response.successCount) throw new Error('PUSH_ALL_DEVICES_FAILED');

      this.logger.log(
        `Firebase Push Success: ${response.successCount}, Failed: ${response.failureCount}`,
      );

      // (Tùy chọn): Có thể lọc ra các token bị lỗi (ví dụ token đã hết hạn) để xóa khỏi DB
      return { accepted: true };
    } catch (error) {
      this.logger.error(
        `Failed to send push notification to User ${payload.userId}`,
        error.stack,
      );
      throw error;
    }
  }
}
