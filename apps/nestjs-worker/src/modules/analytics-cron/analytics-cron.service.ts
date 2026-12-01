import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';

@Injectable()
export class AnalyticsCronService {
  private readonly logger = new Logger(AnalyticsCronService.name);

  constructor(
    private prisma: PrismaService,
    @InjectQueue('analytics') private analyticsQueue: Queue,
  ) {}

  /**
   * Chạy Cronjob tự động vào lúc nửa đêm mỗi ngày (00:00).
   * Mục đích: Lấy danh sách tất cả ID các gia đình hiện có trong hệ thống và đẩy
   * từng công việc tính toán (tổng hợp điểm, việc nhà) vào Queue 'analytics'.
   * Việc đẩy vào Queue giúp chia nhỏ tải xử lý (Asynchronous) tránh quá tải Database.
   *
   * @returns {Promise<void>}
   */
  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  async handleCron() {
    this.logger.log('Bắt đầu đẩy job tính toán thống kê vào Queue (BullMQ)...');

    // Lấy danh sách tất cả các gia đình
    const families = await this.prisma.family.findMany({
      select: { id: true },
    });

    for (const family of families) {
      // Đẩy job vào queue để Worker xử lý, truyền familyId làm payload
      await this.analyticsQueue.add('calculate_family_stats', {
        familyId: family.id,
      });
    }
    this.logger.log(`Đã đẩy ${families.length} job vào Queue 'analytics'.`);
  }

  /**
   * Chạy Cronjob định kỳ lúc 21:00 mỗi ngày để kích hoạt việc gửi Recap gia đình.
   */
  @Cron('0 21 * * *')
  async handleDailyRecapCron() {
    this.logger.log('Bắt đầu đẩy job sinh AI Recap vào Queue (BullMQ)...');
    await this.analyticsQueue.add('daily-recap', {});
  }
}
