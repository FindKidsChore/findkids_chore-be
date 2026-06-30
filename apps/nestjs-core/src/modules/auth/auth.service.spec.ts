import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import {
  UnauthorizedException,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { OAuth2Client } from 'google-auth-library';
import { Resend } from 'resend';
import { NotificationService } from '../notifications/notification.service';

// Mock third-party libraries
jest.mock('google-auth-library');
jest.mock('resend');

describe('AuthService', () => {
  let service: AuthService;
  let prisma: PrismaService;
  let jwtService: JwtService;

  const mockPrisma = {
    user: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    family: {
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
  };

  const mockJwtService = {
    sign: jest.fn().mockReturnValue('mocked-token'),
  };

  const mockConfigService = {
    get: jest.fn((key) => {
      if (key === 'GOOGLE_CLIENT_ID') return 'google-id';
      if (key === 'RESEND_API_KEY') return 'resend-key';
      return null;
    }),
  };

  const mockNotification = {
    queueEmail: jest.fn().mockResolvedValue(undefined),
    queuePush: jest.fn().mockResolvedValue(undefined),
  };

  let mockVerifyIdToken: jest.Mock;
  let mockSendEmail: jest.Mock;

  beforeEach(async () => {
    mockVerifyIdToken = jest.fn();
    (OAuth2Client as unknown as jest.Mock).mockImplementation(() => ({
      verifyIdToken: mockVerifyIdToken,
    }));

    mockSendEmail = jest.fn().mockResolvedValue({ id: 'resend-id' });
    (Resend as unknown as jest.Mock).mockImplementation(() => ({
      emails: { send: mockSendEmail },
    }));

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: JwtService, useValue: mockJwtService },
        { provide: ConfigService, useValue: mockConfigService },
        { provide: NotificationService, useValue: mockNotification },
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
    it('should throw UnauthorizedException if token is invalid (and not test token)', async () => {
      mockVerifyIdToken.mockRejectedValueOnce(new Error('Invalid token'));
      // Override NODE_ENV just in case
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';

      await expect(service.verifyGoogleToken('invalid-token')).rejects.toThrow(
        UnauthorizedException,
      );

      process.env.NODE_ENV = originalEnv;
    });

    // Kịch bản 3: Chấp nhận Token giả mạo dành cho mục đích Test (Môi trường Development).
    // Kỳ vọng: Bỏ qua bước kiểm tra của Google, cho phép dùng token bắt đầu bằng "test-token-".
    it('should allow mock test-token in DEV environment', async () => {
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';

      mockVerifyIdToken.mockRejectedValueOnce(new Error('Invalid token'));
      const result = await service.verifyGoogleToken('test-token-123');
      expect(result.email).toBe('test-token-123@example.com');

      process.env.NODE_ENV = originalEnv;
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
      mockPrisma.user.findUnique.mockResolvedValueOnce(mockUser);

      const result = await service.socialLogin({
        provider: 'GOOGLE',
        token: 'valid-token',
      });
      expect(result.user.id).toBe('u1');
      expect(result.user.isNewUser).toBe(false);
      expect(jwtService.sign).toHaveBeenCalled();
    });

    // Kịch bản 6: Đăng nhập bằng Google cho MỘT NGƯỜI DÙNG MỚI (Lần đầu đăng nhập).
    // Kỳ vọng: Tạo mới Family, sau đó tạo mới User (Role mặc định là PARENT), trả về isNewUser = true.
    it('should create new user and family if new', async () => {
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

      const result = await service.socialLogin({
        provider: 'GOOGLE',
        token: 'valid-token',
      });
      expect(result.user.isNewUser).toBe(true);
      expect(result.user.familyId).toBe('f2');
    });
  });

  describe('OTP Logic (sendOtp, verifyOtp)', () => {
    // Kịch bản 7: Gửi yêu cầu mã OTP qua Email nhưng email chưa từng đăng ký.
    // Kỳ vọng: Báo lỗi NotFoundException để ngăn chặn dò tìm email (Anti-enumeration/Spam).
    it('sendOtp should throw NotFoundException if email not found', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce(null);
      await expect(
        service.sendOtp({ email: 'none@example.com' }),
      ).rejects.toThrow(NotFoundException);
    });

    // Kịch bản 8: Gửi OTP thành công cho email hợp lệ.
    // Kỳ vọng: Hàm gọi Resend API được kích hoạt để gửi email và Prisma update mã OTP vào CSDL.
    it('sendOtp should update user and send email via Resend', async () => {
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
      });
      mockPrisma.user.update.mockResolvedValueOnce({});

      const result = await service.verifyOtp({
        email: 'test@example.com',
        otpCode: '123456',
      });
      expect(result.accessToken).toBe('mocked-token');
    });
  });

  describe('Invite Code & Kid Join', () => {
    // Kịch bản 11: Phụ huynh muốn thêm một bé vào Family.
    // Kỳ vọng: Tạo ra một mã InviteCode gồm 6 chữ số, tạo mới User bé (KID), gán vào Family.
    it('createInviteCodeForKid should generate 6-digit code and create kid', async () => {
      mockPrisma.user.findFirst.mockResolvedValueOnce({
        id: 'p1',
        role: Role.PARENT,
      });
      mockPrisma.family.findUnique.mockResolvedValueOnce({ id: 'f1' });
      mockPrisma.family.update.mockResolvedValueOnce({});
      mockPrisma.user.create.mockResolvedValueOnce({ id: 'k1', name: 'Kid' });

      const result = await service.createInviteCodeForKid('p1', 'f1', 'Kid');
      expect(result.inviteCode).toMatch(/^[0-9]{6}$/);
      expect(result.childId).toBe('k1');
    });

    // Kịch bản 12: Bé cố gắng đăng nhập (KidJoin) bằng một mã số không hợp lệ.
    // Kỳ vọng: Trả về lỗi BadRequestException.
    it('kidJoin should throw BadRequestException if code invalid', async () => {
      mockPrisma.family.findUnique.mockResolvedValueOnce(null);
      await expect(service.kidJoin({ inviteCode: '123456' })).rejects.toThrow(
        BadRequestException,
      );
    });

    // Kịch bản 13: Bé đăng nhập thành công bằng mã số hợp lệ (KidJoin).
    // Kỳ vọng: Trả về thông tin User của bé và Access Token.
    it('kidJoin should successfully return tokens for kid', async () => {
      mockPrisma.family.findUnique.mockResolvedValueOnce({
        id: 'f1',
        inviteCode: '123456',
        inviteCodeExpiresAt: new Date(Date.now() + 100000),
        users: [{ id: 'k1', role: Role.KID, deviceTokens: [] }],
      });

      const result = await service.kidJoin({ inviteCode: '123456' });
      expect(result.user.id).toBe('k1');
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
