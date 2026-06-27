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
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiBody } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Role } from '@prisma/client';
import type { User } from '@prisma/client';
import { RegisterDto, LoginDto, LoginGoogleDto, LoginWithCodeDto } from './dto/auth.dto';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @ApiOperation({ summary: 'Đăng ký tài khoản người lớn (Parent)' })
  @ApiResponse({ status: 201, description: 'Đăng ký thành công, trả về thông tin user và Token' })
  async register(@Body() dto: RegisterDto) {
    return this.authService.registerLocal(dto);
  }

  @HttpCode(HttpStatus.OK)
  @Post('login')
  @ApiOperation({ summary: 'Đăng nhập người dùng bằng email và mật khẩu' })
  @ApiResponse({ status: 200, description: 'Đăng nhập thành công trả về Token' })
  async login(@Body() dto: LoginDto) {
    return this.authService.loginLocal(dto);
  }

  @HttpCode(HttpStatus.OK)
  @Post('google')
  @ApiOperation({ summary: 'Đăng nhập bằng Google Token' })
  @ApiResponse({ status: 200, description: 'Đăng nhập thành công trả về Token' })
  @ApiBody({ type: LoginGoogleDto })
  async loginGoogle(@Body('token') token: string) {
    return this.authService.loginGoogle(token);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.PARENT)
  @ApiBearerAuth()
  @Post('code/generate/:userId')
  @ApiOperation({ summary: 'Tạo mã đăng nhập (6 số) cho tài khoản trẻ em' })
  @ApiResponse({ status: 201, description: 'Tạo mã thành công, mã có hiệu lực 24h' })
  async generateCode(
    @Param('userId') userId: string,
    @CurrentUser() user: User,
  ) {
    return this.authService.generateLoginCode(userId, user.familyId);
  }

  @HttpCode(HttpStatus.OK)
  @Post('code/login')
  @ApiOperation({ summary: 'Đăng nhập bằng mã Code (dành cho trẻ em)' })
  @ApiResponse({ status: 200, description: 'Đăng nhập thành công trả về Token' })
  @ApiBody({ type: LoginWithCodeDto })
  async loginWithCode(@Body('code') code: string) {
    return this.authService.loginWithCode(code);
  }

  // --- SLIDING SESSION --- //

  @UseGuards(JwtAuthGuard)
  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Lấy thông tin người dùng hiện tại (kèm theo cơ chế Sliding Session)' })
  @ApiResponse({ status: 200, description: 'Thông tin người dùng, kèm theo header x-token nếu token được làm mới' })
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
