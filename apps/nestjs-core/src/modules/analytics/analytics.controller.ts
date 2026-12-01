import { Controller, Get, Query, Req, UseGuards, Post } from '@nestjs/common';
import { AnalyticsService } from './analytics.service';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiResponse,
} from '@nestjs/swagger';
import {
  AnalyticsQueryDto,
  ProductivityResponseDto,
  CashflowResponseDto,
  InsightDto,
} from './dto/analytics.dto';
import { SuccessResponseDto } from '../family/dto/family.dto';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { Role } from '@prisma/client';

/**
 * Controller xử lý các API liên quan đến Thống kê và Phân tích (Dashboard Analytics).
 * Chỉ dành cho người dùng có vai trò PARENT.
 */
@ApiTags('Analytics')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  /**
   * Lấy dữ liệu thống kê năng suất hoàn thành việc nhà của các bé trong gia đình.
   * Tính toán tỷ lệ hoàn thành (Approved / Total) và xu hướng so với kỳ trước.
   *
   * @param req - Request object chứa thông tin user (familyId).
   * @param query - DTO chứa tham số lọc thời gian (timeframe: WEEK, MONTH, YEAR).
   * @returns {Promise<ProductivityResponseDto>} Tỷ lệ hoàn thành và xu hướng.
   */
  @Get('productivity')
  @Roles(Role.PARENT)
  @ApiOperation({ summary: 'Lấy thống kê năng suất hoàn thành việc nhà' })
  @ApiResponse({
    status: 200,
    type: ProductivityResponseDto,
    description: 'Trả về tỷ lệ hoàn thành công việc và xu hướng',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getProductivity(@Req() req: any, @Query() query: AnalyticsQueryDto) {
    return this.analyticsService.getProductivity(
      req.user.familyId,
      query.timeframe,
    );
  }

  /**
   * Lấy dữ liệu thống kê dòng tiền (Cashflow) sao thưởng của gia đình.
   * Tổng hợp sao kiếm được (từ việc nhà duyệt) và sao đã tiêu (mua đồ trong shop).
   *
   * @param req - Request object chứa thông tin user (familyId).
   * @param query - DTO chứa tham số lọc thời gian (timeframe).
   * @returns {Promise<CashflowResponseDto>} Tổng thu, chi và dữ liệu biểu đồ.
   */
  @Get('cashflow')
  @Roles(Role.PARENT)
  @ApiOperation({ summary: 'Lấy thống kê thu chi sao' })
  @ApiResponse({
    status: 200,
    type: CashflowResponseDto,
    description: 'Trả về tổng thu, chi, và dữ liệu biểu đồ',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getCashflow(@Req() req: any, @Query() query: AnalyticsQueryDto) {
    return this.analyticsService.getCashflow(
      req.user.familyId,
      query.timeframe,
    );
  }

  /**
   * Lấy danh sách các nhận xét tự động (Insights) từ AI dành cho phụ huynh.
   * Dữ liệu này đã được lưu sẵn trong Database bởi hệ thống Cronjob chạy hàng ngày.
   *
   * @param req - Request object chứa thông tin user (familyId).
   * @returns {Promise<InsightDto[]>} Mảng các nhận xét tổng quan.
   */
  @Get('insights')
  @Roles(Role.PARENT)
  @ApiOperation({ summary: 'Lấy nhận xét tự động từ AI (đã lưu trong DB)' })
  @ApiResponse({
    status: 200,
    type: [InsightDto],
    description: 'Trả về mảng lịch sử các nhận xét',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getInsights(@Req() req: any) {
    return this.analyticsService.getInsights(req.user.familyId);
  }

  /**
   * Endpoint cập nhật khẩn cấp (Manual Trigger) để yêu cầu AI sinh nhận xét mới ngay lập tức.
   * Thay vì chờ Cronjob nửa đêm, hàm này sẽ ném job vào queue ngay và cập nhật dữ liệu.
   *
   * @param req - Request object chứa thông tin user (familyId).
   * @returns {Promise<SuccessResponseDto>} Kết quả bắt đầu quá trình sinh nhận xét.
   */
  @Post('insights/trigger')
  @Roles(Role.PARENT)
  @ApiOperation({
    summary: 'Cập nhật nhanh: Yêu cầu AI sinh nhận xét mới ngay lập tức',
  })
  @ApiResponse({
    status: 200,
    type: SuccessResponseDto,
    description: 'Bắt đầu quá trình sinh nhận xét thủ công',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async triggerInsightsUpdate(@Req() req: any) {
    return this.analyticsService.triggerQuickInsightsUpdate(req.user.familyId);
  }
}
