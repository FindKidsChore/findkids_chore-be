import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  Req,
  UseGuards,
  UsePipes,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { ZodValidationPipe } from 'nestjs-zod';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { ChildStatisticsService } from './child-statistics.service';
import {
  ChildStatisticsDto,
  ChildStatisticsQueryDto,
} from './dto/analytics.dto';

/** Reports for a child within the authenticated parent's family. */
@ApiTags('Analytics')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('analytics')
export class ChildStatisticsController {
  constructor(
    private readonly childStatisticsService: ChildStatisticsService,
  ) {}

  /** Read task and star activity for a family-local date range. */
  @Get('children/:kidId/summary')
  @Roles(Role.PARENT)
  @UsePipes(ZodValidationPipe)
  @ApiOperation({
    operationId: 'AnalyticsController_getChildStatistics',
    summary: 'Get statistics for a child in the current family',
  })
  @ApiParam({ name: 'kidId', type: String, format: 'uuid' })
  @ApiResponse({ status: 200, type: ChildStatisticsDto })
  @ApiResponse({ status: 400, description: 'Invalid date range or child ID' })
  @ApiResponse({ status: 401, description: 'Authentication required' })
  @ApiResponse({ status: 403, description: 'Parent role required' })
  @ApiResponse({ status: 404, description: 'Child not found in this family' })
  getChildStatistics(
    @Req() req: { user: { familyId?: string } },
    @Param('kidId', ParseUUIDPipe) kidId: string,
    @Query() query: ChildStatisticsQueryDto,
  ) {
    return this.childStatisticsService.getSummary(
      req.user.familyId,
      kidId,
      query,
    );
  }
}
