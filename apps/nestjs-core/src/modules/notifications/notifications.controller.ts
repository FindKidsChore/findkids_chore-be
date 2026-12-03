import {
  BadRequestException,
  Body,
  Controller,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';

@ApiTags('Notifications')
@Controller('notifications')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class NotificationsController {
  constructor(private readonly prisma: PrismaService) {}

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
          data: { deviceTokens: owner.deviceTokens.filter((value) => value !== token) },
        });
      }
      const user = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        select: { deviceTokens: true },
      });
      const deviceTokens = Array.from(new Set([...user.deviceTokens, token])).slice(-10);
      await tx.user.update({
        where: { id: userId },
        data: { deviceTokens },
      });
    });
    return { registered: true };
  }
}
