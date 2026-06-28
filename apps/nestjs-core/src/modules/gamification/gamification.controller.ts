import {
  Controller,
  Post,
  Get,
  Body,
  UseGuards,
  Request,
} from '@nestjs/common';
import { GamificationService } from './gamification.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';

@Controller('api/v1/gamification')
@UseGuards(JwtAuthGuard, RolesGuard)
export class GamificationController {
  constructor(private readonly gamificationService: GamificationService) {}

  @Post('checkin')
  @Roles('KID')
  async checkIn(@Request() req, @Body('isRetroactive') isRetroactive: boolean) {
    return this.gamificationService.checkIn(
      req.user.id,
      isRetroactive || false,
    );
  }

  @Post('check-level')
  async checkLevel(@Body('childId') childId: string) {
    return this.gamificationService.checkLevel(childId);
  }

  @Get('titles')
  getTitlesRoadmap() {
    return this.gamificationService.getTitlesRoadmap();
  }
}
