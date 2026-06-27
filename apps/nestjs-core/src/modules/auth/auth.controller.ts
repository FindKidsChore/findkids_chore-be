import {
  Controller,
  Post,
  Body,
  UseGuards,
  Param,
  HttpCode,
  HttpStatus,
  Get,
  Req,
  Res,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Role } from '@prisma/client';
import type { User } from '@prisma/client';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  async register(@Body() dto: any) {
    // DTO validation should be added here
    return this.authService.registerLocal(dto);
  }

  @HttpCode(HttpStatus.OK)
  @Post('login')
  async login(@Body() dto: any) {
    return this.authService.loginLocal(dto);
  }

  @HttpCode(HttpStatus.OK)
  @Post('google')
  async loginGoogle(@Body('token') token: string) {
    return this.authService.loginGoogle(token);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.PARENT)
  @Post('code/generate/:userId')
  async generateCode(
    @Param('userId') userId: string,
    @CurrentUser() user: User,
  ) {
    return this.authService.generateLoginCode(userId, user.familyId);
  }

  @HttpCode(HttpStatus.OK)
  @Post('code/login')
  async loginWithCode(@Body('code') code: string) {
    return this.authService.loginWithCode(code);
  }

  // --- SLIDING SESSION --- //

  @UseGuards(JwtAuthGuard)
  @Get('me')
  getMe(
    @CurrentUser() user: User,
    @Req() req: any,
    @Res({ passthrough: true }) res: any,
  ) {
    // Extract current token from header
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const currentToken = authHeader.split(' ')[1];

      // Check if we need to renew the token (e.g. < 1 day left)
      const newToken = this.authService.renewTokenIfNeeded(currentToken);

      if (newToken) {
        // Attach new token to response header
        res.header('x-token', newToken);
        // Ensure CORS exposes the header so client can read it
        res.header('Access-Control-Expose-Headers', 'x-token');
      }
    }

    return user;
  }
}
