import {
  Controller,
  Post,
  Get,
  Put,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  UsePipes,
  ForbiddenException,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiQuery,
  ApiResponse,
} from '@nestjs/swagger';
import { ChoreService } from './chore.service';
import { ZodValidationPipe } from 'nestjs-zod';
import {
  CreateChoreDto,
  CreateChoreBatchDto,
  ChoreBatchResultDto,
  UpdateChoreDto,
  SubmitChoreDto,
  ReviewChoreDto,
  ChoreDto,
  ChoreTemplateDto,
} from './dto/chore.dto';
import { SuccessResponseDto } from '../family/dto/family.dto';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RateLimited } from '../../common/rate-limit/rate-limit.decorator';

@ApiTags('Chores Management')
@Controller('api/v1/chores')
@UseGuards(JwtAuthGuard)
@UsePipes(ZodValidationPipe)
@ApiBearerAuth()
export class ChoreController {
  constructor(private readonly choreService: ChoreService) {}

  /**
   * Tạo một việc nhà mới cho bé.
   * Chỉ dành cho Phụ huynh (Parent).
   * @param user Thông tin Phụ huynh đang đăng nhập
   * @param dto Dữ liệu tạo việc nhà
   */

  @Post()
  @ApiOperation({ summary: 'Create a new chore for a kid (Parent only)' })
  @ApiResponse({
    status: 201,
    type: ChoreDto,
    description: 'Chore created successfully',
  })
  @ApiResponse({ status: 400, description: 'Bad Request (Validation failed)' })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized (Only parents can create)',
  })
  async createChore(@CurrentUser() user: any, @Body() dto: CreateChoreDto) {
    return this.choreService.createChore(user.id, user.familyId, dto);
  }

  /** Assign the same chore to several children in the authenticated family. */
  @Post('batch')
  @ApiOperation({
    summary: 'Assign a chore to multiple children (Parent only)',
  })
  @ApiResponse({ status: 201, type: ChoreBatchResultDto })
  @ApiResponse({ status: 400, description: 'Invalid assignment or recipients' })
  @ApiResponse({ status: 401, description: 'A parent account is required' })
  @ApiResponse({
    status: 404,
    description: 'A child was not found in this family',
  })
  @ApiResponse({
    status: 409,
    description: 'Request ID already used for a different assignment',
  })
  createChoreBatch(
    @CurrentUser() user: { id: string; familyId: string },
    @Body() dto: CreateChoreBatchDto,
  ): Promise<ChoreBatchResultDto> {
    return this.choreService.createChoreBatch(user.id, user.familyId, dto);
  }
  /**
   * Lấy danh sách các mẫu việc nhà có sẵn (Task Templates).
   * Dùng để gợi ý cho phụ huynh khi tạo việc nhà.
   */
  @Get('templates')
  @ApiOperation({
    summary: 'Get list of task templates for quick chore creation',
  })
  @ApiResponse({
    status: 200,
    type: [ChoreTemplateDto],
    description: 'Returns an array of chore templates',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getTemplates() {
    return this.choreService.getTemplates();
  }
  /**
   * Lấy danh sách toàn bộ việc nhà của gia đình.
   * Có thể lọc theo ngày.
   * @param user Thông tin người dùng hiện tại
   * @param date Ngày muốn lọc (YYYY-MM-DD)
   */
  @Get('family')
  @ApiQuery({
    name: 'dateFrom',
    required: false,
    type: String,
    description:
      'UTC instant bounding the local calendar day; supply both bounds (maximum 25 hours).',
  })
  @ApiQuery({
    name: 'dateTo',
    required: false,
    type: String,
    description:
      'UTC instant bounding the local calendar day; supply both bounds (maximum 25 hours).',
  })
  @ApiOperation({ summary: 'Get all chores for the family' })
  @ApiQuery({
    name: 'date',
    required: false,
    type: String,
    description: 'Filter by date (YYYY-MM-DD)',
  })
  @ApiResponse({
    status: 200,
    type: [ChoreDto],
    description: 'Returns an array of chores',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getFamilyChores(
    @CurrentUser() user: any,
    @Query('date') date?: string,
    @Query('dateFrom') from?: string,
    @Query('dateTo') to?: string,
  ) {
    return this.choreService.getFamilyChores(user.familyId, date, from, to);
  }
  /**
   * Lấy danh sách việc nhà được giao cho một bé cụ thể.
   * @param user Thông tin người dùng hiện tại
   * @param kidId ID của bé
   */
  @Get('kid/:kidId')
  @ApiQuery({
    name: 'dateFrom',
    required: false,
    type: String,
    description:
      'UTC instant bounding the local calendar day; supply both bounds (maximum 25 hours).',
  })
  @ApiQuery({
    name: 'dateTo',
    required: false,
    type: String,
    description:
      'UTC instant bounding the local calendar day; supply both bounds (maximum 25 hours).',
  })
  @ApiOperation({ summary: 'Get all chores for a specific kid' })
  @ApiResponse({
    status: 200,
    type: [ChoreDto],
    description: 'Returns an array of chores assigned to the kid',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getKidChores(
    @CurrentUser() user: any,
    @Param('kidId') kidId: string,
    @Query('dateFrom') from?: string,
    @Query('dateTo') to?: string,
  ) {
    return this.choreService.getKidChores(user.familyId, kidId, from, to);
  }

  /**
   * Bé nộp kết quả việc nhà (hoàn thành).
   * Có thể yêu cầu upload ảnh minh chứng (nếu có yêu cầu từ phụ huynh).
   * @param user Thông tin bé đang đăng nhập
   * @param id ID của việc nhà
   * @param dto Dữ liệu nộp (VD: imageUrl)
   */
  @Put(':id/submit')
  @RateLimited('choreSubmit')
  @ApiOperation({ summary: 'Kid submits a chore (Kid only)' })
  @ApiResponse({
    status: 200,
    type: ChoreDto,
    description:
      'Chore submitted successfully (Waiting for approval or auto-approved)',
  })
  @ApiResponse({
    status: 400,
    description: 'Bad Request (e.g., proof required but missing)',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({
    status: 409,
    description: 'Chore changed concurrently; reload before retry',
  })
  @ApiResponse({ status: 404, description: 'Chore not found' })
  async submitChore(
    @CurrentUser() user: any,
    @Param('id') choreId: string,
    @Body() dto: SubmitChoreDto,
  ) {
    return this.choreService.submitChore(user.id, user.familyId, choreId, dto);
  }

  @Put(':id/review')
  @ApiOperation({
    summary: 'Review a submission or directly confirm completion (Parent only)',
    description:
      'Rejecting a submission requires a parent-selected retryDueDate at least 30 minutes ahead, within 08:00–21:00 Vietnam time. The original occurrence date is retained. Awaiting review is exempt from overdue penalties.',
  })
  @ApiResponse({
    status: 200,
    type: ChoreDto,
    description: 'Chore reviewed successfully (Stars awarded if approved)',
  })
  @ApiResponse({ status: 400, description: 'Bad Request' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Parent role required' })
  @ApiResponse({
    status: 409,
    description: 'Chore changed concurrently; reload before retry',
  })
  @ApiResponse({ status: 404, description: 'Chore not found' })
  async reviewChore(
    @CurrentUser() user: { id: string; familyId: string; role: string },
    @Param('id') choreId: string,
    @Body() dto: ReviewChoreDto,
  ) {
    if (user.role !== 'PARENT') throw new ForbiddenException();
    return this.choreService.reviewChore(user.id, user.familyId, choreId, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a chore (Parent only)' })
  @ApiResponse({
    status: 200,
    type: ChoreDto,
    description: 'Chore updated successfully',
  })
  @ApiResponse({ status: 400, description: 'Bad Request' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({
    status: 409,
    description: 'Chore changed concurrently; reload before retry',
  })
  @ApiResponse({ status: 404, description: 'Chore not found' })
  @ApiQuery({
    name: 'scope',
    required: false,
    enum: ['SINGLE', 'ALL_FOLLOWING', 'ALL'],
    description: 'Default SINGLE for recurring chores',
  })
  @ApiQuery({
    name: 'targetDate',
    required: false,
    type: String,
    description: 'Selected local calendar date (YYYY-MM-DD)',
  })
  async updateChore(
    @CurrentUser() user: any,
    @Param('id') choreId: string,
    @Body() dto: UpdateChoreDto,
    @Query('scope') scope?: string,
    @Query('targetDate') targetDate?: string,
  ) {
    return this.choreService.updateChore(
      user.id,
      user.familyId,
      choreId,
      dto,
      scope,
      targetDate,
    );
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a chore (Parent only)' })
  @ApiResponse({
    status: 200,
    type: SuccessResponseDto,
    description: 'Chore deleted successfully',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({
    status: 409,
    description: 'Chore changed concurrently; reload before retry',
  })
  @ApiResponse({ status: 404, description: 'Chore not found' })
  @ApiQuery({
    name: 'scope',
    required: false,
    enum: ['SINGLE', 'ALL_FOLLOWING', 'ALL'],
    description: 'Default SINGLE for recurring chores',
  })
  @ApiQuery({
    name: 'targetDate',
    required: false,
    type: String,
    description: 'Selected local calendar date (YYYY-MM-DD)',
  })
  async deleteChore(
    @CurrentUser() user: any,
    @Param('id') choreId: string,
    @Query('scope') scope?: string,
    @Query('targetDate') targetDate?: string,
  ) {
    return this.choreService.deleteChore(
      user.id,
      user.familyId,
      choreId,
      scope,
      targetDate,
    );
  }
}
