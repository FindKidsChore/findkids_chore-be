import {
  Controller,
  Post,
  Body,
  UseGuards,
  Get,
  Res,
  Req,
} from '@nestjs/common';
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
  SendOtpDto,
  VerifyOtpDto,
  RegisterDto,
  LoginDto,
  LoginResponseDto,
  RegisterResponseDto,
  InviteCodeResponseDto,
  ParentJoinResponseDto,
  AuthUserDto,
} from './dto/auth.dto';
import { SuccessResponseDto } from '../family/dto/family.dto';
import { JwtAuthGuard } from './strategies/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { Response, Request } from 'express';

@ApiTags('Authentication')
@Controller('api/v1/auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /**
   * Đăng ký tài khoản Phụ huynh bằng Email và Mật khẩu
   */
  @Post('register')
  @ApiOperation({ summary: 'Register Parent with Email & Password' })
  @ApiResponse({
    status: 201,
    type: RegisterResponseDto,
    description: 'Register successful',
  })
  @ApiResponse({ status: 400, description: 'Email already in use' })
  async register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  /**
   * Đăng nhập Phụ huynh bằng Email và Mật khẩu
   */
  @Post('login')
  @ApiOperation({ summary: 'Login Parent with Email & Password' })
  @ApiResponse({
    status: 200,
    type: LoginResponseDto,
    description: 'Login successful',
  })
  @ApiResponse({
    status: 401,
    description: 'Invalid credentials or UNVERIFIED_EMAIL',
  })
  async login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  /**
   * Đăng xuất và đưa token vào blacklist.
   */
  @Post('logout')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Logout and blacklist token' })
  @ApiResponse({ status: 200, description: 'Logout successful' })
  async logout(@Req() req: Request & { user: any }) {
    const authHeader = req.headers.authorization;
    const token = authHeader?.split(' ')[1] as string;
    return this.authService.logout(token, req.user.exp);
  }

  /**
   * Đăng nhập thông qua Google/Apple dành cho Phụ huynh.
   * Nếu là lần đầu đăng nhập, hệ thống sẽ tự động tạo tài khoản và gia đình mới (Onboarding).
   */
  @Post('parent/social-login')
  @ApiOperation({ summary: 'Parent Social Login (Google/Apple)' })
  @ApiResponse({
    status: 200,
    type: LoginResponseDto,
    description: 'Login successful',
  })
  @ApiResponse({ status: 400, description: 'BAD_REQUEST_ONLY_GOOGLE_LOGIN' })
  @ApiResponse({
    status: 401,
    description: 'UNAUTHORIZED_INVALID_GOOGLE_TOKEN',
  })
  async socialLogin(@Body() dto: SocialLoginDto) {
    return this.authService.socialLogin(dto);
  }

  /**
   * Tạo mã mời (Invite Code) để thêm một Trẻ em (Kid) vào gia đình.
   * Mã này có hiệu lực trong 24 giờ. Trẻ em sẽ dùng mã này để đăng nhập.
   */
  @Post('invite-code')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create invite code for a kid' })
  @ApiResponse({
    status: 201,
    type: InviteCodeResponseDto,
    description: 'Invite code created successfully',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 404, description: 'Family not found' })
  async createInviteCode(
    @CurrentUser() user: any,
    @Body() dto: CreateInviteCodeDto,
  ) {
    return this.authService.createInviteCodeForKid(
      user.id,
      user.familyId,
      dto.childName,
    );
  }

  /**
   * Tạo mã mời (Invite Code) để thêm một Phụ huynh khác (Parent) vào gia đình.
   * Mã này có hiệu lực trong 24 giờ.
   */
  @Post('parent/invite-code')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create invite code for another parent' })
  @ApiResponse({
    status: 201,
    type: InviteCodeResponseDto,
    description: 'Invite code created successfully',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async createParentInviteCode(@CurrentUser() user: any) {
    return this.authService.createInviteCodeForParent(user.id, user.familyId);
  }

  /**
   * API dành cho Phụ huynh muốn tham gia vào một gia đình đã có sẵn bằng mã mời.
   * Yêu cầu phụ huynh này đã đăng nhập và có token hợp lệ.
   */
  @Post('parent/join')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Parent joins existing family using invite code' })
  @ApiResponse({
    status: 201,
    type: ParentJoinResponseDto,
    description: 'Successfully joined family',
  })
  @ApiResponse({
    status: 400,
    description: 'Already in a family or Invalid invite code',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 404, description: 'Parent not found' })
  async parentJoin(@CurrentUser() user: any, @Body() dto: ParentJoinDto) {
    return this.authService.parentJoin(user.id, dto);
  }

  /**
   * API Đăng nhập dành riêng cho Trẻ em (Kid).
   * Trẻ em không cần tài khoản/mật khẩu, chỉ cần nhập mã mời 6 chữ số hợp lệ.
   */
  @Post('kid/join')
  @ApiOperation({ summary: 'Kid login using 6-digit invite code' })
  @ApiResponse({
    status: 200,
    type: LoginResponseDto,
    description: 'Kid login successful',
  })
  @ApiResponse({ status: 400, description: 'Invalid or expired invite code' })
  @ApiResponse({
    status: 404,
    description: 'No kid profile found in this family',
  })
  async kidJoin(@Body() dto: KidJoinDto) {
    return this.authService.kidJoin(dto);
  }

  /**
   * Thiết lập hoặc đổi mã PIN dành cho Phụ huynh.
   * Mã PIN dùng để bảo mật các tác vụ quan trọng (như duyệt việc nhà, cấu hình gia đình).
   */
  @Post('parent/pin')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Set Parent PIN' })
  @ApiResponse({
    status: 201,
    type: SuccessResponseDto,
    description: 'PIN set successfully',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async setParentPin(@CurrentUser() user: any, @Body() dto: ParentPinDto) {
    return this.authService.setParentPin(user.id, dto);
  }

  /**
   * Xác thực mã PIN trước khi Phụ huynh thực hiện thao tác quan trọng.
   */
  @Post('parent/verify-pin')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Verify Parent PIN' })
  @ApiResponse({
    status: 201,
    type: SuccessResponseDto,
    description: 'PIN verified successfully',
  })
  @ApiResponse({ status: 401, description: 'Invalid PIN or Unauthorized' })
  async verifyParentPin(@CurrentUser() user: any, @Body() dto: ParentPinDto) {
    return this.authService.verifyParentPin(user.id, dto);
  }

  /**
   * Lấy thông tin tài khoản hiện tại (Profile).
   * Đồng thời tự động gia hạn phiên đăng nhập (Sliding Session) bằng cách trả về token mới ở Header `x-token`.
   */
  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get current user profile & Sliding Session' })
  @ApiResponse({
    status: 200,
    type: AuthUserDto,
    description: 'Profile retrieved',
    headers: {
      'x-token': {
        description:
          'New access token if the current one is close to expiration (Sliding Session)',
        schema: { type: 'string' },
      },
    },
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 404, description: 'User not found' })
  async getMe(
    @CurrentUser() user: any,
    @Req() req: any,
    @Res({ passthrough: true }) res: Response,
  ) {
    const profile = await this.authService.getMe(user.id);

    // Sliding session: Renew token only if close to expiration
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const oldToken = authHeader.substring(7);
      const newToken = this.authService.renewTokenIfNeeded(oldToken, profile);
      if (newToken) {
        res.setHeader('x-token', newToken);
      }
    }

    return profile;
  }

  /**
   * API Gửi mã OTP xác thực đăng nhập qua Email.
   * Dùng như phương án đăng nhập dự phòng ngoài Social Login.
   */
  @Post('otp/send')
  @ApiOperation({ summary: 'Send OTP to email' })
  @ApiResponse({ status: 200, description: 'OTP sent successfully' })
  @ApiResponse({ status: 400, description: 'Failed to queue OTP email' })
  @ApiResponse({ status: 404, description: 'BAD_REQUEST_USER_NOT_FOUND' })
  async sendOtp(@Body() dto: SendOtpDto) {
    return this.authService.sendOtp(dto);
  }

  /**
   * API Xác minh mã OTP do người dùng nhập vào.
   * Trả về bộ Token nếu xác thực thành công.
   */
  @Post('otp/verify')
  @ApiOperation({ summary: 'Verify OTP and get JWT tokens' })
  @ApiResponse({
    status: 200,
    type: LoginResponseDto,
    description: 'Returns access token and profile',
  })
  @ApiResponse({ status: 400, description: 'Invalid or expired OTP' })
  @ApiResponse({ status: 404, description: 'User not found' })
  async verifyOtp(@Body() dto: VerifyOtpDto) {
    return this.authService.verifyOtp(dto);
  }
}
