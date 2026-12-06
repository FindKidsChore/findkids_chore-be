import {
  Controller,
  Get,
  Put,
  Delete,
  Patch,
  Post,
  Body,
  Param,
  UseGuards,
  UsePipes,
  HttpCode,
  ParseUUIDPipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiResponse,
} from '@nestjs/swagger';
import { ZodValidationPipe } from 'nestjs-zod';
import { FamilyService } from './family.service';
import {
  UpdateKidProfileDto,
  UpdateFamilyDto,
  FamilyDetailsResponseDto,
  SuccessResponseDto,
  CreateFamilyMemberDto,
  FamilyMemberDto,
  FamilyParentProfileDto,
  FamilyParentProfileResponseDto,
} from './dto/family.dto';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('Family Management')
@Controller('api/v1/family')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class FamilyController {
  constructor(private readonly familyService: FamilyService) {}

  @Get('parents/:parentId')
  @ApiOperation({ summary: 'Get a parent profile in the current family' })
  @ApiResponse({ status: 200, type: FamilyParentProfileResponseDto })
  getParentProfile(
    @CurrentUser() user: { id: string },
    @Param('parentId', ParseUUIDPipe) parentId: string,
  ): Promise<FamilyParentProfileResponseDto> {
    return this.familyService.getParentProfile(user.id, parentId);
  }

  @Post('parents')
  @UsePipes(ZodValidationPipe)
  @ApiOperation({
    summary: 'Create a pending parent profile (Family owner only)',
  })
  @ApiResponse({ status: 201, type: FamilyParentProfileResponseDto })
  createParentProfile(
    @CurrentUser() user: { id: string },
    @Body() dto: FamilyParentProfileDto,
  ): Promise<FamilyParentProfileResponseDto> {
    return this.familyService.createParentProfile(user.id, dto);
  }

  @Patch('parents/:parentId')
  @UsePipes(ZodValidationPipe)
  @ApiOperation({ summary: 'Update a parent profile' })
  @ApiResponse({ status: 200, type: FamilyParentProfileResponseDto })
  updateParentProfile(
    @CurrentUser() user: { id: string },
    @Param('parentId', ParseUUIDPipe) parentId: string,
    @Body() dto: FamilyParentProfileDto,
  ): Promise<FamilyParentProfileResponseDto> {
    return this.familyService.updateParentProfile(user.id, parentId, dto);
  }

  @Delete('parents/:parentId')
  @ApiOperation({
    summary:
      'Delete a parent profile and preserve family chore history (Family owner only)',
  })
  @ApiResponse({ status: 200, type: SuccessResponseDto })
  @ApiResponse({ status: 403, description: 'Family owner required' })
  @ApiResponse({
    status: 409,
    description: 'Another active parent is required',
  })
  deleteParentProfile(
    @CurrentUser() user: { id: string },
    @Param('parentId', ParseUUIDPipe) parentId: string,
  ): Promise<SuccessResponseDto> {
    return this.familyService.deleteParentProfile(user.id, parentId);
  }

  /**
   * Lấy thông tin chi tiết của Gia đình, bao gồm danh sách các thành viên.
   * @param user Thông tin người dùng hiện tại
   */
  @Get()
  @ApiOperation({ summary: 'Get family space details and members' })
  @ApiResponse({
    status: 200,
    type: FamilyDetailsResponseDto,
    description: 'Returns family details and members',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getFamilyDetails(@CurrentUser() user: any) {
    return this.familyService.getFamilyDetails(
      user.familyId,
      user.role === 'PARENT',
    );
  }

  /**
   * Tạo một thành viên mới (Profile) trong gia đình (có thể là KID hoặc PARENT).
   * Chỉ dành cho Phụ huynh (Parent).
   */
  @Post('members')
  @UsePipes(ZodValidationPipe)
  @ApiOperation({ summary: 'Create a new family member profile' })
  @ApiResponse({
    status: 201,
    type: FamilyMemberDto,
    description: 'Member created successfully',
  })
  @ApiResponse({ status: 400, description: 'Bad Request' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async createFamilyMember(
    @CurrentUser() user: any,
    @Body() dto: CreateFamilyMemberDto,
  ) {
    return this.familyService.addFamilyMember(user.id, user.familyId, dto);
  }

  /**
   * Cập nhật hồ sơ của Trẻ (Tên, Ảnh đại diện...).
   * Chỉ dành cho Phụ huynh (Parent).
   * @param user Thông tin Phụ huynh
   * @param childId ID của Trẻ
   * @param dto Dữ liệu cập nhật
   */
  @Put('members/:childId')
  @UsePipes(ZodValidationPipe)
  @ApiOperation({
    summary: 'Update kid profile and proof photo library setting (Parent only)',
  })
  @ApiResponse({
    status: 200,
    type: SuccessResponseDto,
    description: 'Kid profile updated successfully',
  })
  @ApiResponse({ status: 400, description: 'Bad Request' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 404, description: 'NOT_FOUND_KID' })
  async updateKidProfile(
    @CurrentUser() user: any,
    @Param('childId') childId: string,
    @Body() dto: UpdateKidProfileDto,
  ) {
    await this.familyService.updateKidProfile(
      user.id,
      user.familyId,
      childId,
      dto,
    );
    return { success: true };
  }
  /**
   * Xóa một Trẻ khỏi Gia đình.
   * Hành động này có thể đi kèm việc xóa các dữ liệu liên quan.
   * Chỉ dành cho chủ gia đình.
   * @param user Thông tin Phụ huynh
   * @param childId ID của Trẻ cần xóa
   */
  @Delete('members/:childId')
  @ApiOperation({ summary: 'Delete a kid profile (Family owner only)' })
  @ApiResponse({
    status: 200,
    type: SuccessResponseDto,
    description: 'Kid removed successfully',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Family owner required' })
  @ApiResponse({ status: 404, description: 'NOT_FOUND_KID' })
  async removeKid(
    @CurrentUser('id') userId: string,
    @Param('childId') childId: string,
  ) {
    return this.familyService.deleteKid(userId, childId);
  }

  /**
   * Cập nhật thông tin chung của Gia đình (Tên gia đình, Cài đặt...).
   * Chỉ dành cho Phụ huynh (Parent).
   * @param user Thông tin Phụ huynh
   * @param dto Dữ liệu cập nhật
   */
  @Patch()
  @ApiOperation({ summary: 'Update family settings (name, etc) - Parent only' })
  @ApiResponse({
    status: 200,
    type: SuccessResponseDto,
    description: 'Family settings updated successfully',
  })
  @ApiResponse({ status: 400, description: 'Bad Request' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async updateFamilyDetails(
    @CurrentUser() user: any,
    @Body() dto: UpdateFamilyDto,
  ) {
    return this.familyService.updateFamilyDetails(user.id, user.familyId, dto);
  }

  /**
   * Phụ huynh rời khỏi Gia đình.
   * Nếu là phụ huynh cuối cùng, có thể đi kèm logic chuyển nhượng hoặc xóa dữ liệu.
   * @param user Thông tin Phụ huynh
   */
  @Post('leave')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Leave the family and transfer chores (Parent only)',
  })
  @ApiResponse({
    status: 200,
    type: SuccessResponseDto,
    description: 'Successfully left the family',
  })
  @ApiResponse({ status: 400, description: 'Bad Request' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async leaveFamily(@CurrentUser() user: any) {
    return this.familyService.leaveFamily(user.id, user.familyId);
  }
}
