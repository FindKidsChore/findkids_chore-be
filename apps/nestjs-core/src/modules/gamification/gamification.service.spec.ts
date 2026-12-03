import { Test, TestingModule } from '@nestjs/testing';
import { GamificationService } from './gamification.service';
import { NotificationService } from '../notifications/notification.service';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { EventsGateway } from '../events/events.gateway';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Role } from '@prisma/client';

describe('GamificationService', () => {
  let service: GamificationService;
  let prisma: PrismaService;
  let eventsGateway: EventsGateway;

  const mockPrisma = {
    user: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
  };

  const mockEventsGateway = {
    emitToFamily: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GamificationService,
        { provide: NotificationService, useValue: { queuePush: jest.fn() } },
        { provide: PrismaService, useValue: mockPrisma },
        { provide: EventsGateway, useValue: mockEventsGateway },
      ],
    }).compile();

    service = module.get<GamificationService>(GamificationService);
    prisma = module.get<PrismaService>(PrismaService);
    eventsGateway = module.get<EventsGateway>(EventsGateway);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('checkIn', () => {
    // Kịch bản 1: Cố gắng điểm danh cho một bé không tồn tại (hoặc sai role).
    // Kỳ vọng: Hệ thống báo lỗi NotFoundException.
    it('should throw NotFoundException if kid not found or role is not KID', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce(null);
      await expect(service.checkIn('kid-1', false)).rejects.toThrow(
        NotFoundException,
      );
    });

    // Kịch bản 2: Bé muốn điểm danh bù (retroactive checkin) nhưng không còn vé (tickets = 0).
    // Kỳ vọng: Hệ thống từ chối và báo lỗi BadRequestException.
    it('should throw BadRequestException if retroactive checkin but no tickets', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        role: Role.KID,
        retroTickets: 0,
      });
      await expect(service.checkIn('kid-1', true)).rejects.toThrow(
        BadRequestException,
      );
    });

    // Kịch bản 3: Điểm danh bình thường thành công.
    // Kỳ vọng: Tăng sao, tăng activeDays, tăng currentStreak và kích hoạt hàm checkLevel.
    it('should successfully check in normally and call checkLevel', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        role: Role.KID,
        retroTickets: 0,
        level: 1,
      });

      const mockUpdatedUser = { currentStreak: 5, retroTickets: 0 };
      mockPrisma.user.update.mockResolvedValueOnce(mockUpdatedUser);

      // Mock for checkLevel
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        id: 'kid-1',
        level: 1,
        totalStarsEarned: 10,
        activeDays: 2,
      });

      const result = await service.checkIn('kid-1', false);
      expect(result.success).toBe(true);
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'kid-1' },
        data: {
          starBalance: { increment: 5 },
          totalStarsEarned: { increment: 5 },
          activeDays: { increment: 1 },
          currentStreak: { increment: 1 },
          retroTickets: undefined,
        },
      });
    });
  });

  describe('checkLevel', () => {
    // Kịch bản 4: Kiểm tra và thăng cấp cho bé nếu đạt đủ điều kiện.
    // Kỳ vọng: Cập nhật level mới và phát sự kiện websocket 'leveled_up' tới Family.
    it('should level up and emit event if conditions are met', async () => {
      // Mock kid who has enough stats to reach Level 2 (250 stars, 3 days)
      const mockKid = {
        id: 'kid-1',
        name: 'John',
        familyId: 'family-1',
        level: 1,
        totalStarsEarned: 250,
        activeDays: 3,
      };

      mockPrisma.user.findUnique.mockResolvedValueOnce(mockKid);

      const result = await service.checkLevel('kid-1');

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'kid-1' },
        data: { level: 2 },
      });
      expect(eventsGateway.emitToFamily).toHaveBeenCalledWith(
        'family-1',
        'leveled_up',
        expect.objectContaining({ newLevel: 2 }),
      );
      expect(result.leveledUp).toBe(true);
      expect(result.newLevel).toBe(2);
    });
  });
});
