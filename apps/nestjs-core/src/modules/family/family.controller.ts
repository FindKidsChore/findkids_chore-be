import {
  Controller,
  Get,
  Put,
  Delete,
  Body,
  Param,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { FamilyService } from './family.service';
import { UpdateKidProfileDto } from './dto/family.dto';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('Family Management')
@Controller('api/v1/family')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class FamilyController {
  constructor(private readonly familyService: FamilyService) {}

  @Get()
  @ApiOperation({ summary: 'Get family space details and members' })
  async getFamilyDetails(@CurrentUser() user: any) {
    return this.familyService.getFamilyDetails(user.familyId);
  }

  @Put('members/:childId')
  @ApiOperation({ summary: 'Update kid profile (Parent only)' })
  async updateKidProfile(
    @CurrentUser() user: any,
    @Param('childId') childId: string,
    @Body() dto: UpdateKidProfileDto,
  ) {
    return this.familyService.updateKidProfile(
      user.sub,
      user.familyId,
      childId,
      dto,
    );
  }

  @Delete('members/:childId')
  @ApiOperation({ summary: 'Remove a kid from the family (Parent only)' })
  async removeKid(@CurrentUser() user: any, @Param('childId') childId: string) {
    return this.familyService.deleteKid(user.sub, user.familyId, childId);
  }
}
