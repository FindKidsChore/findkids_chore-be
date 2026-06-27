import { Controller, Post, Body, UseGuards, Get, Res } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { AuthService } from './auth.service';
import {
  SocialLoginDto,
  CreateInviteCodeDto,
  KidJoinDto,
  ParentJoinDto,
  ParentPinDto,
} from './dto/auth.dto';
import { JwtAuthGuard } from './strategies/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { Response } from 'express';

@ApiTags('Authentication')
@Controller('api/v1/auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('parent/social-login')
  @ApiOperation({ summary: 'Parent Social Login (Google/Apple)' })
  @ApiResponse({ status: 200, description: 'Login successful' })
  async socialLogin(@Body() dto: SocialLoginDto) {
    return this.authService.socialLogin(dto);
  }

  @Post('invite-code')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create invite code for a kid' })
  async createInviteCode(
    @CurrentUser() user: any,
    @Body() dto: CreateInviteCodeDto,
  ) {
    return this.authService.createInviteCodeForKid(
      user.sub,
      user.familyId,
      dto.childName,
    );
  }

  @Post('parent/invite-code')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create invite code for another parent' })
  async createParentInviteCode(@CurrentUser() user: any) {
    return this.authService.createInviteCodeForParent(user.sub, user.familyId);
  }

  @Post('parent/join')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Parent joins existing family using invite code' })
  async parentJoin(@CurrentUser() user: any, @Body() dto: ParentJoinDto) {
    return this.authService.parentJoin(user.sub, dto);
  }

  @Post('kid/join')
  @ApiOperation({ summary: 'Kid login using 6-digit invite code' })
  async kidJoin(@Body() dto: KidJoinDto) {
    return this.authService.kidJoin(dto);
  }

  @Post('parent/pin')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Set Parent PIN' })
  async setParentPin(@CurrentUser() user: any, @Body() dto: ParentPinDto) {
    return this.authService.setParentPin(user.sub, dto);
  }

  @Post('parent/verify-pin')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Verify Parent PIN' })
  async verifyParentPin(@CurrentUser() user: any, @Body() dto: ParentPinDto) {
    return this.authService.verifyParentPin(user.sub, dto);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get current user profile & Sliding Session' })
  async getMe(
    @CurrentUser() user: any,
    @Res({ passthrough: true }) res: Response,
  ) {
    const profile = await this.authService.getMe(user.sub);

    // Sliding session: Renew token
    const tokens = this.authService.generateToken({
      id: profile.id,
      role: profile.role,
      familyId: profile.familyId,
    });
    res.setHeader('x-token', tokens.accessToken);

    return profile;
  }
}
