import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import {
  UnauthorizedException,
  BadRequestException,
  NotFoundException,
  HttpException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { OAuth2Client } from 'google-auth-library';
import { RedisService } from '../../shared/redis/redis.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { FamilyCreatedEvent } from '../chat/dto/chat.events';
import { NotificationService } from '../notifications/notification.service';
import { RateLimitService } from '../../common/rate-limit/rate-limit.service';
import * as bcrypt from 'bcrypt';

// Mock third-party libraries
jest.mock('google-auth-library');

describe('AuthService', () => {
  let service: AuthService;
  let prisma: PrismaService;
  let jwtService: JwtService;

  const mockPrisma = {
    $transaction: jest.fn(),
    user: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    inviteCode: {
      findUnique: jest.fn(),
      create: jest.fn(),
      upsert: jest.fn(),
      deleteMany: jest.fn(),
      delete: jest.fn(),
    },
    family: {
      create: jest.fn(),
    },
  };

  const mockJwtService = {
    sign: jest.fn().mockReturnValue('mocked-token'),
  };

  let environment: 'development' | 'production';
  const mockConfigService = {
    get: jest.fn((key) => {
      if (key === 'NODE_ENV') return environment;
      if (key === 'GOOGLE_CLIENT_ID') return 'google-id';
      return null;
    }),
  };

  const mockNotification = {
    queueEmail: jest.fn().mockResolvedValue(undefined),
    queuePush: jest.fn().mockResolvedValue(undefined),
  };

  let mockVerifyIdToken: jest.Mock;
  const mockRedis = {
    setEx: jest.fn().mockResolvedValue(undefined),
    del: jest.fn().mockResolvedValue(undefined),
  };
  const mockEvents = { emit: jest.fn() };
  const mockRateLimit = { enforce: jest.fn().mockResolvedValue(undefined) };

  beforeEach(async () => {
    mockRateLimit.enforce.mockReset().mockResolvedValue(undefined);
    environment = 'production';
    mockVerifyIdToken = jest.fn();
    (OAuth2Client as unknown as jest.Mock).mockImplementation(() => ({
      verifyIdToken: mockVerifyIdToken,
    }));

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: JwtService, useValue: mockJwtService },
        { provide: ConfigService, useValue: mockConfigService },
        { provide: NotificationService, useValue: mockNotification },
        { provide: RedisService, useValue: mockRedis },
        { provide: EventEmitter2, useValue: mockEvents },
        { provide: RateLimitService, useValue: mockRateLimit },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    prisma = module.get<PrismaService>(PrismaService);
    jwtService = module.get<JwtService>(JwtService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('verifyGoogleToken', () => {
    // Kịch bản 1: Nhận một Google Token hợp lệ.
    // Kỳ vọng: Hệ thống giải mã được payload, lấy ra được thông tin email và tên người dùng.
    it('should extract email and name from a valid token', async () => {
      mockVerifyIdToken.mockResolvedValueOnce({
        getPayload: () => ({
          email: 'test@example.com',
          name: 'Tester',
          picture: 'url',
        }),
      });
      const result = await service.verifyGoogleToken('valid-token');
      expect(result.email).toBe('test@example.com');
      expect(result.name).toBe('Tester');
    });

    // Kịch bản 2: Truyền vào một Google Token giả mạo hoặc hết hạn (Môi trường Production).
    // Kỳ vọng: Trả về lỗi UnauthorizedException.
    it.each(['invalid-token', 'test-token-123'])(
      'rejects invalid token %s in production',
      async (token) => {
        mockVerifyIdToken.mockRejectedValueOnce(new Error('Invalid token'));
        await expect(service.verifyGoogleToken(token)).rejects.toThrow(
          UnauthorizedException,
        );
      },
    );

    // Kịch bản 3: Chấp nhận Token giả mạo dành cho mục đích Test (Môi trường Development).
    // Kỳ vọng: Bỏ qua bước kiểm tra của Google, cho phép dùng token bắt đầu bằng "test-token-".
    it('should allow mock test-token in DEV environment', async () => {
      environment = 'development';

      mockVerifyIdToken.mockRejectedValueOnce(new Error('Invalid token'));
      const result = await service.verifyGoogleToken('test-token-123');
      expect(result.email).toBe('test-token-123@example.com');
    });
  });

  describe('socialLogin', () => {
    // Kịch bản 4: Gửi yêu cầu đăng nhập bằng mạng xã hội nhưng không hỗ trợ (ví dụ APPLE).
    // Kỳ vọng: Báo lỗi BadRequestException do hiện tại chỉ hỗ trợ GOOGLE.
    it('should throw BadRequestException if provider is not GOOGLE', async () => {
      await expect(
        service.socialLogin({ provider: 'APPLE', token: 'token' }),
      ).rejects.toThrow(BadRequestException);
    });

    // Kịch bản 5: Đăng nhập bằng Google cho tài khoản ĐÃ TỒN TẠI trong hệ thống.
    // Kỳ vọng: Hệ thống nhận diện đúng người dùng (Không tạo mới, isNewUser = false) và sinh mã JWT.
    it('should login an existing user', async () => {
      // Mock verifyGoogleToken indirectly by mocking OAuth2Client
      mockVerifyIdToken.mockResolvedValueOnce({
        getPayload: () => ({ email: 'test@example.com', name: 'Tester' }),
      });

      const mockUser = {
        id: 'u1',
        email: 'test@example.com',
        name: 'Tester',
        role: Role.PARENT,
        familyId: 'f1',
        deviceTokens: [],
      };
      mockPrisma.user.findUnique
        .mockResolvedValueOnce(mockUser)
        .mockResolvedValueOnce(mockUser);

      const result = await service.socialLogin({
        provider: 'GOOGLE',
        token: 'valid-token',
      });
      expect(result.user.id).toBe('u1');
      expect(result.user.isNewUser).toBe(false);
      expect(mockPrisma.family.create).not.toHaveBeenCalled();
      expect(mockPrisma.user.create).not.toHaveBeenCalled();
      expect(jwtService.sign).toHaveBeenCalled();
      const { sid } = mockJwtService.sign.mock.calls[0][0];
      expect(mockRedis.setEx).toHaveBeenCalledWith(
        `jwt:public_key:u1:${sid}`,
        2592000,
        expect.any(String),
      );
      expect(mockRedis.setEx).toHaveBeenCalledWith(
        `jwt:session_meta:u1:${sid}`,
        2592000,
        expect.any(String),
      );
    });

    // Kịch bản 6: Đăng nhập bằng Google cho MỘT NGƯỜI DÙNG MỚI (Lần đầu đăng nhập).
    // Kỳ vọng: Tạo mới Family, sau đó tạo mới User (Role mặc định là PARENT), trả về isNewUser = true.
    it.each([undefined, '1990-01-01T00:00:00.000Z'])(
      'creates a new parent and family with optional birthday %s',
      async (birthday) => {
        mockVerifyIdToken.mockResolvedValueOnce({
          getPayload: () => ({ email: 'new@example.com', name: 'Newbie' }),
        });

        mockPrisma.user.findUnique.mockResolvedValueOnce(null);
        mockPrisma.family.create.mockResolvedValueOnce({
          id: 'f2',
          name: "Newbie's Family",
        });
        mockPrisma.user.create.mockResolvedValueOnce({
          id: 'u2',
          email: 'new@example.com',
          name: 'Newbie',
          role: Role.PARENT,
          familyId: 'f2',
          deviceTokens: [],
        });
        mockPrisma.user.findUnique.mockResolvedValueOnce({
          id: 'u2',
          familyId: 'f2',
        });

        const result = await service.socialLogin({
          provider: 'GOOGLE',
          token: 'valid-token',
          ...(birthday ? { birthday } : {}),
        });
        expect(mockPrisma.user.create).toHaveBeenCalledWith({
          data: expect.objectContaining({
            email: 'new@example.com',
            role: Role.PARENT,
            familyId: 'f2',
            isOwner: true,
          }),
        });
        const createdParent = mockPrisma.user.create.mock.calls[0][0].data;
        if (birthday) {
          expect(createdParent.birthday).toEqual(new Date(birthday));
        } else {
          expect(createdParent).not.toHaveProperty('birthday');
        }
        expect(mockEvents.emit).toHaveBeenCalledWith(
          'family.created',
          expect.any(FamilyCreatedEvent),
        );
        expect(result.user.isNewUser).toBe(true);
        expect(result.user.familyId).toBe('f2');
        expect(result.accessToken).toBe('mocked-token');
      },
    );
  });

  describe('register', () => {
    it('creates a parent without birthday and sends an OTP', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce(null);
      mockPrisma.family.create.mockResolvedValueOnce({
        id: 'family-1',
        name: 'An Family',
      });
      mockPrisma.user.create.mockResolvedValueOnce({ id: 'parent-1' });
      const sendOtp = jest.spyOn(service, 'sendOtp').mockResolvedValue({
        success: true,
        message: 'OTP sent to queue successfully',
      });

      await service.register({
        email: 'parent@example.com',
        password: 'password123',
        firstName: 'Trieu',
        lastName: 'An',
      });

      expect(mockPrisma.user.create.mock.calls[0][0].data).not.toHaveProperty(
        'birthday',
      );
      expect(sendOtp).toHaveBeenCalledWith(
        { email: 'parent@example.com' },
        undefined,
      );
    });
  });

  describe('OTP Logic (sendOtp, verifyOtp)', () => {
    it('stops a limited OTP before database reads/writes or mail queueing', async () => {
      mockRateLimit.enforce.mockRejectedValueOnce(
        new HttpException('RATE_LIMIT_EXCEEDED', 429),
      );
      await expect(
        service.sendOtp({ email: 'person@example.test' }),
      ).rejects.toMatchObject({ status: 429 });
      expect(mockRateLimit.enforce).toHaveBeenCalledWith('otpDelivery', {
        email: 'person@example.test',
      });
      expect(mockPrisma.user.findUnique).not.toHaveBeenCalled();
      expect(mockPrisma.user.update).not.toHaveBeenCalled();
      expect(mockNotification.queueEmail).not.toHaveBeenCalled();
    });

    it('cannot bypass the OTP delivery budget through an unverified login', async () => {
      const password = await bcrypt.hash('fixture-password', 4);
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        id: 'unverified',
        password,
        isVerified: false,
      });
      mockRateLimit.enforce.mockRejectedValueOnce(
        new HttpException('RATE_LIMIT_EXCEEDED', 429),
      );
      await expect(
        service.login({
          email: 'person@example.test',
          password: 'fixture-password',
        }),
      ).rejects.toMatchObject({ status: 429 });
      expect(mockRateLimit.enforce).toHaveBeenCalledWith('otpDelivery', {
        email: 'person@example.test',
      });
      expect(mockPrisma.user.findUnique).toHaveBeenCalledTimes(1);
      expect(mockNotification.queueEmail).not.toHaveBeenCalled();
      expect(mockJwtService.sign).not.toHaveBeenCalled();
    });
    // Kịch bản 7: Gửi yêu cầu mã OTP qua Email nhưng email chưa từng đăng ký.
    // Kỳ vọng: Báo lỗi NotFoundException để ngăn chặn dò tìm email (Anti-enumeration/Spam).
    it('sendOtp should throw NotFoundException if email not found', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce(null);
      await expect(
        service.sendOtp({ email: 'none@example.com' }),
      ).rejects.toThrow(NotFoundException);
    });

    // Kịch bản 8: Gửi OTP thành công cho email hợp lệ.
    // OTP được lưu và đưa vào hàng đợi; worker mới gửi email.
    it('sendOtp should update user and enqueue email', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        id: 'u1',
        email: 'test@example.com',
      });
      mockPrisma.user.update.mockResolvedValueOnce({ id: 'u1' });

      const result = await service.sendOtp({ email: 'test@example.com' });
      expect(result.success).toBe(true);
      expect(mockNotification.queueEmail).toHaveBeenCalled();
      expect(prisma.user.update).toHaveBeenCalled();
    });

    // Kịch bản 9: Nhập sai mã OTP hoặc mã OTP đã hết hạn sử dụng.
    // Kỳ vọng: Báo lỗi BadRequestException.
    it('verifyOtp should throw BadRequestException if OTP is wrong or expired', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        id: 'u1',
        email: 'test@example.com',
        otpCode: '123456',
        otpExpiresAt: new Date(Date.now() + 10000), // valid
      });

      await expect(
        service.verifyOtp({ email: 'test@example.com', otpCode: 'wrong' }),
      ).rejects.toThrow(BadRequestException);
    });

    // Kịch bản 10: Xác thực OTP thành công với mã đúng và còn hiệu lực.
    // Kỳ vọng: Trả về Access Token (JWT) để người dùng tiếp tục thao tác.
    it('verifyOtp should issue tokens if OTP is correct', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        id: 'u1',
        email: 'test@example.com',
        otpCode: '123456',
        otpExpiresAt: new Date(Date.now() + 100000), // valid
        role: Role.PARENT,
        familyId: 'f1',
      });
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        id: 'u1',
        familyId: 'f1',
      });
      mockPrisma.user.update.mockResolvedValueOnce({});

      const result = await service.verifyOtp({
        email: 'test@example.com',
        otpCode: '123456',
      });
      expect(result.accessToken).toBe('mocked-token');
    });
  });

  describe('Invite codes', () => {
    it.each([true, false])(
      'checks owner permission (%s) for a parent invite',
      async (isOwner) => {
        mockPrisma.user.findFirst.mockResolvedValueOnce({ id: 'p1', isOwner });
        mockPrisma.user.findUnique.mockResolvedValueOnce({
          id: 'p2',
          familyId: 'f1',
          role: Role.PARENT,
          email: null,
          isOwner: false,
        });

        const create = service.createInviteCode('p1', 'f1', 'p2');
        if (isOwner) {
          const result = await create;
          expect(result.inviteCode).toMatch(/^\d{6}$/);
          expect(mockPrisma.inviteCode.upsert).toHaveBeenCalledWith(
            expect.objectContaining({ where: { userId: 'p2' } }),
          );
        } else {
          await expect(create).rejects.toThrow(BadRequestException);
          expect(mockPrisma.inviteCode.upsert).not.toHaveBeenCalled();
        }
      },
    );

    it('consumes the invite and signs in the invited profile as a parent', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        id: 'p2',
        familyId: 'f1',
      });
      mockPrisma.inviteCode.findUnique.mockResolvedValueOnce({
        id: 'invite-1',
        expiresAt: new Date(Date.now() + 100000),
        user: {
          id: 'p2',
          role: Role.PARENT,
          familyId: 'f1',
          email: null,
          status: 'PENDING',
        },
      });
      mockPrisma.$transaction.mockImplementationOnce((run) => run(mockPrisma));
      mockPrisma.inviteCode.deleteMany.mockResolvedValueOnce({ count: 1 });
      mockPrisma.user.updateMany.mockResolvedValueOnce({ count: 1 });

      const result = await service.joinFamily({ inviteCode: '123456' });
      expect(result.user).toMatchObject({
        id: 'p2',
        role: Role.PARENT,
        familyId: 'f1',
      });
      expect(result.accessToken).toBe('mocked-token');
      expect(mockPrisma.inviteCode.deleteMany).toHaveBeenCalledWith({
        where: {
          id: 'invite-1',
          code: '123456',
          expiresAt: { gte: expect.any(Date) },
        },
      });
      expect(mockPrisma.user.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ data: { status: 'ACTIVE' } }),
      );
    });
    // Kịch bản 11: Phụ huynh muốn thêm một bé vào Family.
    // Mã mới thay thế mã cũ của hồ sơ bé đã thuộc gia đình.
    it('should replace the existing kid invite with a new six-digit code', async () => {
      mockPrisma.user.findFirst.mockResolvedValueOnce({
        id: 'p1',
        role: Role.PARENT,
      });
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        id: 'k1',
        familyId: 'f1',
      });

      const result = await service.createInviteCode('p1', 'f1', 'k1');
      expect(result.inviteCode).toMatch(/^[0-9]{6}$/);
      expect(mockPrisma.inviteCode.deleteMany).toHaveBeenCalledWith({
        where: { userId: 'k1' },
      });
      expect(mockPrisma.inviteCode.create).toHaveBeenCalledWith({
        data: {
          code: result.inviteCode,
          userId: 'k1',
          expiresAt: result.expiresAt,
        },
      });
    });

    // Kịch bản 12: Bé cố gắng đăng nhập (joinFamily) bằng một mã số không hợp lệ.
    // Kỳ vọng: Trả về lỗi BadRequestException.
    it('joinFamily should throw BadRequestException if code invalid', async () => {
      mockPrisma.inviteCode.findUnique.mockResolvedValueOnce(null);
      await expect(
        service.joinFamily({ inviteCode: '123456' }),
      ).rejects.toThrow(BadRequestException);
    });

    // Kịch bản 13: Bé đăng nhập thành công bằng mã số hợp lệ (joinFamily).
    // Kỳ vọng: Trả về thông tin User của bé và Access Token.
    it('joinFamily should successfully return tokens for kid', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        id: 'k1',
        familyId: 'f1',
      });
      mockPrisma.inviteCode.findUnique.mockResolvedValueOnce({
        id: 'invite-1',
        expiresAt: new Date(Date.now() + 100000),
        user: { id: 'k1', role: Role.KID, familyId: 'f1', deviceTokens: [] },
      });
      mockPrisma.$transaction.mockImplementationOnce((run) => run(mockPrisma));
      mockPrisma.inviteCode.deleteMany.mockResolvedValueOnce({ count: 1 });
      mockPrisma.user.updateMany.mockResolvedValueOnce({ count: 1 });

      const result = await service.joinFamily({ inviteCode: '123456' });
      expect(result.user.id).toBe('k1');
      expect(mockPrisma.inviteCode.deleteMany).toHaveBeenCalledWith({
        where: {
          id: 'invite-1',
          code: '123456',
          expiresAt: { gte: expect.any(Date) },
        },
      });
      expect(mockPrisma.user.updateMany).toHaveBeenCalledWith({
        where: { id: 'k1', role: Role.KID, familyId: 'f1' },
        data: { status: 'ACTIVE' },
      });
      expect(result.accessToken).toBe('mocked-token');
    });
  });

  describe('Parent PIN', () => {
    // Kịch bản 14: Phụ huynh cấu hình mã PIN mới (Dùng để khóa khu vực nhạy cảm, vd: Cài đặt tiền, điểm thưởng).
    // Kỳ vọng: Mã PIN 6 số được ghi nhận vào cơ sở dữ liệu thành công.
    it('setParentPin should update pin', async () => {
      mockPrisma.user.update.mockResolvedValueOnce({});
      const result = await service.setParentPin('p1', { pin: '123456' });
      expect(result.success).toBe(true);
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'p1' },
        data: { pinCode: '123456' },
      });
    });

    // Kịch bản 15: Phụ huynh truy cập khu vực khóa nhưng nhập sai mã PIN.
    // Kỳ vọng: Báo lỗi UnauthorizedException.
    it('verifyParentPin should throw UnauthorizedException if wrong pin', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        id: 'p1',
        pinCode: '111111',
      });
      await expect(
        service.verifyParentPin('p1', { pin: '000000' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    // Kịch bản 16: Phụ huynh nhập đúng mã PIN hiện tại.
    // Kỳ vọng: Xác thực thành công (success: true).
    it('verifyParentPin should return success if correct pin', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        id: 'p1',
        pinCode: '123456',
      });
      const result = await service.verifyParentPin('p1', { pin: '123456' });
      expect(result.success).toBe(true);
    });
  });
});
