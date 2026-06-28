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
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiQuery,
  ApiResponse,
} from '@nestjs/swagger';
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
  @ApiResponse({ status: 201, description: 'Chore created successfully' })
  @ApiResponse({ status: 400, description: 'Bad Request (Validation failed)' })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized (Only parents can create)',
  })
  async createChore(@CurrentUser() user: any, @Body() dto: CreateChoreDto) {
    return this.choreService.createChore(user.id, user.familyId, dto);
  }

  @Get('templates')
  @ApiOperation({
    summary: 'Get list of task templates for quick chore creation',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns an array of chore templates',
  })
  async getTemplates() {
    return this.choreService.getTemplates();
  }

  @Get('family')
  @ApiOperation({ summary: 'Get all chores for the family' })
  @ApiQuery({
    name: 'date',
    required: false,
    type: String,
    description: 'Filter by date (YYYY-MM-DD)',
  })
  @ApiResponse({ status: 200, description: 'Returns an array of chores' })
  async getFamilyChores(
    @CurrentUser() user: any,
    @Query('date') date?: string,
  ) {
    return this.choreService.getFamilyChores(user.familyId, date);
  }

  @Get('kid/:kidId')
  @ApiOperation({ summary: 'Get all chores for a specific kid' })
  @ApiResponse({
    status: 200,
    description: 'Returns an array of chores assigned to the kid',
  })
  async getKidChores(@CurrentUser() user: any, @Param('kidId') kidId: string) {
    return this.choreService.getKidChores(user.familyId, kidId);
  }

  @Put(':id/submit')
  @ApiOperation({ summary: 'Kid submits a chore (Kid only)' })
  @ApiResponse({
    status: 200,
    description:
      'Chore submitted successfully (Waiting for approval or auto-approved)',
  })
  @ApiResponse({
    status: 400,
    description: 'Bad Request (e.g., proof required but missing)',
  })
  async submitChore(
    @CurrentUser() user: any,
    @Param('id') choreId: string,
    @Body() dto: SubmitChoreDto,
  ) {
    return this.choreService.submitChore(user.id, user.familyId, choreId, dto);
  }

  @Put(':id/review')
  @ApiOperation({ summary: 'Parent reviews a chore (Parent only)' })
  @ApiResponse({
    status: 200,
    description: 'Chore reviewed successfully (Stars awarded if approved)',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async reviewChore(
    @CurrentUser() user: any,
    @Param('id') choreId: string,
    @Body() dto: ReviewChoreDto,
  ) {
    return this.choreService.reviewChore(user.id, user.familyId, choreId, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a chore (Parent only)' })
  @ApiResponse({ status: 200, description: 'Chore deleted successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async deleteChore(@CurrentUser() user: any, @Param('id') choreId: string) {
    return this.choreService.deleteChore(user.id, user.familyId, choreId);
  }
}
