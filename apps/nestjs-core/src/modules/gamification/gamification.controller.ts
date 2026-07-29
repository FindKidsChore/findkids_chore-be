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

@ApiTags('Gamification')
@ApiBearerAuth()
@Controller('api/v1/gamification')
@UseGuards(JwtAuthGuard, RolesGuard)
export class GamificationController {
  constructor(private readonly gamificationService: GamificationService) {}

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
