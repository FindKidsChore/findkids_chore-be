import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Patch,
  Post,
  Req,
  UseGuards,
  UsePipes,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { ZodValidationPipe } from 'nestjs-zod';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { PushPreferencesDto } from './dto/push-preferences.dto';

@ApiTags('Notifications')
@Controller('notifications')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class NotificationsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('preferences')
  @UseGuards(RolesGuard)
  @Roles(Role.PARENT)
  @ApiOperation({ summary: 'Get the signed-in parent’s push preferences' })
  @ApiOkResponse({ type: PushPreferencesDto })
  async getPushPreferences(
    @CurrentUser('id') userId: string,
  ): Promise<PushPreferencesDto> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { pushNotificationsEnabled: true },
    });
    return { enabled: user.pushNotificationsEnabled };
  }

  @Patch('preferences')
  @UseGuards(RolesGuard)
  @Roles(Role.PARENT)
  @UsePipes(ZodValidationPipe)
  @ApiOperation({ summary: 'Update the signed-in parent’s push preferences' })
  @ApiOkResponse({ type: PushPreferencesDto })
  async updatePushPreferences(
    @CurrentUser('id') userId: string,
    @Body() dto: PushPreferencesDto,
  ): Promise<PushPreferencesDto> {
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { pushNotificationsEnabled: dto.enabled },
      select: { pushNotificationsEnabled: true },
    });
    return { enabled: user.pushNotificationsEnabled };
  }

  @Post('device-token')
  @ApiOperation({ summary: 'Đăng ký push token cho thiết bị hiện tại' })
  async registerDeviceToken(@Req() req: any, @Body() body: { token?: string }) {
    const token = body?.token?.trim();
    if (!token || token.length > 4096) {
      throw new BadRequestException('Device token không hợp lệ');
    }
    const userId = req.user.sub || req.user.id;
    await this.prisma.$transaction(async (tx) => {
      // One physical push token may belong to only the currently signed-in user.
      // Serialize concurrent registrations of the same token across accounts.
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${token}, 0))`;
      const previousOwners = await tx.user.findMany({
        where: { id: { not: userId }, deviceTokens: { has: token } },
        select: { id: true, deviceTokens: true },
      });
      for (const owner of previousOwners) {
        await tx.user.update({
          where: { id: owner.id },
          data: {
            deviceTokens: owner.deviceTokens.filter((value) => value !== token),
          },
        });
      }
      const user = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        select: { deviceTokens: true },
      });
      const deviceTokens = Array.from(
        new Set([...user.deviceTokens, token]),
      ).slice(-10);
      await tx.user.update({
        where: { id: userId },
        data: { deviceTokens },
      });
    });
    return { registered: true };
  }
}
