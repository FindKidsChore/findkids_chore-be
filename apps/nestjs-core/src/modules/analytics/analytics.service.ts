import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { AiService } from '../ai/ai.service';
import { Timeframe } from '@findkids/ts-types';
import { ChoreStatus, TransactionType } from '@prisma/client';
import { Cron, CronExpression } from '@nestjs/schedule';

/**
 * Service xử lý logic thống kê cho Dashboard (Năng suất, Dòng tiền)
 * và tự động sinh nhận xét bằng AI.
 */
@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly aiService: AiService,
  ) {}

  /**
   * Tính toán khoảng thời gian (Ngày bắt đầu, Ngày kết thúc) dựa trên khung thời gian.
   * @param timeframe - Khung thời gian (WEEK hoặc MONTH)
   * @param offsetMultiplier - Hệ số lùi thời gian (0 là hiện tại, 1 là kỳ trước, 2 là kỳ trước nữa...)
   * @returns Đối tượng chứa thời điểm bắt đầu (start) và kết thúc (end)
   */
  private getTimeBounds(timeframe: Timeframe, offsetMultiplier = 0) {
    const now = new Date();
    const start = new Date(now);
    const end = new Date(now);

    if (timeframe === Timeframe.WEEK) {
      // Dịch chuyển lùi lại số tuần tương ứng với offsetMultiplier
      // Lấy ngày thứ 2 đầu tuần (now.getDate() - now.getDay() + 1)
      start.setDate(now.getDate() - now.getDay() + 1 - 7 * offsetMultiplier);
      start.setHours(0, 0, 0, 0);

      // Ngày kết thúc là chủ nhật của tuần đó (cộng thêm 6 ngày từ thứ 2)
      end.setDate(start.getDate() + 6);
      end.setHours(23, 59, 59, 999);
    } else if (timeframe === Timeframe.MONTH) {
      // Dịch chuyển lùi lại số tháng tương ứng với offsetMultiplier
      // Ngày bắt đầu là mùng 1 của tháng
      start.setMonth(now.getMonth() - offsetMultiplier, 1);
      start.setHours(0, 0, 0, 0);

      // Ngày kết thúc là ngày cuối cùng của tháng đó (tham số thứ 2 là 0 sẽ lùi về ngày cuối tháng trước)
      end.setMonth(start.getMonth() + 1, 0);
      end.setHours(23, 59, 59, 999);
    }

    return { start, end };
  }

  /**
   * Tính toán thống kê năng suất hoàn thành việc nhà của các bé trong gia đình.
   * Bao gồm tỷ lệ hoàn thành (completion rate) và độ lệch so với kỳ trước (trend).
   * @param familyId - ID của gia đình
   * @param timeframe - Khung thời gian cần thống kê
   * @returns Tỷ lệ trung bình (Happiness Index) và danh sách chi tiết của từng bé.
   */
  async getProductivity(
    familyId: string,
    timeframe: Timeframe = Timeframe.WEEK,
  ) {
    // 1. Tính toán mốc thời gian cho kỳ hiện tại và kỳ trước (để so sánh Trend)
    const currentBounds = this.getTimeBounds(timeframe, 0);
    const previousBounds = this.getTimeBounds(timeframe, 1);

    // 2. Lấy danh sách toàn bộ các bé thuộc gia đình này
    const kids = await this.prisma.user.findMany({
      where: { familyId, role: 'KID' },
      select: { id: true, name: true },
    });

    // 3. Xử lý tính toán thống kê cho từng bé
    const childrenStats = await Promise.all(
      kids.map(async (kid) => {
        // --- A. Thống kê kỳ hiện tại ---
        const currentChores = await this.prisma.assignedChore.findMany({
          where: {
            familyId,
            kidId: kid.id,
            dueDate: { gte: currentBounds.start, lte: currentBounds.end },
          },
        });

        const currentCompleted = currentChores.filter(
          (c) => c.status === ChoreStatus.APPROVED,
        ).length;
        const currentTotal = currentChores.length;
        const currentRate =
          currentTotal > 0 ? (currentCompleted / currentTotal) * 100 : 0;
        const currentMissed = currentTotal - currentCompleted;

        // --- B. Thống kê kỳ trước (để đối chiếu) ---
        const previousChores = await this.prisma.assignedChore.findMany({
          where: {
            familyId,
            kidId: kid.id,
            dueDate: { gte: previousBounds.start, lte: previousBounds.end },
          },
        });

        const prevCompleted = previousChores.filter(
          (c) => c.status === ChoreStatus.APPROVED,
        ).length;
        const prevTotal = previousChores.length;
        const prevRate = prevTotal > 0 ? (prevCompleted / prevTotal) * 100 : 0;

        // --- C. Tính xu hướng (Trend) ---
        const trendPercentage = currentRate - prevRate; // Dương là tiến bộ, Âm là lùi bước
        const trendDirection =
          trendPercentage > 0 ? 'UP' : trendPercentage < 0 ? 'DOWN' : 'FLAT';

        return {
          childId: kid.id,
          childName: kid.name,
          completionRate: Math.round(currentRate),
          tasksCompleted: currentCompleted,
          tasksMissed: currentMissed,
          trendPercentage: Math.abs(Math.round(trendPercentage)), // Chỉ trả về số tuyệt đối, chiều hướng nằm ở trendDirection
          trendDirection,
        };
      }),
    );

    // 4. Chỉ số chung của gia đình bằng trung bình cộng tỷ lệ hoàn thành của các bé
    const familyHappinessIndex =
      childrenStats.length > 0
        ? Math.round(
            childrenStats.reduce((sum, stat) => sum + stat.completionRate, 0) /
              childrenStats.length,
          )
        : 0;

    return {
      familyHappinessIndex,
      childrenStats,
    };
  }

  /**
   * Tính toán biểu đồ dòng tiền (lượng Sao thu/chi) của gia đình.
   * @param familyId - ID gia đình
   * @param timeframe - Khung thời gian cần thống kê
   * @returns Tổng số sao kiếm được, tiêu xài, danh sách những bé xài nhiều nhất và dữ liệu vẽ biểu đồ.
   */
  async getCashflow(familyId: string, timeframe: Timeframe = Timeframe.WEEK) {
    const { start, end } = this.getTimeBounds(timeframe, 0);

    // Lấy toàn bộ giao dịch trong kỳ
    const transactions = await this.prisma.transaction.findMany({
      where: {
        familyId,
        createdAt: { gte: start, lte: end },
      },
      include: { user: { select: { name: true } } }, // Join bảng User để lấy tên bé
    });

    let totalStarsEarned = 0;
    let totalStarsSpent = 0;

    // Hash map để track tổng số sao đã tiêu của từng bé
    const spendersMap: Record<
      string,
      { childId: string; childName: string; spent: number }
    > = {};

    // Hash map để gom nhóm dữ liệu theo từng ngày (phục vụ vẽ biểu đồ Line/Bar chart)
    const chartMap: Record<
      string,
      { date: string; earned: number; spent: number }
    > = {};

    for (const tx of transactions) {
      // Ép kiểu thời gian về chuỗi định dạng YYYY-MM-DD làm key
      const dateKey = tx.createdAt.toISOString().split('T')[0];
      if (!chartMap[dateKey]) {
        chartMap[dateKey] = { date: dateKey, earned: 0, spent: 0 };
      }

      if (tx.type === TransactionType.EARN) {
        totalStarsEarned += tx.amount;
        chartMap[dateKey].earned += tx.amount;
      } else if (
        tx.type === TransactionType.SPEND ||
        tx.type === TransactionType.PENALTY
      ) {
        const absAmount = Math.abs(tx.amount); // Giao dịch trừ sao có thể lưu giá trị âm, cần chuyển thành trị tuyệt đối
        totalStarsSpent += absAmount;
        chartMap[dateKey].spent += absAmount;

        // Cộng dồn vào danh sách Spenders
        if (!spendersMap[tx.userId]) {
          spendersMap[tx.userId] = {
            childId: tx.userId,
            childName: tx.user.name,
            spent: 0,
          };
        }
        spendersMap[tx.userId].spent += absAmount;
      }
    }

    // Sắp xếp giảm dần theo số sao đã tiêu và lấy 3 bé đầu tiên (Top 3)
    const topSpenders = Object.values(spendersMap)
      .sort((a, b) => b.spent - a.spent)
      .slice(0, 3);

    return {
      totalStarsEarned,
      totalStarsSpent,
      netStars: totalStarsEarned - totalStarsSpent,
      topSpenders,
      // Trả về mảng dữ liệu biểu đồ đã được sắp xếp ngày tăng dần
      chartData: Object.values(chartMap).sort((a, b) =>
        a.date.localeCompare(b.date),
      ),
    };
  }

  /**
   * Lấy danh sách 20 nhận xét gần nhất từ database.
   * @param familyId - ID gia đình
   */
  async getInsights(familyId: string) {
    return this.prisma.insight.findMany({
      where: { familyId },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
  }

  /**
   * Hàm phục vụ "Cập nhật nhanh" từ phía Client.
   * Cho phép Phụ huynh ép hệ thống sinh nhận xét AI ngay lập tức thay vì chờ 2:00 sáng.
   * @param familyId - ID gia đình
   */
  async triggerQuickInsightsUpdate(familyId: string) {
    this.logger.log(
      `[Quick Update] Triggering AI insights for family ${familyId}`,
    );
    await this.generateInsightsForFamily(familyId);
    return { success: true, message: 'Đã cập nhật nhận xét thành công' };
  }

  /**
   * CRONJOB: Chạy tự động mỗi đêm vào lúc 02:00 sáng.
   * Quét qua toàn bộ gia đình và gọi AI phân tích thói quen để sinh nhận xét.
   */
  @Cron(CronExpression.EVERY_DAY_AT_2AM)
  async generateDailyInsights() {
    this.logger.log('Running daily AI insights generation cronjob...');

    // Lấy ID toàn bộ gia đình (Trong thực tế nên dùng phân trang / queue để tránh timeout nếu dữ liệu quá lớn)
    const families = await this.prisma.family.findMany({
      select: { id: true },
    });

    for (const family of families) {
      try {
        await this.generateInsightsForFamily(family.id);
      } catch (error) {
        this.logger.error(
          `Failed to generate insights for family ${family.id}`,
          error,
        );
      }
    }
    this.logger.log('Finished daily AI insights generation.');
  }

  /**
   * Đóng gói dữ liệu của 7 ngày qua của một gia đình và gửi sang gRPC Server (AI)
   * Sau đó lưu nhận xét trả về vào bảng Insight.
   * @param familyId - ID gia đình cần đánh giá
   */
  private async generateInsightsForFamily(familyId: string) {
    // 1. Thu thập dữ liệu tóm tắt công việc trong 7 ngày qua
    const bounds = this.getTimeBounds(Timeframe.WEEK, 0);

    const chores = await this.prisma.assignedChore.findMany({
      where: { familyId, dueDate: { gte: bounds.start, lte: bounds.end } },
      include: { kid: { select: { id: true, name: true } } },
    });

    if (chores.length === 0) return; // Nếu gia đình không có hoạt động nào thì bỏ qua để tiết kiệm chi phí gọi AI

    // 2. Chuẩn bị payload data thô dạng JSON để đưa vào Prompt cho AI
    const promptData = JSON.stringify({
      timeframe: 'Last 7 days',
      chores: chores.map((c) => ({
        id: c.id,
        childName: c.kid.name,
        title: c.title,
        status: c.status,
      })),
    });

    // 3. Gọi AI service (gRPC Client) để yêu cầu generate insights
    let insightsRaw: any[] = [];
    try {
      // AI Service gọi sang Python Server và trả về chuỗi JSON chứa mảng nhận xét
      const aiResponse =
        await this.aiService.generateDashboardInsights(promptData);
      insightsRaw = JSON.parse(aiResponse);
    } catch (e) {
      this.logger.error(`AI Service error: ${e.message}`);
      return;
    }

    if (!Array.isArray(insightsRaw)) return;

    // 4. Lưu từng nhận xét vào bảng `Insight`
    for (const insight of insightsRaw) {
      await this.prisma.insight.create({
        data: {
          familyId,
          childId: insight.childId,
          type: insight.type || 'SUGGESTION', // Mặc định là SUGGESTION nếu AI trả về sai format
          message: insight.message,
          relatedChoreId: insight.relatedChoreId, // Gắn kèm công việc cụ thể nếu nhận xét đó nhắm vào 1 công việc
        },
      });
    }
  }
}
