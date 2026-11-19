import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { Prisma } from '@prisma/client';

const DAY_MAP = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

@Injectable()
export class ChoreCronService {
  private readonly logger = new Logger(ChoreCronService.name);

  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue('notifications') private readonly notificationQueue: Queue,
  ) { }

  /**
   * Chạy Cronjob định kỳ mỗi phút một lần.
   * Quét cơ sở dữ liệu để tìm các việc nhà (Chore Template) có cài đặt lịch lặp lại (repeatSchedule).
   * Nếu đúng ngày trong tuần và đúng giờ (`alarmTime`), hệ thống sẽ sinh ra một bản sao (Instance)
   * của việc nhà đó để Trẻ em thực hiện trong ngày (tránh lặp/duplicate bằng cách check Instance trong ngày).
   *
   * @returns {Promise<void>}
   */
  @Cron(CronExpression.EVERY_MINUTE)
  async handleRecurringChores() {
    try {
      const now = new Date();
      const currentHour = now.getHours().toString().padStart(2, '0');
      const currentMinute = now.getMinutes().toString().padStart(2, '0');
      const currentTime = `${currentHour}:${currentMinute}`;

      const currentDayStr = DAY_MAP[now.getDay()];

      const whereOr: any[] = [{ alarmTime: currentTime }];
      // Nếu không set alarmTime, mặc định sinh ra vào lúc 00:00 đầu ngày
      if (currentTime === '00:00') {
        whereOr.push({ alarmTime: null });
      }

      const isDev = process.env.NODE_ENV === 'development';

      const templates = await this.prisma.assignedChore.findMany({
        where: {
          repeatSchedule: { not: Prisma.DbNull },
          baseChoreId: null, // Đảm bảo đây là bản gốc (template)
          // Ở môi trường dev, bỏ điều kiện thời gian để quét và phục hồi task mỗi khi bật worker
          ...(isDev ? {} : { OR: whereOr }),
        },
      });

      if (!templates.length) return;
      this.logger.log(
        `Found ${templates.length} recurring chore(s) to process for time ${currentTime}`,
      );

      const startOfToday = new Date(now);
      startOfToday.setHours(0, 0, 0, 0);
      const endOfToday = new Date(now);
      endOfToday.setHours(23, 59, 59, 999);

      for (const template of templates) {
        try {
          // Kiểm tra xem lịch lặp lại có bao gồm thứ hôm nay không
          const schedule = template.repeatSchedule as string[];
          if (!Array.isArray(schedule) || !schedule.includes(currentDayStr)) {
            continue;
          }

          // Kiểm tra xem đã tạo clone cho chore này trong ngày hôm nay chưa (tránh duplicate nếu bị chạy đè)
          const existingClone = await this.prisma.assignedChore.findFirst({
            where: {
              baseChoreId: template.id,
              createdAt: {
                gte: startOfToday,
                lte: endOfToday,
              },
            },
          });

          if (existingClone) continue;

          // Sinh bản sao (clone) cho bé thực hiện hôm nay
          await this.prisma.assignedChore.create({
            data: {
              familyId: template.familyId,
              kidId: template.kidId,
              parentId: template.parentId,
              title: template.title,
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
            },
          });

          this.logger.log(
            `Generated chore instance for template ID ${template.id} (Kid: ${template.kidId})`,
          );
        } catch (err) {
          this.logger.error(
            `Error cloning chore template ${template.id}:`,
            err,
          );
        }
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
        try {
          await this.notificationQueue.add(
            'send-push',
            {
              userId: chore.kidId,
              title: '⏰ Đến giờ làm việc rồi bé ơi!',
              body: `Nhiệm vụ "${chore.title}" đang chờ bé hoàn thành để nhận +${chore.starsReward} ⭐ đấy! Mở app ngay nào!`,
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
