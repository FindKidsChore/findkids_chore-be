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
import { Prisma, Role } from '@prisma/client';
import {
  SocialLoginDto,
  JoinFamilyDto,
  LinkSocialDto,
  ParentPinDto,
  SendOtpDto,
  VerifyOtpDto,
  RegisterDto,
  LoginDto,
  UpdateParentProfileDto,
  UpdateLanguageDto,
} from './dto/auth.dto';
import { SessionResponseDto } from './dto/session.dto';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { NotificationService } from '../notifications/notification.service';
import { RedisService } from '../../shared/redis/redis.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { FamilyCreatedEvent } from '../chat/dto/chat.events';
import { RateLimitService } from '../../common/rate-limit/rate-limit.service';

@Injectable()
export class AuthService {
  private googleClient: OAuth2Client;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly notificationService: NotificationService,
    private readonly redisService: RedisService,
    private readonly eventEmitter: EventEmitter2,
    private readonly rateLimit: RateLimitService,
  ) {
    const clientId = this.configService.get<string>('GOOGLE_CLIENT_ID');
    this.googleClient = new OAuth2Client(clientId);
  }

  /**
   * Đăng ký tài khoản Phụ huynh bằng Email và Mật khẩu.
   * Sinh mã OTP và gửi qua Email.
   */
  async register(dto: RegisterDto, language?: string) {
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
        isOwner: true,
        isVerified: false,
        ...(dto.birthday ? { birthday: new Date(dto.birthday) } : {}),
      },
    });

    // Bắn sự kiện tạo Family để tự động tạo Chat Group
    this.eventEmitter.emit(
      'family.created',
      new FamilyCreatedEvent(family.id, user.id, family.name),
    );

    // Send OTP
    await this.sendOtp({ email: dto.email }, language);
    return {
      success: true,
      message: 'User registered. OTP sent to email.',
      userId: user.id,
    };
  }

  /**
   * Đăng nhập bằng Email và Mật khẩu.
   */
  async login(dto: LoginDto, language?: string) {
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
      await this.sendOtp({ email: dto.email }, language);
      throw new UnauthorizedException('UNVERIFIED_EMAIL');
    }

    const tokens = await this.generateToken(user);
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
   * Sinh ngẫu nhiên một cặp khóa RSA 256 (Bất đối xứng) trên bộ nhớ RAM.
   * Dùng thư viện crypto của Node.js, chạy bất đồng bộ (async) để không chặn luồng Event Loop.
   * Cặp khóa sinh ra theo chuẩn PEM để ký và giải mã JWT.
   */
  private async generateDynamicRsaKeyPair(): Promise<{
    privateKey: string;
    publicKey: string;
  }> {
    return new Promise((resolve, reject) => {
      crypto.generateKeyPair(
        'rsa',
        {
          modulusLength: 2048,
          publicKeyEncoding: {
            type: 'spki',
            format: 'pem',
          },
          privateKeyEncoding: {
            type: 'pkcs8',
            format: 'pem',
          },
        },
        (err, publicKey, privateKey) => {
          if (err) return reject(err);
          resolve({ publicKey, privateKey });
        },
      );
    });
  }

  /**
   * Sinh bộ JWT Tokens (Access/Refresh) cho User bằng Dynamic RSA Key Pair.
   * Áp dụng kiến trúc Perfect Forward Secrecy & Multi-Device Sessions.
   *
   * @param user Đối tượng chứa id, role, familyId.
   * @param deviceInfo Thông tin thiết bị (tùy chọn).
   */
  async generateToken(
    user: { id: string; role: Role; familyId: string | null },
    deviceInfo?: {
      deviceName?: string;
      deviceType?: string;
      ipAddress?: string;
    },
  ) {
    const sessionId = crypto.randomUUID();

    // 1. Lấy cặp khóa mới tinh cho phiên đăng nhập này
    const { privateKey, publicKey } = await this.generateDynamicRsaKeyPair();
    const payload = { sub: user.id, familyId: user.familyId, sid: sessionId };

    // 2. Ký JWT bằng Thuật toán RS256 và Private Key vừa sinh
    const token = this.jwtService.sign(payload, {
      expiresIn: '30d',
      algorithm: 'RS256',
      secret: privateKey, // Override global secret của JwtModule để ép nó dùng privateKey
    });

    // 3. Lưu Public Key vào Redis theo Session ID với TTL 30 ngày (2592000 giây)
    await this.redisService.setEx(
      `jwt:public_key:${user.id}:${sessionId}`,
      2592000,
      publicKey,
    );

    // 4. Lưu Metadata phiên đăng nhập vào Redis
    const sessionMeta = {
      sessionId,
      deviceName: deviceInfo?.deviceName || 'Unknown Device',
      deviceType: deviceInfo?.deviceType || 'UNKNOWN',
      ipAddress: deviceInfo?.ipAddress || 'Unknown IP',
      createdAt: new Date().toISOString(),
      lastActiveAt: new Date().toISOString(),
    };
    await this.redisService.setEx(
      `jwt:session_meta:${user.id}:${sessionId}`,
      2592000,
      JSON.stringify(sessionMeta),
    );
    // RSA/Redis work can overlap account deletion. Never return a newly issued
    // session for a subject removed while that asynchronous work was running.
    const current = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: { familyId: true },
    });
    if (!current || current.familyId !== user.familyId) {
      await this.redisService.del([
        `jwt:public_key:${user.id}:${sessionId}`,
        `jwt:session_meta:${user.id}:${sessionId}`,
      ]);
      throw new UnauthorizedException();
    }

    return {
      accessToken: token,
    };
  }

  /**
   * Cơ chế Sliding Session: Kiểm tra token hiện tại, gia hạn nếu cần.
   * Giữ nguyên Session ID cho thiết bị hiện tại mà không ảnh hưởng tới thiết bị khác.
   */
  async renewTokenIfNeeded(
    oldToken: string,
    profile: { id: string; familyId: string | null },
  ): Promise<string | null> {
    try {
      const decoded = this.jwtService.decode(oldToken);
      if (decoded && decoded.exp) {
        const nowInSeconds = Math.floor(Date.now() / 1000);
        const timeRemaining = decoded.exp - nowInSeconds;
        const THRESHOLD = 1728000; // 20 ngày (20 * 24 * 60 * 60)

        const sessionId = decoded.sid || crypto.randomUUID();

        // Nếu Token còn sống ít hơn 20 ngày => Kích hoạt gia hạn Token mới
        if (timeRemaining < THRESHOLD) {
          // Sinh lại cặp khóa RSA mới tinh
          const { privateKey, publicKey } =
            await this.generateDynamicRsaKeyPair();
          const payload = {
            sub: profile.id,
            familyId: profile.familyId,
            sid: sessionId,
          };

          // Ký Token mới
          const token = this.jwtService.sign(payload, {
            expiresIn: '30d', // Kéo dài lại thành 30 ngày
            algorithm: 'RS256',
            secret: privateKey,
          });

          // Lưu đè Public Key mới cho session này
          await this.redisService.setEx(
            `jwt:public_key:${profile.id}:${sessionId}`,
            2592000,
            publicKey,
          );

          // Cập nhật lastActiveAt trong sessionMeta nếu tồn tại
          const metaJson = await this.redisService.get(
            `jwt:session_meta:${profile.id}:${sessionId}`,
          );
          if (metaJson) {
            try {
              const meta = JSON.parse(metaJson);
              meta.lastActiveAt = new Date().toISOString();
              await this.redisService.setEx(
                `jwt:session_meta:${profile.id}:${sessionId}`,
                2592000,
                JSON.stringify(meta),
              );
            } catch {
              // Ignore parse error
            }
          }

          const current = await this.prisma.user.findUnique({
            where: { id: profile.id },
            select: { familyId: true },
          });
          if (!current || current.familyId !== profile.familyId) {
            await this.redisService.del([
              `jwt:public_key:${profile.id}:${sessionId}`,
              `jwt:session_meta:${profile.id}:${sessionId}`,
            ]);
            return null;
          }
          return token;
        }
      }
    } catch {
      // Bỏ qua lỗi nếu Token bị hỏng định dạng
    }
    return null;
  }

  /**
   * Truy xuất danh sách các thiết bị đang đăng nhập của User.
   */
  async getActiveSessions(
    userId: string,
    currentSessionId?: string,
  ): Promise<SessionResponseDto[]> {
    const keys = await this.redisService.keys(`jwt:session_meta:${userId}:*`);
    const sessions: SessionResponseDto[] = [];

    for (const metaJson of await this.redisService.getMany(keys)) {
      if (metaJson) {
        try {
          const meta = JSON.parse(metaJson);
          sessions.push({
            ...meta,
            isCurrentDevice: meta.sessionId === currentSessionId,
          });
        } catch {
          // Ignore bad JSON
        }
      }
    }

    return sessions.sort(
      (a, b) =>
        new Date(b.lastActiveAt).getTime() - new Date(a.lastActiveAt).getTime(),
    );
  }

  /**
   * Đăng xuất 1 thiết bị chỉ định từ xa (Remote Revocation).
   */
  async revokeSession(userId: string, targetSessionId: string) {
    await this.redisService.del([
      `jwt:public_key:${userId}:${targetSessionId}`,
      `jwt:session_meta:${userId}:${targetSessionId}`,
    ]);
    return { success: true, message: 'Session revoked successfully' };
  }

  /**
   * Đăng xuất tất cả các thiết bị khác (trừ thiết bị hiện tại).
   */
  async revokeOtherSessions(userId: string, currentSessionId?: string) {
    const metaKeys = await this.redisService.keys(
      `jwt:session_meta:${userId}:*`,
    );
    const keysToDelete: string[] = [];

    for (const key of metaKeys) {
      const sid = key.replace(`jwt:session_meta:${userId}:`, '');
      if (sid !== currentSessionId) {
        keysToDelete.push(`jwt:session_meta:${userId}:${sid}`);
        keysToDelete.push(`jwt:public_key:${userId}:${sid}`);
      }
    }

    if (keysToDelete.length > 0) {
      await this.redisService.del(keysToDelete);
    }

    return {
      success: true,
      message: 'All other sessions revoked successfully',
    };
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
          isOwner: true,
          ...(dto.birthday ? { birthday: new Date(dto.birthday) } : {}),
        },
      });

      // Bắn sự kiện tạo Family để tự động tạo Chat Group
      this.eventEmitter.emit(
        'family.created',
        new FamilyCreatedEvent(family.id, user.id, family.name),
      );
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

    const tokens = await this.generateToken(user);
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
   * Phụ huynh tạo mã mời (Invite Code) cho một thành viên trong gia đình.
   * Sinh ra mã 6 số có thời hạn 24 giờ.
   * @param parentId ID của phụ huynh.
   * @param familyId ID gia đình.
   * @param targetUserId ID của thành viên cần nhận mã.
   */
  async createInviteCode(
    parentId: string,
    familyId: string,
    targetUserId: string,
  ) {
    const parent = await this.prisma.user.findFirst({
      where: { id: parentId, familyId, role: Role.PARENT },
    });
    if (!parent)
      throw new UnauthorizedException('UNAUTHORIZED_ONLY_PARENTS_INVITE');

    const targetUser = await this.prisma.user.findUnique({
      where: { id: targetUserId },
    });
    if (!targetUser) throw new NotFoundException('User not found');

    if (targetUser.familyId !== familyId) {
      throw new BadRequestException('Target user must belong to your family');
    }
    if (
      targetUser.role === Role.PARENT &&
      (!parent.isOwner || targetUser.isOwner || targetUser.email)
    ) {
      throw new BadRequestException('PARENT_INVITE_REQUIRES_CODE_ONLY_PROFILE');
    }

    const newCode = this.generateRandomCode();
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 24); // 24h expiration

    if (targetUser.role === Role.PARENT) {
      await this.prisma.inviteCode.upsert({
        where: { userId: targetUserId },
        create: { code: newCode, userId: targetUserId, expiresAt },
        update: { code: newCode, expiresAt },
      });
      return { inviteCode: newCode, expiresAt, userId: targetUserId };
    }

    // Xóa mã mời cũ của user này nếu có
    await this.prisma.inviteCode.deleteMany({
      where: { userId: targetUserId },
    });

    await this.prisma.inviteCode.create({
      data: {
        code: newCode,
        userId: targetUserId,
        expiresAt,
      },
    });

    return {
      inviteCode: newCode,
      expiresAt,
      userId: targetUserId,
    };
  }

  /**
   * Xử lý luồng đăng nhập (Join) chung bằng mã Invite Code.
   * Dành cho cả Trẻ em (Kid) và Phụ huynh (Parent).
   * @param dto Chứa inviteCode 6 số và deviceToken (nếu có).
   */
  async joinFamily(dto: JoinFamilyDto) {
    const inviteRecord = await this.prisma.inviteCode.findUnique({
      where: { code: dto.inviteCode },
      include: { user: true },
    });

    if (!inviteRecord || inviteRecord.expiresAt < new Date()) {
      throw new BadRequestException('Invalid or expired invite code');
    }

    const targetUser = inviteRecord.user;
    if (!targetUser) {
      throw new NotFoundException('No profile found for this invite code');
    }
    if (
      targetUser.role === Role.PARENT &&
      (targetUser.isOwner || targetUser.email || !targetUser.familyId)
    ) {
      throw new BadRequestException('Invalid or expired invite code');
    }

    const updateData: Prisma.UserUpdateManyMutationInput = {};
    if (dto.deviceToken && !targetUser.deviceTokens.includes(dto.deviceToken)) {
      updateData.deviceTokens = { push: dto.deviceToken };
    }
    await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.inviteCode.deleteMany({
        where: {
          id: inviteRecord.id,
          code: dto.inviteCode,
          expiresAt: { gte: new Date() },
        },
      });
      if (consumed.count !== 1)
        throw new BadRequestException('Invalid or expired invite code');

      const updated = await tx.user.updateMany({
        where: {
          id: targetUser.id,
          familyId: targetUser.familyId,
          role: targetUser.role,
          ...(targetUser.role === Role.PARENT && {
            email: null,
            isOwner: false,
          }),
        },
        data: { ...updateData, status: 'ACTIVE' },
      });
      if (updated.count !== 1)
        throw new BadRequestException('Invalid or expired invite code');
    });

    const tokens = await this.generateToken(targetUser);

    return {
      ...tokens,
      user: {
        id: targetUser.id,
        email: targetUser.email,
        fullName: targetUser.name,
        role: targetUser.role,
        familyId: targetUser.familyId,
        avatarUrl: targetUser.avatarUrl,
      },
    };
  }

  /**
   * Liên kết tài khoản Social (Google/Apple) vào Profile hiện tại.
   * Check độ tuổi 15 nếu là KID.
   */
  async linkSocial(userId: string, dto: LinkSocialDto) {
    if (dto.provider !== 'GOOGLE') {
      throw new BadRequestException('Currently only GOOGLE is supported');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });
    if (!user) throw new NotFoundException('User not found');

    if (user.email) {
      throw new BadRequestException('Account is already linked to an email');
    }

    // Check độ tuổi nếu là KID
    if (user.role === Role.KID) {
      const today = new Date();
      if (!user.birthday) {
        throw new BadRequestException(
          'Birthday is missing. Cannot verify age for social link.',
        );
      }
      const birthDate = new Date(user.birthday);
      let age = today.getFullYear() - birthDate.getFullYear();
      const m = today.getMonth() - birthDate.getMonth();
      if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
        age--;
      }

      if (age < 15) {
        throw new BadRequestException(
          'You must be at least 15 years old to link a Google account',
        );
      }
    }

    const { email, avatarUrl } = await this.verifyGoogleToken(dto.token);

    const existingEmailUser = await this.prisma.user.findUnique({
      where: { email },
    });
    if (existingEmailUser) {
      throw new BadRequestException(
        'This email is already in use by another account',
      );
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        email,
        avatarUrl: user.avatarUrl || avatarUrl,
      },
    });

    return { success: true };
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
        parentAlias: true,
        language: true,
        role: true,
        familyId: true,
        avatarUrl: true,
        starBalance: true,
        isVoiceOver: true,
        allowProofPhotoUpload: true,
        status: true,
      },
    });
    if (!user) throw new NotFoundException('BAD_REQUEST_USER_NOT_FOUND');
    return {
      ...user,
      fullName: user.name,
      language: user.role === Role.KID ? 'vi' : user.language,
    };
  }

  async updateLanguage(userId: string, dto: UpdateLanguageDto) {
    if (!dto.initialize) {
      return this.prisma.user.update({
        where: { id: userId, role: Role.PARENT },
        data: { language: dto.language },
        select: { language: true },
      });
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.user.updateMany({
        where: { id: userId, role: Role.PARENT, language: null },
        data: { language: dto.language },
      });
      return tx.user.findUniqueOrThrow({
        where: { id: userId, role: Role.PARENT },
        select: { language: true },
      });
    });
  }

  async updateParentProfile(userId: string, dto: UpdateParentProfileDto) {
    const user = await this.prisma.user.update({
      where: { id: userId, role: Role.PARENT },
      data: { name: dto.fullName, parentAlias: dto.parentAlias },
      select: { id: true, name: true, parentAlias: true, role: true },
    });
    return { ...user, fullName: user.name };
  }

  /**
   * Gửi mã OTP xác thực tới Email của người dùng thông qua Resend.
   * Mã OTP có hiệu lực trong vòng 15 phút.
   * @param dto Chứa email cần gửi mã.
   */
  async sendOtp(dto: SendOtpDto, requestLanguage?: string) {
    await this.rateLimit.enforce('otpDelivery', { email: dto.email });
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
        userId: user.id,
        language: requestLanguage === 'vi' ? 'vi' : 'en',
        otp: otpCode,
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

    const tokens = await this.generateToken(user);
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
   * Đăng xuất: Rút củi đáy nồi bằng cách Xóa sổ hoàn toàn Public Key và Session Meta trên Redis.
   * Khi Public Key bị xóa, mọi Token cũ sẽ không thể verify được chữ ký nữa (Signature Verification Failed).
   */
  async logout(token: string) {
    const decoded = this.jwtService.decode(token);

    if (decoded && decoded.sub && decoded.sid) {
      await this.redisService.del([
        `jwt:public_key:${decoded.sub}:${decoded.sid}`,
        `jwt:session_meta:${decoded.sub}:${decoded.sid}`,
      ]);
    }

    return { success: true };
  }
}
