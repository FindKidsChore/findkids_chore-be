import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { PrismaService } from '../../common/prisma/prisma.service';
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
    it('should throw BadRequestException if provider is not GOOGLE', async () => {
      await expect(
        service.socialLogin({ provider: 'APPLE', token: 'token' }),
      ).rejects.toThrow(BadRequestException);
    });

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
    it('sendOtp should throw NotFoundException if email not found', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce(null);
      await expect(
        service.sendOtp({ email: 'none@example.com' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('sendOtp should update user and send email via Resend', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        id: 'u1',
        email: 'test@example.com',
      });
      mockPrisma.user.update.mockResolvedValueOnce({ id: 'u1' });

      const result = await service.sendOtp({ email: 'test@example.com' });
      expect(result.success).toBe(true);
      expect(mockSendEmail).toHaveBeenCalled();
      expect(prisma.user.update).toHaveBeenCalled();
    });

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

    it('kidJoin should throw BadRequestException if code invalid', async () => {
      mockPrisma.family.findUnique.mockResolvedValueOnce(null);
      await expect(service.kidJoin({ inviteCode: '123456' })).rejects.toThrow(
        BadRequestException,
      );
    });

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
    it('setParentPin should update pin', async () => {
      mockPrisma.user.update.mockResolvedValueOnce({});
      const result = await service.setParentPin('p1', { pin: '123456' });
      expect(result.success).toBe(true);
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'p1' },
        data: { pinCode: '123456' },
      });
    });

    it('verifyParentPin should throw UnauthorizedException if wrong pin', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        id: 'p1',
        pinCode: '111111',
      });
      await expect(
        service.verifyParentPin('p1', { pin: '000000' }),
      ).rejects.toThrow(UnauthorizedException);
    });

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
