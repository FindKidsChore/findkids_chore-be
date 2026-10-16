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
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { deviceTokens: true },
    });
    const deviceTokens = Array.from(
      new Set([...(user?.deviceTokens || []), token]),
    ).slice(-10);
    await this.prisma.user.update({
      where: { id: userId },
      data: { deviceTokens },
    });
    return { registered: true };
  }
}
