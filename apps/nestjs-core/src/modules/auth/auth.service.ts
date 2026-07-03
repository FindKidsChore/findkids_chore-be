import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { JwtService } from '@nestjs/jwt';
import { OAuth2Client } from 'google-auth-library';
import { ConfigService } from '@nestjs/config';
import { Role } from '@prisma/client';
import {
  SocialLoginDto,
  KidJoinDto,
  ParentJoinDto,
  ParentPinDto,
  SendOtpDto,
  VerifyOtpDto,
  RegisterDto,
  LoginDto,
} from './dto/auth.dto';
import * as bcrypt from 'bcrypt';
import { NotificationService } from '../notifications/notification.service';
import { RedisService } from '../../shared/redis/redis.service';

@Injectable()
export class AuthService {
  private googleClient: OAuth2Client;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly notificationService: NotificationService,
    private readonly redisService: RedisService,
  ) {
    const clientId = this.configService.get<string>('GOOGLE_CLIENT_ID');
    this.googleClient = new OAuth2Client(clientId);
  }

  /**
   * Đăng ký tài khoản Phụ huynh bằng Email và Mật khẩu.
   * Sinh mã OTP và gửi qua Email.
   */
  async register(dto: RegisterDto) {
    const existingUser = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });
    if (existingUser) {
      throw new BadRequestException('Email already in use');
    }

    const hashedPassword = await bcrypt.hash(dto.password, 10);
    const family = await this.prisma.family.create({
      data: { name: `${dto.lastName} Family` },
    });

    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        password: hashedPassword,
        name: `${dto.firstName} ${dto.lastName}`.trim(),
        role: Role.PARENT,
        familyId: family.id,
        isVerified: false,
      },
    });

    // Send OTP
    await this.sendOtp({ email: dto.email });
    return {
      success: true,
      message: 'User registered. OTP sent to email.',
      userId: user.id,
    };
  }

  /**
   * Đăng nhập bằng Email và Mật khẩu.
   */
  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    if (!user || !user.password) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const isMatch = await bcrypt.compare(dto.password, user.password);
    if (!isMatch) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (!user.isVerified) {
      // Gửi lại OTP nếu chưa verify
      await this.sendOtp({ email: dto.email });
      throw new UnauthorizedException('UNVERIFIED_EMAIL');
    }

    const tokens = this.generateToken(user);
    return {
      ...tokens,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.name,
        role: user.role,
        familyId: user.familyId,
        avatarUrl: user.avatarUrl,
      },
    };
  }

  /**
   * Xác thực token đăng nhập từ Google/Apple.
   * Cung cấp cơ chế Mock Login cho môi trường DEV nếu token bắt đầu bằng "test-token".
   * @param token ID Token nhận từ Google.
   * @returns Thông tin user trích xuất từ Google payload (email, name, avatar).
   */
  async verifyGoogleToken(
    token: string,
  ): Promise<{ email: string; name: string; avatarUrl?: string }> {
    try {
      const ticket = await this.googleClient.verifyIdToken({
        idToken: token,
        audience: this.configService.get<string>('GOOGLE_CLIENT_ID'),
      });
      const payload = ticket.getPayload();
      if (!payload || !payload.email) {
        throw new UnauthorizedException('UNAUTHORIZED_INVALID_GOOGLE_TOKEN');
      }
      return {
        email: payload.email,
        name: payload.name || 'Parent',
        avatarUrl: payload.picture,
      };
    } catch {
      // FOR DEV MODE: if token starts with "test-token", allow mock login with isolated email
      if (
        token.startsWith('test-token') &&
        this.configService.get<string>('NODE_ENV') !== 'production'
      ) {
        return { email: `${token}@example.com`, name: 'Test Parent' };
      }
      throw new UnauthorizedException('UNAUTHORIZED_GOOGLE_AUTH_FAILED');
    }
  }

  /**
   * Sinh bộ JWT Tokens (Access/Refresh) cho User.
   * Payload đính kèm Role và FamilyId để xác thực cấp quyền ở Guards.
   * @param user Đối tượng chứa id, role, familyId.
   */
  generateToken(user: { id: string; role: Role; familyId: string | null }) {
    const payload = { sub: user.id, familyId: user.familyId };
    return {
      accessToken: this.jwtService.sign(payload, { expiresIn: '7d' }),
    };
  }

  /**
   * Cơ chế Sliding Session: Kiểm tra token hiện tại, nếu thời gian đáo hạn còn dưới 1 ngày (86400s),
   * sẽ cấp lại Token mới. Ngược lại trả về null (không cần gia hạn).
   */
  renewTokenIfNeeded(
    oldToken: string,
    profile: { id: string; familyId: string | null },
  ): string | null {
    try {
      const decoded = this.jwtService.decode(oldToken);
      if (decoded && decoded.exp) {
        const nowInSeconds = Math.floor(Date.now() / 1000);
        const timeRemaining = decoded.exp - nowInSeconds;
        const THRESHOLD = 86400; // 1 day in seconds

        if (timeRemaining < THRESHOLD) {
          const payload = { sub: profile.id, familyId: profile.familyId };
          return this.jwtService.sign(payload, { expiresIn: '7d' });
        }
      }
    } catch {
      // Ignore errors (e.g. invalid token format)
    }
    return null;
  }

  /**
   * Sinh mã ngẫu nhiên 6 chữ số dùng làm Invite Code (Mã mời).
   */
  generateRandomCode(): string {
    return Math.floor(100000 + Math.random() * 900000).toString();
  }

  /**
   * Xử lý luồng đăng nhập Social Login (Google) cho Phụ huynh.
   * Tự động tạo Family và User nếu là lần đăng nhập đầu tiên (Onboarding).
   * @param dto Dữ liệu đăng nhập chứa provider và token.
   */
  async socialLogin(dto: SocialLoginDto) {
    if (dto.provider !== 'GOOGLE') {
      throw new BadRequestException('BAD_REQUEST_ONLY_GOOGLE_LOGIN');
    }

    const { email, name, avatarUrl } = await this.verifyGoogleToken(dto.token);

    let user = await this.prisma.user.findUnique({
      where: { email },
    });

    let isNewUser = false;

    if (!user) {
      isNewUser = true;
      // Create new family
      const family = await this.prisma.family.create({
        data: {
          name: `${name}'s Family`,
        },
      });

      // Create new user
      user = await this.prisma.user.create({
        data: {
          email,
          name,
          role: Role.PARENT,
          avatarUrl,
          familyId: family.id,
        },
      });
    }

    // Update device token if provided
    if (dto.deviceToken && !user.deviceTokens.includes(dto.deviceToken)) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          deviceTokens: {
            push: dto.deviceToken,
          },
        },
      });
    }

    const tokens = this.generateToken(user);
    return {
      ...tokens,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.name,
        role: user.role,
        familyId: user.familyId,
        isNewUser,
      },
    };
  }

  /**
   * Phụ huynh tạo mã mời (Invite Code) để kết nối thiết bị cho con (Trẻ em).
   * Sinh ra mã 6 số có thời hạn 24 giờ và khởi tạo sẵn profile cho bé.
   * @param parentId ID của phụ huynh.
   * @param familyId ID gia đình.
   * @param childName Tên của trẻ em cần tạo.
   */
  async createInviteCodeForKid(
    parentId: string,
    familyId: string,
    childName: string,
  ) {
    const parent = await this.prisma.user.findFirst({
      where: { id: parentId, familyId, role: Role.PARENT },
    });
    if (!parent)
      throw new UnauthorizedException('UNAUTHORIZED_ONLY_PARENTS_INVITE');

    // Mặc định tạo inviteCode chung cho Family nếu chưa có, hoặc cấp mới nếu đã cũ
    const family = await this.prisma.family.findUnique({
      where: { id: familyId },
    });
    if (!family) throw new NotFoundException('NOT_FOUND_FAMILY');

    const newCode = this.generateRandomCode();
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 24); // 24h expiration

    // Luôn update invite code của gia đình
    await this.prisma.family.update({
      where: { id: familyId },
      data: {
        inviteCode: newCode,
        inviteCodeExpiresAt: expiresAt,
      },
    });

    // Tạo sẵn user Trẻ em ở trạng thái chờ (hoặc trả code cho bé đăng nhập tự tạo tên)
    // Dựa theo docs: Trả về inviteCode, nhưng có vẻ ta tạo luôn 1 record KID cho nó
    const kid = await this.prisma.user.create({
      data: {
        name: childName,
        role: Role.KID,
        familyId,
      },
    });

    return {
      inviteCode: newCode,
      expiresAt,
      childId: kid.id,
    };
  }
  /**
   * Tạo mã mời (Invite Code) cho một Phụ huynh khác tham gia vào gia đình.
   * Mã có hiệu lực trong vòng 24 giờ.
   * @param parentId ID của phụ huynh tạo mã mời.
   * @param familyId ID của gia đình.
   */
  async createInviteCodeForParent(parentId: string, familyId: string) {
    const parent = await this.prisma.user.findFirst({
      where: { id: parentId, familyId, role: Role.PARENT },
    });
    if (!parent)
      throw new UnauthorizedException('UNAUTHORIZED_ONLY_PARENTS_INVITE');

    const newCode = this.generateRandomCode();
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 24);

    await this.prisma.family.update({
      where: { id: familyId },
      data: {
        inviteCode: newCode,
        inviteCodeExpiresAt: expiresAt,
      },
    });

    return {
      inviteCode: newCode,
      expiresAt,
    };
  }

  /**
   * Xử lý luồng đăng nhập (Join) dành riêng cho Trẻ em bằng mã Invite Code.
   * Bé không cần email/password, chỉ cần nhập đúng mã 6 số để nhận JWT Token.
   * @param dto Chứa inviteCode 6 số và deviceToken (nếu có).
   */
  async kidJoin(dto: KidJoinDto) {
    const family = await this.prisma.family.findUnique({
      where: { inviteCode: dto.inviteCode },
      include: {
        users: { where: { role: Role.KID }, orderBy: { createdAt: 'asc' } },
      },
    });

    if (
      !family ||
      !family.inviteCodeExpiresAt ||
      family.inviteCodeExpiresAt < new Date()
    ) {
      throw new BadRequestException('Invalid or expired invite code');
    }

    // Bé có thể chọn tài khoản từ danh sách các tài khoản KID trong nhà
    // Tạm thời ở đây ta trả về token cho đứa bé vừa tạo cuối cùng, hoặc cần API chọn Profile
    // Để đơn giản (theo plan), bé nhập mã vào là vào luôn. Nhưng cần biết bé là ai.
    // Nếu chỉ có 1 bé chưa có deviceToken thì lấy, còn lại phải chọn.
    const kid = family.users[family.users.length - 1]; // Giả định lấy bé mới nhất được tạo
    if (!kid)
      throw new NotFoundException('No kid profile found in this family');

    if (dto.deviceToken && !kid.deviceTokens.includes(dto.deviceToken)) {
      await this.prisma.user.update({
        where: { id: kid.id },
        data: { deviceTokens: { push: dto.deviceToken } },
      });
    }

    const tokens = this.generateToken(kid);
    return {
      ...tokens,
      user: {
        id: kid.id,
        fullName: kid.name,
        role: kid.role,
        familyId: kid.familyId,
      },
    };
  }
  /**
   * Phụ huynh tham gia vào gia đình thông qua mã mời (Invite Code).
   * @param parentId ID của phụ huynh muốn tham gia.
   * @param dto Chứa mã mời 6 chữ số.
   */
  async parentJoin(parentId: string, dto: ParentJoinDto) {
    const parent = await this.prisma.user.findUnique({
      where: { id: parentId },
    });
    if (!parent) throw new NotFoundException('Parent not found');

    if (parent.familyId) {
      throw new BadRequestException(
        'Bạn đã ở trong một gia đình. Vui lòng rời gia đình hiện tại trước khi tham gia gia đình khác.',
      );
    }

    const familyToJoin = await this.prisma.family.findUnique({
      where: { inviteCode: dto.inviteCode },
    });

    if (
      !familyToJoin ||
      !familyToJoin.inviteCodeExpiresAt ||
      familyToJoin.inviteCodeExpiresAt < new Date()
    ) {
      throw new BadRequestException('Invalid or expired invite code');
    }

    // Chuyển parent sang family mới
    await this.prisma.user.update({
      where: { id: parentId },
      data: { familyId: familyToJoin.id },
    });

    // Nếu family cũ không còn ai, có thể xóa (tùy nghiệp vụ, tạm thời để đó)

    return {
      success: true,
      familyId: familyToJoin.id,
    };
  }
  /**
   * Thiết lập mã PIN bảo mật cho Phụ huynh.
   * @param parentId ID của phụ huynh.
   * @param dto Chứa mã PIN cần thiết lập.
   */
  async setParentPin(parentId: string, dto: ParentPinDto) {
    await this.prisma.user.update({
      where: { id: parentId },
      data: { pinCode: dto.pin },
    });
    return { success: true };
  }
  /**
   * Xác thực mã PIN của Phụ huynh.
   * Dùng khi Phụ huynh thực hiện các tác vụ quan trọng (ví dụ: duyệt việc nhà, rút sao).
   * @param parentId ID của phụ huynh.
   * @param dto Chứa mã PIN cần xác thực.
   */
  async verifyParentPin(parentId: string, dto: ParentPinDto) {
    const parent = await this.prisma.user.findUnique({
      where: { id: parentId },
    });
    if (!parent || parent.pinCode !== dto.pin) {
      throw new UnauthorizedException('Invalid PIN');
    }
    return { success: true };
  }

  /**
   * Lấy thông tin cá nhân của người dùng hiện tại (My Profile).
   * Dùng chung với cơ chế Sliding Session (Gia hạn token ngầm mỗi khi mở app).
   * @param userId ID của người dùng (từ JWT).
   */
  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        familyId: true,
        avatarUrl: true,
        starBalance: true,
      },
    });
    if (!user) throw new NotFoundException('BAD_REQUEST_USER_NOT_FOUND');
    return user;
  }

  /**
   * Gửi mã OTP xác thực tới Email của người dùng thông qua Resend.
   * Mã OTP có hiệu lực trong vòng 15 phút.
   * @param dto Chứa email cần gửi mã.
   */
  async sendOtp(dto: SendOtpDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    if (!user) {
      throw new NotFoundException('User with this email not found');
    }

    const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
    const otpExpiresAt = new Date();
    otpExpiresAt.setMinutes(otpExpiresAt.getMinutes() + 15); // Valid for 15 mins

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        otpCode,
        otpExpiresAt,
      },
    });

    try {
      await this.notificationService.queueEmail({
        to: dto.email,
        subject: 'Your OTP Code - FindKids Chore',
        html: `<p>Your OTP code is: <strong>${otpCode}</strong>. It expires in 15 minutes.</p>`,
      });
      return { success: true, message: 'OTP sent to queue successfully' };
    } catch {
      throw new BadRequestException('Failed to queue OTP email');
    }
  }

  /**
   * Xác minh mã OTP do người dùng nhập vào.
   * Nếu hợp lệ, hệ thống sẽ cấp JWT Token để người dùng đăng nhập.
   * @param dto Chứa email và mã OTP.
   */
  async verifyOtp(dto: VerifyOtpDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (
      !user.otpCode ||
      user.otpCode !== dto.otpCode ||
      !user.otpExpiresAt ||
      user.otpExpiresAt < new Date()
    ) {
      throw new BadRequestException('Invalid or expired OTP code');
    }

    // OTP is valid. Clear it and issue tokens.
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        otpCode: null,
        otpExpiresAt: null,
        isVerified: true,
      },
    });

    const tokens = this.generateToken(user);
    return {
      ...tokens,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.name,
        role: user.role,
        familyId: user.familyId,
      },
    };
  }

  /**
   * Đăng xuất: Đưa token vào danh sách đen (Blacklist) bằng Redis.
   * Thời gian tồn tại của key trên Redis sẽ bằng thời gian còn lại của Token.
   */
  async logout(token: string, exp: number) {
    const currentUnix = Math.floor(Date.now() / 1000);
    const ttl = exp - currentUnix;
    
    if (ttl > 0) {
      await this.redisService.setEx(`blacklist:${token}`, ttl, 'true');
    }
    
    return { success: true };
  }
}
