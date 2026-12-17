import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { Prisma } from '@prisma/client';
import { deadlineOnDay, resetChoreReminders } from '@findkids/ts-types';
import { ConfigService } from '@nestjs/config';

const DAY_MAP = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

@Injectable()
export class ChoreCronService implements OnApplicationBootstrap {
  private readonly logger = new Logger(ChoreCronService.name);
  private overdueScanning = false;

  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue('notifications') private readonly notificationQueue: Queue,
    private readonly config: ConfigService = new ConfigService(),
  ) {}

  async onApplicationBootstrap() {
    await this.handleRecurringChores(new Date(), 'startup');
    await this.handleOverdueChores('startup');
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
                deadlineTime: template.deadlineTime,
                penaltyEnabled: template.penaltyEnabled,
                ...resetChoreReminders(
                  template.penaltyEnabled || template.deadlineTime
                    ? deadlineOnDay(
                        now,
                        template.timeOfDay,
                        template.deadlineTime,
                      )
                    : endOfToday,
                  template.timeOfDay,
                  template.penaltyEnabled,
                  now,
                ),
                reminderOffset: template.reminderOffset,
                streakTarget: template.streakTarget,
                requireProof: template.requireProof,
                aiReview: template.aiReview,
                aiChoreType: template.aiChoreType,
                repeatSchedule: Prisma.DbNull, // Clone thì không lặp lại nữa
                baseChoreId: template.id, // Liên kết lại với template gốc
                dueDate:
                  template.penaltyEnabled || template.deadlineTime
                    ? deadlineOnDay(
                        now,
                        template.timeOfDay,
                        template.deadlineTime,
                      )
                    : endOfToday,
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

  @Cron(CronExpression.EVERY_MINUTE, { waitForCompletion: true })
  async handleOverdueChores(mode: 'startup' | 'scheduled' = 'scheduled') {
    if (
      this.config.get('CHORE_OVERDUE_ENABLED') !== 'true' ||
      this.overdueScanning
    )
      return;
    this.overdueScanning = true;
    const now = new Date();
    let queued = 0;
    let afterId: string | undefined;
    try {
      await this.withQueueTimeout(this.notificationQueue.waitUntilReady());
      // A fixed cutoff and keyset pagination also work when processed rows change
      // nextReminderAt or status while the scan is still reading later batches.
      while (true) {
        const chores = await this.prisma.assignedChore.findMany({
          where: {
            ...(afterId ? { id: { gt: afterId } } : {}),
            penaltyEnabled: true,
            status: { in: ['PENDING', 'REJECTED'] },
            nextReminderAt: { lte: now },
            OR: [
              { baseChoreId: { not: null } },
              { repeatSchedule: { equals: Prisma.DbNull } },
              { repeatSchedule: { equals: [] } },
            ],
          },
          select: { id: true, penaltyVersion: true },
          orderBy: { id: 'asc' },
          take: 250,
        });
        for (const chore of chores) {
          await this.withQueueTimeout(
            this.notificationQueue.add(
              'chore-overdue',
              { choreId: chore.id, version: chore.penaltyVersion },
              {
                jobId: `overdue-${chore.id}-${chore.penaltyVersion}-${Math.floor(now.getTime() / 60000)}`,
                attempts: 3,
                backoff: { type: 'exponential', delay: 5000 },
                removeOnComplete: { age: 86400 },
                removeOnFail: { age: 7 * 86400 },
              },
            ),
          );
          queued++;
        }
        if (chores.length < 250) break;
        afterId = chores[chores.length - 1].id;
      }
      if (queued || mode === 'startup')
        this.logger.log(`Chore overdue ${mode} scan: queued ${queued} job(s).`);
    } catch {
      // The next minute retries from the database. A timed-out add may still
      // complete; job IDs and the processor's database guards make retries safe.
      this.logger.warn(
        `Chore overdue ${mode} scan interrupted after ${queued} job(s); retrying on the next scheduled scan.`,
      );
    } finally {
      this.overdueScanning = false;
    }
  }

  private async withQueueTimeout<T>(operation: Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        operation,
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error('QUEUE_UNAVAILABLE')),
            5000,
          );
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }
}
