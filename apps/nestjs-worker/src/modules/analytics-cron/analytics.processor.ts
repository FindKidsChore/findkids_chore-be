import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Logger } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { AiService } from '../ai/ai.service';

@Processor('analytics')
export class AnalyticsProcessor extends WorkerHost {
  private readonly logger = new Logger(AnalyticsProcessor.name);

  constructor(
    private prisma: PrismaService,
    private aiService: AiService,
  ) {
    super();
  }
  
  async process(job: Job<any, any, string>): Promise<any> {
    this.logger.debug(`[Queue Worker] Processing job ${job.id} of type ${job.name}...`);
    
    switch (job.name) {
      case 'calculate_family_stats':
        await this.handleCalculateFamilyStats(job);
        break;
      case 'daily-recap':
        await this.handleDailyRecap();
        break;
      default:
        this.logger.warn(`[Queue Worker] Unknown job type: ${job.name}`);
    }
  }

  private async handleCalculateFamilyStats(job: Job) {
    const { familyId } = job.data;
    this.logger.log(`Đang tính toán thống kê cho gia đình: ${familyId}`);

    const completedChores = await this.prisma.assignedChore.count({
      where: { familyId, status: 'APPROVED' },
    });

    const totalStars = await this.prisma.user.aggregate({
      where: { familyId, role: 'KID' },
      _sum: { totalStarsEarned: true },
    });

    this.logger.log(
      `[Family ${familyId}] Completed Chores: ${completedChores}, Total Stars Earned: ${
        totalStars._sum.totalStarsEarned || 0
      }`,
    );
  }

  private async handleDailyRecap() {
    this.logger.log('Bắt đầu sinh Daily AI Recap cho các gia đình...');

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);

    const families = await this.prisma.family.findMany({
      select: { id: true },
    });

    for (const family of families) {
      const familyId = family.id;

      const completedChores = await this.prisma.assignedChore.findMany({
        where: {
          familyId,
          status: 'APPROVED',
          updatedAt: { gte: startOfToday, lte: endOfToday },
        },
      });

      if (completedChores.length === 0) continue;

      const totalStars = completedChores.reduce(
        (sum, chore) => sum + chore.starsReward,
        0,
      );

      try {
        const recapMessage = await this.aiService.generateFamilyRecap(
          familyId,
          completedChores.length,
          totalStars,
        );

        // Gọi API nội bộ sang nestjs-core để gửi tin nhắn
        await fetch('http://localhost:3000/api/v1/chat/internal/system-message', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ familyId, content: recapMessage }),
        });
      } catch (error) {
        this.logger.error(`Lỗi khi sinh Recap cho gia đình ${familyId}:`, error);
      }
    }
  }
}
