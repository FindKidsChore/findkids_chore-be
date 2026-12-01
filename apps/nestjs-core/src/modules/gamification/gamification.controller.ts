import {
  Controller,
  Post,
  Get,
  Body,
  UseGuards,
  Request,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { GamificationService } from './gamification.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  CheckInDto,
  CheckLevelDto,
  CheckInResponseDto,
  CheckLevelResponseDto,
  TitleRoadmapDto,
} from './dto/gamification.dto';

/**
 * Controller xử lý các chức năng Gamification (trò chơi hóa) như:
 * Điểm danh (Check-in), Tính toán cấp độ (Leveling), Lộ trình danh hiệu (Titles Roadmap).
 */
@ApiTags('Gamification')
@ApiBearerAuth()
@Controller('api/v1/gamification')
@UseGuards(JwtAuthGuard, RolesGuard)
export class GamificationController {
  constructor(private readonly gamificationService: GamificationService) {}

  /**
   * Tính năng điểm danh hằng ngày dành riêng cho Bé (KID).
   * Điểm danh giúp tăng chuỗi ngày liên tiếp (Streak) và nhận thưởng sao.
   * Có thể điểm danh bù (Retroactive) nếu bé có vé bù.
   *
   * @param req - Request chứa thông tin user đăng nhập.
   * @param dto - Cấu hình điểm danh (có dùng vé bù hay không).
   * @returns {Promise<CheckInResponseDto>} Kết quả cộng điểm, chuỗi ngày mới.
   */
  @Post('checkin')
  @Roles('KID')
  @ApiOperation({ summary: 'Kid daily check-in (Kid only)' })
  @ApiResponse({
    status: 201,
    type: CheckInResponseDto,
    description: 'Check-in successful',
  })
  @ApiResponse({ status: 400, description: 'Bad Request' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 404, description: 'NOT_FOUND_KID' })
  async checkIn(@Request() req, @Body() dto: CheckInDto) {
    return this.gamificationService.checkIn(
      req.user.id,
      dto.isRetroactive || false,
    );
  }

  /**
   * Endpoint kích hoạt kiểm tra và nâng cấp Level cho trẻ em.
   * Có thể gọi thủ công khi Phụ huynh nạp sao hoặc hệ thống tự kích hoạt.
   *
   * @param dto - Payload chứa ID của bé cần kiểm tra (childId).
   * @returns {Promise<CheckLevelResponseDto>} Kết quả có được thăng cấp hay không.
   */
  @Post('check-level')
  @ApiOperation({ summary: 'Check and update kid level' })
  @ApiResponse({
    status: 201,
    type: CheckLevelResponseDto,
    description: 'Level checked successfully',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async checkLevel(@Body() dto: CheckLevelDto) {
    return this.gamificationService.checkLevel(dto.childId);
  }

  /**
   * Lấy cấu hình lộ trình 10 Danh hiệu (Titles Roadmap) và các đặc quyền đi kèm
   * để hiển thị giao diện tiến trình cho bé.
   *
   * @returns {TitleRoadmapDto[]} Mảng 10 cấp độ từ Người mới bắt đầu đến Siêu nhân.
   */
  @Get('titles')
  @ApiOperation({ summary: 'Get titles roadmap' })
  @ApiResponse({
    status: 200,
    type: [TitleRoadmapDto],
    description: 'Titles roadmap retrieved successfully',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  getTitlesRoadmap() {
    return this.gamificationService.getTitlesRoadmap();
  }
}
