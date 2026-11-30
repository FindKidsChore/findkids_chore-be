import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Patch,
  Post,
  UseGuards,
  UsePipes,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { ZodValidationPipe } from 'nestjs-zod';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { PetNameDto, PetStreakStatusDto, RenamePetDto } from './pet-streak.dto';
import { PetStreakService } from './pet-streak.service';

interface AuthenticatedUser {
  id: string;
  role: Role;
  familyId: string | null;
}

@ApiTags('Pet Streak')
@Controller('api/v1/pet-streak')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Unauthorized' })
@ApiResponse({ status: 403, description: 'Kid family membership required' })
export class PetStreakController {
  constructor(private readonly pets: PetStreakService) {}

  @Get()
  @ApiOperation({ summary: 'Get the current kid pet streak' })
  @ApiResponse({ status: 200, type: PetStreakStatusDto })
  getStatus(@CurrentUser() user: AuthenticatedUser) {
    if (user.role !== Role.KID || !user.familyId)
      throw new ForbiddenException();
    return this.pets.getStatus(user.id, user.familyId);
  }

  @Patch('name')
  @UsePipes(ZodValidationPipe)
  @ApiOperation({ summary: 'Change the current kid pet name' })
  @ApiResponse({ status: 200, type: PetNameDto })
  @ApiResponse({ status: 400, description: 'Invalid pet name' })
  rename(@CurrentUser() user: AuthenticatedUser, @Body() body: RenamePetDto) {
    if (user.role !== Role.KID || !user.familyId)
      throw new ForbiddenException();
    return this.pets.rename(user.id, body.name);
  }

  @Post('restore')
  @HttpCode(200)
  @ApiOperation({ summary: 'Restore the current kid pet' })
  @ApiResponse({ status: 200, type: PetStreakStatusDto })
  @ApiResponse({
    status: 409,
    description: 'Pet cannot be restored or monthly limit reached',
  })
  restore(@CurrentUser() user: AuthenticatedUser) {
    if (user.role !== Role.KID || !user.familyId)
      throw new ForbiddenException();
    return this.pets.restore(user.id, user.familyId);
  }
}
