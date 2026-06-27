import {
  Controller,
  Post,
  Get,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { ChoreService } from './chore.service';
import {
  CreateChoreDto,
  SubmitChoreDto,
  ReviewChoreDto,
} from './dto/chore.dto';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('Chores Management')
@Controller('api/v1/chores')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class ChoreController {
  constructor(private readonly choreService: ChoreService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new chore for a kid (Parent only)' })
  async createChore(@CurrentUser() user: any, @Body() dto: CreateChoreDto) {
    return this.choreService.createChore(user.id, user.familyId, dto);
  }

  @Get('family')
  @ApiOperation({ summary: 'Get all chores for the family' })
  @ApiQuery({ name: 'date', required: false, type: String, description: 'Filter by date (YYYY-MM-DD)' })
  async getFamilyChores(
    @CurrentUser() user: any,
    @Query('date') date?: string,
  ) {
    return this.choreService.getFamilyChores(user.familyId, date);
  }

  @Get('kid/:kidId')
  @ApiOperation({ summary: 'Get all chores for a specific kid' })
  async getKidChores(
    @CurrentUser() user: any,
    @Param('kidId') kidId: string,
  ) {
    return this.choreService.getKidChores(user.familyId, kidId);
  }

  @Put(':id/submit')
  @ApiOperation({ summary: 'Kid submits a chore (Kid only)' })
  async submitChore(
    @CurrentUser() user: any,
    @Param('id') choreId: string,
    @Body() dto: SubmitChoreDto,
  ) {
    return this.choreService.submitChore(user.id, user.familyId, choreId, dto);
  }

  @Put(':id/review')
  @ApiOperation({ summary: 'Parent reviews a chore (Parent only)' })
  async reviewChore(
    @CurrentUser() user: any,
    @Param('id') choreId: string,
    @Body() dto: ReviewChoreDto,
  ) {
    return this.choreService.reviewChore(user.id, user.familyId, choreId, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a chore (Parent only)' })
  async deleteChore(@CurrentUser() user: any, @Param('id') choreId: string) {
    return this.choreService.deleteChore(user.id, user.familyId, choreId);
  }
}
