import {
  Controller,
  ForbiddenException,
  Get,
  Param,
  Patch,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import {
  AchievementCollectionDto,
  AchievementSeenDto,
} from './achievements.dto';
import { AchievementsService } from './achievements.service';

interface Actor {
  id: string;
  familyId: string | null;
  role: Role;
}
@ApiTags('Achievements')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@ApiResponse({ status: 401, description: 'Authentication required' })
@ApiResponse({ status: 403, description: 'Role or family membership required' })
@ApiResponse({
  status: 404,
  description: 'Kid or achievement not found in authenticated scope',
})
@Controller('api/v1/achievements')
export class AchievementsController {
  constructor(private readonly achievements: AchievementsService) {}
  @Get('me')
  @ApiOperation({ summary: 'Get the current kid achievement collection' })
  @ApiResponse({ status: 200, type: AchievementCollectionDto })
  me(@CurrentUser() user: Actor) {
    if (user.role !== 'KID' || !user.familyId) throw new ForbiddenException();
    return this.achievements.collection(user.id, user.familyId);
  }
  @Get('kids/:kidId')
  @ApiOperation({
    summary: 'Parent views achievements of a kid in their family',
  })
  @ApiResponse({ status: 200, type: AchievementCollectionDto })
  kid(@CurrentUser() user: Actor, @Param('kidId') kidId: string) {
    if (user.role !== 'PARENT' || !user.familyId)
      throw new ForbiddenException();
    return this.achievements.collection(kidId, user.familyId);
  }
  @Patch('me/:code/seen')
  @ApiOperation({
    summary: 'Acknowledge an unlocked achievement, idempotently',
  })
  @ApiResponse({ status: 200, type: AchievementSeenDto })
  seen(@CurrentUser() user: Actor, @Param('code') code: string) {
    if (user.role !== 'KID' || !user.familyId) throw new ForbiddenException();
    return this.achievements.seen(user.id, user.familyId, code);
  }
}
