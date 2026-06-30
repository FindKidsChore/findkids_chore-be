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
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiResponse,
} from '@nestjs/swagger';
import { FamilyService } from './family.service';
import { UpdateKidProfileDto, UpdateFamilyDto } from './dto/family.dto';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('Family Management')
@Controller('api/v1/family')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class FamilyController {
  constructor(private readonly familyService: FamilyService) {}

  /**
   * Lấy thông tin chi tiết của Gia đình, bao gồm danh sách các thành viên.
   * @param user Thông tin người dùng hiện tại
   */
  @Get()
  @ApiOperation({ summary: 'Get family space details and members' })
  @ApiResponse({
    status: 200,
    description: 'Returns family details and members',
  })
  async getFamilyDetails(@CurrentUser() user: any) {
    return this.familyService.getFamilyDetails(user.familyId);
  }
  /**
   * Cập nhật hồ sơ của Trẻ (Tên, Ảnh đại diện...).
   * Chỉ dành cho Phụ huynh (Parent).
   * @param user Thông tin Phụ huynh
   * @param childId ID của Trẻ
   * @param dto Dữ liệu cập nhật
   */
  @Put('members/:childId')
  @ApiOperation({ summary: 'Update kid profile (Parent only)' })
  @ApiResponse({ status: 200, description: 'Kid profile updated successfully' })
  @ApiResponse({ status: 404, description: 'Kid not found' })
  async updateKidProfile(
    @CurrentUser() user: any,
    @Param('childId') childId: string,
    @Body() dto: UpdateKidProfileDto,
  ) {
    return this.familyService.updateKidProfile(
      user.id,
      user.familyId,
      childId,
      dto,
    );
  }
  /**
   * Xóa một Trẻ khỏi Gia đình.
   * Hành động này có thể đi kèm việc xóa các dữ liệu liên quan.
   * Chỉ dành cho Phụ huynh (Parent).
   * @param user Thông tin Phụ huynh
   * @param childId ID của Trẻ cần xóa
   */
  @Delete('members/:childId')
  @ApiOperation({ summary: 'Remove a kid from the family (Parent only)' })
  @ApiResponse({ status: 200, description: 'Kid removed successfully' })
  async removeKid(@CurrentUser() user: any, @Param('childId') childId: string) {
    return this.familyService.deleteKid(user.id, user.familyId, childId);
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
    description: 'Family settings updated successfully',
  })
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
  @ApiOperation({
    summary: 'Leave the family and transfer chores (Parent only)',
  })
  @ApiResponse({ status: 200, description: 'Successfully left the family' })
  async leaveFamily(@CurrentUser() user: any) {
    return this.familyService.leaveFamily(user.id, user.familyId);
  }
}
