import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { Prisma } from '@prisma/client';

const DAY_MAP = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

@Injectable()
export class ChoreCronService implements OnApplicationBootstrap {
  private readonly logger = new Logger(ChoreCronService.name);

  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue('notifications') private readonly notificationQueue: Queue,
  ) {}

  onApplicationBootstrap() {
    return this.handleRecurringChores(new Date(), 'startup');
  }

  /**
   * Chạy Cronjob định kỳ mỗi phút một lần.
   * Quét cơ sở dữ liệu để tìm các việc nhà (Chore Template) có cài đặt lịch lặp lại (repeatSchedule).
   * Nếu đúng ngày trong tuần và đúng giờ (`alarmTime`), hệ thống sẽ sinh ra một bản sao (Instance)
   * của việc nhà đó để Trẻ em thực hiện trong ngày (tránh lặp/duplicate bằng cách check Instance trong ngày).
   *
   * @returns {Promise<void>}
   */
  @Cron(CronExpression.EVERY_MINUTE, { waitForCompletion: true })
  runRecurringChores() {
    return this.handleRecurringChores();
  }

  async handleRecurringChores(
    now = new Date(),
    mode: 'scheduled' | 'startup' = 'scheduled',
  ) {
    try {
      const currentHour = now.getHours().toString().padStart(2, '0');
      const currentMinute = now.getMinutes().toString().padStart(2, '0');
      const currentTime = `${currentHour}:${currentMinute}`;

      const currentDayStr = DAY_MAP[now.getDay()];

      const catchUp = mode === 'startup';
      const includeMidnight = catchUp || currentTime === '00:00';
      const whereOr: Prisma.AssignedChoreWhereInput[] = [
        { alarmTime: catchUp ? { lte: currentTime } : currentTime },
      ];
      if (includeMidnight) {
        whereOr.push({ alarmTime: null });
      }

      const templates = await this.prisma.assignedChore.findMany({
        where: {
          repeatSchedule: { not: Prisma.DbNull },
          baseChoreId: null, // Đảm bảo đây là bản gốc (template)
          OR: whereOr,
        },
      });

      if (!templates.length) return;
      this.logger.log(
        `Found ${templates.length} recurring chore(s) for ${mode} scan at ${currentTime}`,
      );

      const startOfToday = new Date(now);
      startOfToday.setHours(0, 0, 0, 0);
      const endOfToday = new Date(now);
      endOfToday.setHours(23, 59, 59, 999);

      const dateKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const todaysTemplates = templates.filter(
        (t) =>
          Array.isArray(t.repeatSchedule) &&
          t.repeatSchedule.includes(currentDayStr) &&
          t.dueDate <= endOfToday &&
          (!t.endDate || t.endDate >= startOfToday) &&
          !t.excludedDates?.includes(dateKey),
      );
      for (let i = 0; i < todaysTemplates.length; i += 250) {
        const batch = todaysTemplates.slice(i, i + 250);
        await this.prisma.$transaction(
          async (tx) => {
            // Serialize the check + insert across recurring workers; the lock is released on rollback too.
            await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(18492, 73001)`;
            // A parent may have edited/deleted the series after the first scan.
            const currentTemplates = await tx.assignedChore.findMany({
              where: { id: { in: batch.map((t) => t.id) } },
            });
            const activeBatch = currentTemplates.filter(
              (t) =>
                Array.isArray(t.repeatSchedule) &&
                t.repeatSchedule.includes(currentDayStr) &&
                t.dueDate <= endOfToday &&
                (!t.endDate || t.endDate >= startOfToday) &&
                !t.excludedDates?.includes(dateKey) &&
                (t.alarmTime === null
                  ? includeMidnight
                  : catchUp
                    ? t.alarmTime <= currentTime
                    : t.alarmTime === currentTime),
            );
            if (!activeBatch.length) return;
            const existing = await tx.assignedChore.findMany({
              where: {
                baseChoreId: { in: activeBatch.map((t) => t.id) },
                dueDate: { gte: startOfToday, lte: endOfToday },
              },
              select: { baseChoreId: true },
            });
            const generated = new Set(existing.map((row) => row.baseChoreId));
            const data: Prisma.AssignedChoreCreateManyInput[] = activeBatch
              .filter((t) => !generated.has(t.id))
              .map((template) => ({
                familyId: template.familyId,
                kidId: template.kidId,
                parentId: template.parentId,
                title: template.title,
                catalogTemplateId: template.catalogTemplateId,
                starsReward: template.starsReward,
                status: 'PENDING',
                timeOfDay: template.timeOfDay,
                alarmTime: template.alarmTime,
                reminderOffset: template.reminderOffset,
                streakTarget: template.streakTarget,
                requireProof: template.requireProof,
                aiReview: template.aiReview,
                aiChoreType: template.aiChoreType,
                repeatSchedule: Prisma.DbNull, // Clone thì không lặp lại nữa
                baseChoreId: template.id, // Liên kết lại với template gốc
                dueDate: endOfToday, // Hạn chót là cuối ngày hôm nay
              }));
            if (data.length > 0) await tx.assignedChore.createMany({ data });
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
        );
      }
    } catch (error) {
      this.logger.error('Failed to run chore cron:', error);
    }
  }

  /**
   * Chạy Cronjob nhắc nhở nhiệm vụ định kỳ mỗi phút một lần.
   * Quét các công việc đang ở trạng thái `PENDING` trong ngày có thời gian `alarmTime`
   * trùng khớp với giờ hiện tại. Sau đó sẽ tạo Job 'send-push' và ném vào hàng đợi (Queue)
   * để Worker đẩy thông báo lên thiết bị (Nhắc nhở bé đi làm việc nhà).
   *
   * @returns {Promise<void>}
   */
  @Cron(CronExpression.EVERY_MINUTE)
  async handleChoreReminders() {
    try {
      const now = new Date();
      const currentHour = now.getHours().toString().padStart(2, '0');
      const currentMinute = now.getMinutes().toString().padStart(2, '0');
      const currentTime = `${currentHour}:${currentMinute}`;

      const startOfToday = new Date(now);
      startOfToday.setHours(0, 0, 0, 0);
      const endOfToday = new Date(now);
      endOfToday.setHours(23, 59, 59, 999);

      const dueChores = await this.prisma.assignedChore.findMany({
        where: {
          alarmTime: currentTime,
          status: 'PENDING',
          OR: [
            { dueDate: { gte: startOfToday, lte: endOfToday } },
            { createdAt: { gte: startOfToday, lte: endOfToday } },
          ],
        },
      });

      if (!dueChores.length) return;
      this.logger.log(
        `Found ${dueChores.length} PENDING chore(s) due for reminder at ${currentTime}`,
      );

      for (const chore of dueChores) {
        // The recurring template is only a rule; reminders belong to its daily instance.
        if (
          !chore.baseChoreId &&
          Array.isArray(chore.repeatSchedule) &&
          chore.repeatSchedule.length > 0
        )
          continue;
        try {
          await this.notificationQueue.add(
            'send-push',
            {
              userId: chore.kidId,
              title: '⏰ Đến giờ làm việc rồi bé ơi!',
              body: `Nhiệm vụ "${chore.title}" đang chờ bé hoàn thành để nhận +${chore.starsReward} ⭐ đấy! Mở app ngay nào!`,
              template: {
                key: 'CHORE_REMINDER',
                params: {
                  task: chore.title,
                  taskCatalogId: chore.catalogTemplateId ?? '',
                  stars: chore.starsReward,
                },
              },
              data: {
                choreId: chore.id,
                type: 'CHORE_REMINDER',
              },
            },
            {
              attempts: 3,
              backoff: { type: 'exponential', delay: 2000 },
            },
          );
          this.logger.log(
            `Queued reminder push notification for Chore ID ${chore.id} (Kid: ${chore.kidId})`,
          );
        } catch (err) {
          this.logger.error(
            `Error queuing reminder for chore ID ${chore.id}:`,
            err,
          );
        }
      }
    } catch (error) {
      this.logger.error('Failed to run chore reminder cron:', error);
    }
  }
}
