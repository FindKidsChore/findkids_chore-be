import {
  Controller,
  Post,
  Get,
  Body,
  UseGuards,
  Request,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { GamificationService } from './gamification.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CheckInDto, CheckLevelDto } from './dto/gamification.dto';

@ApiTags('Gamification')
@ApiBearerAuth()
@Controller('api/v1/gamification')
@UseGuards(JwtAuthGuard, RolesGuard)
export class GamificationController {
  constructor(private readonly gamificationService: GamificationService) {}

  @Post('checkin')
  @Roles('KID')
  @ApiOperation({ summary: 'Kid daily check-in (Kid only)' })
  @ApiResponse({ status: 201, description: 'Check-in successful' })
  async checkIn(@Request() req, @Body() dto: CheckInDto) {
    return this.gamificationService.checkIn(
      req.user.id,
      dto.isRetroactive || false,
    );
  }

  @Post('check-level')
  @ApiOperation({ summary: 'Check and update kid level' })
  @ApiResponse({ status: 201, description: 'Level checked successfully' })
  async checkLevel(@Body() dto: CheckLevelDto) {
    return this.gamificationService.checkLevel(dto.childId);
  }

  @Get('titles')
  @ApiOperation({ summary: 'Get titles roadmap' })
  @ApiResponse({ status: 200, description: 'Titles roadmap retrieved successfully' })
  getTitlesRoadmap() {
    return this.gamificationService.getTitlesRoadmap();
  }
}
