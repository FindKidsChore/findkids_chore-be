import { Test, TestingModule } from '@nestjs/testing';
import { GamificationService, TITLES_ROADMAP } from './gamification.service';
import { PrismaService } from '../../common/prisma/prisma.service';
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
    it('should throw NotFoundException if kid not found or role is not KID', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce(null);
      await expect(service.checkIn('kid-1', false)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw BadRequestException if retroactive checkin but no tickets', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        role: Role.KID,
        retroTickets: 0,
      });
      await expect(service.checkIn('kid-1', true)).rejects.toThrow(
        BadRequestException,
      );
    });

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
