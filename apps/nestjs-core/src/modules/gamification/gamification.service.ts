import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { EventsGateway } from '../events/events.gateway';
import { Role } from '@prisma/client';
import { NotificationService } from '../notifications/notification.service';

export const TITLES_ROADMAP = [
  {
    level: 1,
    title: 'Người mới bắt đầu',
    requiredStars: 0,
    requiredActiveDays: 0,
    perksDescription: 'Khung Avatar Mầm Non',
  },
  {
    level: 2,
    title: 'Tập sự việc nhà',
    requiredStars: 250,
    requiredActiveDays: 3,
    perksDescription: 'Khung Đồng, Buff Siêu Tốc (+10% Sao)',
  },
  {
    level: 3,
    title: 'Trợ thủ đắc lực',
    requiredStars: 700,
    requiredActiveDays: 7,
    perksDescription: 'Khung Avatar Bạc',
  },
  {
    level: 4,
    title: 'Dũng sĩ gọn gàng',
    requiredStars: 1500,
    requiredActiveDays: 21,
    perksDescription: 'Khung Vàng, Giảm giá Cửa hàng 5%',
  },
  {
    level: 5,
    title: 'Ngôi sao nhỏ',
    requiredStars: 2750,
    requiredActiveDays: 35,
    perksDescription: 'Tên phát sáng (Glowing Name)',
  },
  {
    level: 6,
    title: 'Chiến binh chăm chỉ',
    requiredStars: 4550,
    requiredActiveDays: 65,
    perksDescription: 'Mở khóa Phụ kiện, Buff May Mắn (5% x2 Sao)',
  },
  {
    level: 7,
    title: 'Quản gia nhí',
    requiredStars: 7000,
    requiredActiveDays: 90,
    perksDescription: 'Avatar Động (Animated Avatar)',
  },
  {
    level: 8,
    title: 'Chuyên gia ngăn nắp',
    requiredStars: 10200,
    requiredActiveDays: 120,
    perksDescription: 'Nhạc nền riêng, Buff Đầu Tư (Lãi 2%/tuần)',
  },
  {
    level: 9,
    title: 'Bậc thầy tự giác',
    requiredStars: 14250,
    requiredActiveDays: 150,
    perksDescription: 'Vương miện hiển thị cạnh tên',
  },
  {
    level: 10,
    title: 'Siêu nhân việc nhà',
    requiredStars: 19250,
    requiredActiveDays: 180,
    perksDescription: 'Viền Lửa, Buff Hào Quang (Rương Bí Ẩn)',
  },
];

/**
 * Service quản lý các logic cốt lõi của Gamification (Trò chơi hóa)
 * bao gồm Điểm danh (Check-in), Tính chuỗi (Streak), Thăng cấp (Leveling)
 * và cấp phát Huy hiệu (Badges) dựa trên các Event.
 */
@Injectable()
export class GamificationService {
  constructor(
    private prisma: PrismaService,
    private eventsGateway: EventsGateway,
    private notificationService: NotificationService,
  ) {}

  /**
   * Bắt sự kiện khi một công việc nhà được duyệt hoàn thành.
   * Tính toán chuỗi (streak) và cấp phát Huy hiệu (Badge/Achievement).
   */
  // Historical streak grants are retained; new grants belong to AchievementsModule.
  async handleChoreApprovedEvent(payload: {
    kidId: string;
    choreId: string;
    familyId: string;
  }) {
    const kid = await this.prisma.user.findUnique({
      where: { id: payload.kidId },
    });
    if (!kid) return;

    // MVP: Hardcoded Badge rules
    const rules = [
      { streak: 7, badgeType: '7_DAYS_STREAK', title: '7 Ngày Chăm Chỉ' },
      { streak: 14, badgeType: '14_DAYS_STREAK', title: '14 Ngày Bền Bỉ' },
      { streak: 30, badgeType: '30_DAYS_STREAK', title: '30 Ngày Kỷ Luật' },
    ];

    for (const rule of rules) {
      if (kid.currentStreak >= rule.streak) {
        // Kiểm tra xem đã nhận huy hiệu này chưa
        const existingBadge = await this.prisma.achievement.findFirst({
          where: { userId: kid.id, badgeType: rule.badgeType },
        });

        if (!existingBadge) {
          // Lưu huy hiệu vào DB
          await this.prisma.achievement.create({
            data: { userId: kid.id, badgeType: rule.badgeType },
          });

          // Gửi Push Notification cho bé
          this.notificationService.queuePush({
            userId: kid.id,
            title: 'Huy hiệu mới! 🏅',
            body: `Chúc mừng con đạt huy hiệu: ${rule.title}`,
            template: {
              key: 'BADGE_UNLOCKED',
              params: { badge: rule.title, badgeCatalogId: rule.badgeType },
            },
            data: { type: 'BADGE_UNLOCKED', badgeType: rule.badgeType },
          });
        }
      }
    }
  }

  /**
   * Điểm danh hàng ngày cho bé. Hỗ trợ điểm danh bù nếu dùng vé.
   * @param kidId ID của trẻ (User có role KID).
   * @param isRetroactive Trạng thái có sử dụng điểm danh bù hay không.
   * @returns Thông tin kết quả cộng sao và streak mới.
   * @throws NotFoundException Nếu kidId không hợp lệ.
   * @throws BadRequestException Nếu dùng vé bù nhưng tài khoản đã hết vé.
   */
  async checkIn(kidId: string, isRetroactive: boolean) {
    const kid = await this.prisma.user.findUnique({ where: { id: kidId } });
    if (!kid || kid.role !== Role.KID)
      throw new NotFoundException('NOT_FOUND_KID');

    if (isRetroactive) {
      if (kid.retroTickets <= 0) {
        throw new BadRequestException('BAD_REQUEST_NOT_ENOUGH_RETRO_TICKETS');
      }
    }

    // Tạm thời mô phỏng logic check-in đơn giản: Tăng activeDays, tăng currentStreak
    const awardedStars = 5;

    const updatedKid = await this.prisma.user.update({
      where: { id: kidId },
      data: {
        starBalance: { increment: awardedStars },
        totalStarsEarned: { increment: awardedStars },
        activeDays: { increment: 1 },
        currentStreak: { increment: 1 },
        retroTickets: isRetroactive ? { decrement: 1 } : undefined,
      },
    });

    // Sau khi nhận điểm, tự động check xem có thăng cấp không
    await this.checkLevel(kidId);

    return {
      success: true,
      awardedStars,
      currentStreak: updatedKid.currentStreak,
      retroTicketsRemaining: updatedKid.retroTickets,
    };
  }

  /**
   * Tính toán và tự động thăng cấp nếu đạt điều kiện (Sao và Ngày hoạt động).
   * Kích hoạt broadcast event Websocket nếu thăng cấp thành công.
   * @param kidId ID của trẻ.
   * @returns Kết quả kiểm tra thăng cấp (có thăng hay không, cấp độ mới).
   */
  async checkLevel(kidId: string) {
    const kid = await this.prisma.user.findUnique({ where: { id: kidId } });
    if (!kid) return { leveledUp: false };

    // Tìm cấp độ cao nhất mà bé thoả mãn điều kiện
    let newLevel = 1;
    let unlockedTitle = TITLES_ROADMAP[0];

    for (const title of TITLES_ROADMAP) {
      if (
        kid.totalStarsEarned >= title.requiredStars &&
        kid.activeDays >= title.requiredActiveDays
      ) {
        newLevel = title.level;
        unlockedTitle = title;
      }
    }

    if (newLevel > kid.level) {
      await this.prisma.user.update({
        where: { id: kid.id },
        data: { level: newLevel },
      });

      // Thông báo realtime cho gia đình bé đã thăng cấp
      if (kid.familyId) {
        this.eventsGateway.emitToFamily(kid.familyId, 'leveled_up', {
          kidId: kid.id,
          kidName: kid.name,
          newLevel: newLevel,
          title: unlockedTitle.title,
        });
      }

      return {
        leveledUp: true,
        newLevel,
        title: unlockedTitle.title,
        unlockedPerks: unlockedTitle.perksDescription,
      };
    }

    return { leveledUp: false };
  }

  /**
   * Lấy Lộ trình Danh hiệu (Level 1-10) để hiển thị trên UI.
   * @returns Mảng các cấu hình Title và Perks.
   */
  getTitlesRoadmap() {
    return TITLES_ROADMAP;
  }
}
