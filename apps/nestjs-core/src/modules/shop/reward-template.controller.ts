import { Controller, Get, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { RewardTemplateDto } from './dto/shop.dto';
import { ShopService } from './shop.service';

@ApiTags('Reward Templates')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('api/v1/reward-templates')
export class RewardTemplateController {
  constructor(private readonly shopService: ShopService) {}

  @Get()
  @ApiOperation({ summary: 'Get curated reward suggestions' })
  @ApiResponse({ status: 200, type: [RewardTemplateDto] })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  getRewardTemplates() {
    return this.shopService.getRewardTemplates();
  }
}
