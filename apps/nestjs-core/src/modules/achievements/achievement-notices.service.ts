import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { nextAwake } from '@findkids/ts-types';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { EventsGateway } from '../events/events.gateway';
import { NotificationService } from '../notifications/notification.service';
import { ACHIEVEMENTS } from './achievement.catalog';

@Injectable()
export class AchievementNoticesService {
  private socketBusy = false;
  private pushBusy = false;
  private readonly logger = new Logger(AchievementNoticesService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsGateway,
    private readonly notifications: NotificationService,
  ) {}

  @Interval(1000)
  async realtime() {
    if (this.socketBusy) return;
    this.socketBusy = true;
    try {
      const rows = await this.prisma.achievementNotice.findMany({
        where: { socketSentAt: null },
        orderBy: { createdAt: 'asc' },
        take: 100,
      });
      for (const row of rows) {
        try {
          const user = await this.prisma.user.findFirst({
            where: { id: row.userId, familyId: row.familyId },
            select: { id: true },
          });
          if (
            user &&
            (await this.events.emitToFamily(
              row.familyId,
              row.code
                ? 'achievement_unlocked'
                : 'achievement_progress_updated',
              {
                eventId: row.id,
                kidId: row.userId,
                code: row.code,
              },
            )) === false
          )
            throw new Error('REALTIME_PENDING');
          await this.prisma.achievementNotice.update({
            where: { id: row.id },
            data: { socketSentAt: new Date() },
          });
        } catch {
          this.logger.warn('Achievement realtime pending retry');
        }
      }
    } catch {
      this.logger.warn('Achievement outbox unavailable; retry scheduled');
    } finally {
      this.socketBusy = false;
    }
  }

  @Interval(10000)
  async push() {
    if (this.pushBusy) return;
    this.pushBusy = true;
    try {
      const rows = await this.prisma.achievementNotice.findMany({
        where: {
          pushQueuedAt: null,
          code: { not: null },
          pushAfter: { lte: new Date() },
        },
        orderBy: { pushAfter: 'asc' },
        take: 50,
      });
      for (const row of rows) {
        try {
          const now = new Date();
          const awake = nextAwake(now);
          if (awake > now) {
            await this.prisma.achievementNotice.update({
              where: { id: row.id },
              data: { pushAfter: awake },
            });
            continue;
          }
          const badge = ACHIEVEMENTS.find((r) => r.code === row.code);
          const user = await this.prisma.user.findFirst({
            where: { id: row.userId, familyId: row.familyId, role: 'KID' },
            select: { id: true },
          });
          if (badge && user)
            await this.notifications.queuePush(
              {
                userId: row.userId,
                title: 'Huy hiệu mới! 🏅',
                body: `Con đã đạt huy hiệu ${badge.name}!`,
                template: {
                  key: 'BADGE_UNLOCKED',
                  params: { badge: badge.name, badgeCatalogId: badge.code },
                },
                data: {
                  type: 'BADGE_UNLOCKED',
                  code: badge.code,
                  eventId: row.id,
                },
              },
              `achievement-${row.id}`,
            );
          await this.prisma.achievementNotice.update({
            where: { id: row.id },
            data: { pushQueuedAt: now },
          });
        } catch {
          await this.prisma.achievementNotice.update({
            where: { id: row.id },
            data: { pushAfter: new Date(Date.now() + 60000) },
          });
          this.logger.warn('Achievement push pending retry');
        }
      }
    } catch {
      this.logger.warn('Achievement push outbox unavailable; retry scheduled');
    } finally {
      this.pushBusy = false;
    }
  }
}
