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

@ApiTags('Analytics')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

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
