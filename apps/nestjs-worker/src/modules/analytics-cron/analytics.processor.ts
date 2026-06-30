import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Logger } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';

@Processor('analytics')
export class AnalyticsProcessor extends WorkerHost {
  private readonly logger = new Logger(AnalyticsProcessor.name);

  constructor(private prisma: PrismaService) {
    super();
  }
  /**
   * Xử lý background job từ hàng đợi 'analytics'.
   * Nhận payload chứa familyId, sau đó truy vấn DB để tính toán và tổng hợp số liệu
   * (tổng số việc nhà hoàn thành, tổng sao đạt được...)
   * @param job Chứa tên job và payload (familyId).
   */
  async process(job: Job<any, any, string>): Promise<any> {
    const { familyId } = job.data;
    this.logger.log(`Đang tính toán thống kê cho gia đình: ${familyId}`);

    // Giả lập tính toán: Đếm tổng số việc nhà đã hoàn thành
    const completedChores = await this.prisma.assignedChore.count({
      where: { familyId, status: 'APPROVED' },
    });

    const totalStars = await this.prisma.user.aggregate({
      where: { familyId, role: 'KID' },
      _sum: { totalStarsEarned: true },
    });

    // Thông thường sẽ lưu vào MongoDB hoặc bảng Postgres chuyên dụng.
    // Vì giới hạn MVP, chúng ta chỉ in log kết quả phân tích.
    this.logger.log(
      `[Family ${familyId}] Completed Chores: ${completedChores}, Total Stars Earned: ${
        totalStars._sum.totalStarsEarned || 0
      }`,
    );

    // TODO: Ghi vào MongoDB Analytics Collection ở Phase tiếp theo.
  }
}
