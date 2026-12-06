import {
  Controller,
  Post,
  Body,
  UseGuards,
  Get,
  Patch,
  ForbiddenException,
  UsePipes,
  Delete,
  Param,
  Res,
  Req,
  HttpCode,
  Headers,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { ZodValidationPipe } from 'nestjs-zod';
import { AuthService } from './auth.service';
import {
  SocialLoginDto,
  CreateInviteCodeDto,
  JoinFamilyDto,
  LinkSocialDto,
  ParentPinDto,
  SendOtpDto,
  VerifyOtpDto,
  RegisterDto,
  LoginDto,
  LoginResponseDto,
  RegisterResponseDto,
  InviteCodeResponseDto,
  AuthUserDto,
  UpdateParentProfileDto,
  UpdateLanguageDto,
  LanguageDto,
} from './dto/auth.dto';
import { SessionResponseDto } from './dto/session.dto';
import { RateLimited } from '../../common/rate-limit/rate-limit.decorator';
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
  @RateLimited('register')
  @ApiOperation({ summary: 'Register Parent with Email & Password' })
  @ApiResponse({
    status: 201,
    type: RegisterResponseDto,
    description: 'Register successful',
  })
  @ApiResponse({ status: 400, description: 'Email already in use' })
  async register(
    @Body() dto: RegisterDto,
    @Headers('accept-language') language?: string,
  ) {
    return this.authService.register(dto, language);
  }

  /**
   * Đăng nhập Phụ huynh bằng Email và Mật khẩu
   */
  @Post('login')
  @RateLimited('login')
  @HttpCode(200)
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
  async login(
    @Body() dto: LoginDto,
    @Headers('accept-language') language?: string,
  ) {
    return this.authService.login(dto, language);
  }

  /**
   * Đăng xuất và xóa phiên trên Redis (Single Sign-Out).
   */
  @Post('logout')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Logout and terminate session on Redis' })
  @ApiResponse({ status: 200, description: 'Logout successful' })
  async logout(@Req() req: Request & { user: any }) {
    const authHeader = req.headers.authorization;
    const token = authHeader?.split(' ')[1] as string;
    return this.authService.logout(token);
  }

  /**
   * Đăng nhập thông qua Google/Apple dành cho Phụ huynh.
   * Nếu là lần đầu đăng nhập, hệ thống sẽ tự động tạo tài khoản và gia đình mới (Onboarding).
   */
  @Post('parent/social-login')
  @RateLimited('socialLogin')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Parent Social Login (Google/Apple)',
    description:
      'First-time Google sign-in creates a parent and family. Parent birthday is optional; child profiles are completed during onboarding.',
  })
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
   * Tạo mã mời (Invite Code) cho một thành viên trong gia đình (Kid hoặc Parent).
   * Mã này có hiệu lực trong 24 giờ.
   */
  @Post('invite-code')
  @RateLimited('invite')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create invite code for a user (Kid or Parent)' })
  @ApiResponse({
    status: 201,
    type: InviteCodeResponseDto,
    description: 'Invite code created successfully',
  })
  @ApiResponse({
    status: 400,
    description: 'Target user must belong to your family',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 404, description: 'User not found' })
  async createInviteCode(
    @CurrentUser() user: any,
    @Body() dto: CreateInviteCodeDto,
  ) {
    return this.authService.createInviteCode(
      user.id,
      user.familyId,
      dto.userId,
    );
  }

  /**
   * API Đăng nhập bằng mã mời (Join Family) dành cho cả Trẻ em (Kid) và Phụ huynh (Parent).
   * Không cần tài khoản/mật khẩu, chỉ cần nhập mã mời 6 chữ số hợp lệ.
   */
  @Post('join')
  @RateLimited('join')
  @HttpCode(200)
  @ApiOperation({ summary: 'Join family using 6-digit invite code' })
  @ApiResponse({
    status: 200,
    type: LoginResponseDto,
    description: 'Login successful',
  })
  @ApiResponse({ status: 400, description: 'Invalid or expired invite code' })
  @ApiResponse({
    status: 404,
    description: 'No profile found for this invite code',
  })
  async joinFamily(@Body() dto: JoinFamilyDto) {
    return this.authService.joinFamily(dto);
  }

  /**
   * API Liên kết tài khoản mạng xã hội (Google/Apple) vào Profile hiện tại.
   * Dành cho Parent hoặc Kid (>= 15 tuổi) đã join vào Family bằng mã mời.
   */
  @Post('link-social')
  @RateLimited('linkSocial')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Link social account (Google/Apple) to profile' })
  @ApiResponse({
    status: 200,
    type: SuccessResponseDto,
    description: 'Account linked successfully',
  })
  @ApiResponse({ status: 400, description: 'Underage or email already in use' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async linkSocial(@CurrentUser() user: any, @Body() dto: LinkSocialDto) {
    return this.authService.linkSocial(user.id, dto);
  }

  /**
   * Thiết lập hoặc đổi mã PIN dành cho Phụ huynh.
   * Mã PIN dùng để bảo mật các tác vụ quan trọng (như duyệt việc nhà, cấu hình gia đình).
   */
  @Post('parent/pin')
  @RateLimited('pinSet')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Set Parent PIN' })
  @ApiResponse({
    status: 200,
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
  @RateLimited('pinVerify')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Verify Parent PIN' })
  @ApiResponse({
    status: 200,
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

    // Sliding session: Cơ chế gia hạn phiên đăng nhập tự động
    // Mỗi khi User mở App và gọi API /getMe, hệ thống sẽ kiểm tra Token hiện tại.
    // Nếu thời gian sống (TTL) của Token chỉ còn dưới 1 ngày:
    // 1. Hệ thống sẽ sinh một cặp khóa RSA hoàn toàn mới.
    // 2. Ký ra Token mới và lưu Public Key mới đè lên Public Key cũ trong Redis.
    // 3. Token mới được đính kèm vào Header `x-token` trả về cho Frontend.
    // 4. Các thiết bị cũ dùng Token cũ sẽ ngay lập tức bị Log Out (do Public Key cũ đã bị xóa).
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const oldToken = authHeader.substring(7);
      const newToken = await this.authService.renewTokenIfNeeded(
        oldToken,
        profile,
      );
      if (newToken) {
        // Đính kèm Token mới vào Response Header để Interceptor của Frontend tự động hứng và lưu lại
        res.setHeader('x-token', newToken);
      }
    }

    return profile;
  }

  @Patch('me/language')
  @UseGuards(JwtAuthGuard)
  @UsePipes(ZodValidationPipe)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Set or initialize the language of the signed-in parent',
  })
  @ApiResponse({ status: 200, type: LanguageDto })
  @ApiResponse({ status: 400, description: 'Invalid language' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Parent access required' })
  async updateLanguage(
    @CurrentUser() user: { id: string; role: Role },
    @Body() dto: UpdateLanguageDto,
  ) {
    if (user.role !== Role.PARENT) throw new ForbiddenException();
    return this.authService.updateLanguage(user.id, dto);
  }

  @Patch('me')
  @UseGuards(JwtAuthGuard)
  @UsePipes(ZodValidationPipe)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update the current parent profile' })
  @ApiResponse({ status: 200, type: AuthUserDto })
  @ApiResponse({ status: 400, description: 'Invalid name or alias' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Parent access required' })
  async updateParentProfile(
    @CurrentUser() user: { id: string; role: Role },
    @Body() dto: UpdateParentProfileDto,
  ) {
    if (user.role !== Role.PARENT) throw new ForbiddenException();
    return this.authService.updateParentProfile(user.id, dto);
  }

  /**
   * API Gửi mã OTP xác thực đăng nhập qua Email.
   * Dùng như phương án đăng nhập dự phòng ngoài Social Login.
   */
  @Post('otp/send')
  @RateLimited('otpRequest')
  @HttpCode(200)
  @ApiOperation({ summary: 'Send OTP to email' })
  @ApiResponse({ status: 200, description: 'OTP sent successfully' })
  @ApiResponse({ status: 400, description: 'Failed to queue OTP email' })
  @ApiResponse({ status: 404, description: 'BAD_REQUEST_USER_NOT_FOUND' })
  async sendOtp(
    @Body() dto: SendOtpDto,
    @Headers('accept-language') language?: string,
  ) {
    return this.authService.sendOtp(dto, language);
  }

  /**
   * API Xác minh mã OTP do người dùng nhập vào.
   * Trả về bộ Token nếu xác thực thành công.
   */
  @Post('otp/verify')
  @RateLimited('otpVerify')
  @HttpCode(200)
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

  /**
   * API Truy xuất danh sách các thiết bị đang đăng nhập của User hiện tại.
   */
  @Get('sessions')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get all active device sessions' })
  @ApiResponse({
    status: 200,
    type: [SessionResponseDto],
    description: 'List of active device sessions',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getActiveSessions(@CurrentUser() user: any) {
    return this.authService.getActiveSessions(user.id, user.sessionId);
  }

  /**
   * API Đăng xuất một thiết bị chỉ định từ xa (Remote Session Revocation).
   */
  @Delete('sessions/:sessionId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke a specific device session' })
  @ApiResponse({ status: 200, description: 'Session revoked successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async revokeSession(
    @CurrentUser() user: any,
    @Param('sessionId') sessionId: string,
  ) {
    return this.authService.revokeSession(user.id, sessionId);
  }

  /**
   * API Đăng xuất tất cả các thiết bị khác (trừ thiết bị hiện tại).
   */
  @Delete('sessions')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke all other active device sessions' })
  @ApiResponse({
    status: 200,
    description: 'All other sessions revoked successfully',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async revokeOtherSessions(@CurrentUser() user: any) {
    return this.authService.revokeOtherSessions(user.id, user.sessionId);
  }
}
