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
   * Chạy Cronjob định kỳ vào lúc nửa đêm mỗi ngày (00:00).
   * Lấy danh sách tất cả các gia đình và đẩy vào Queue 'analytics' để Worker xử lý bất đồng bộ.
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
}
