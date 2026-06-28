/* eslint-disable @typescript-eslint/unbound-method, @typescript-eslint/no-unused-vars, @typescript-eslint/require-await */
import { Test, TestingModule } from '@nestjs/testing';
import { ChoreService } from './chore.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { EventsGateway } from '../events/events.gateway';
import { AiService } from '../ai/ai.service';
import { ChoreStatus, TransactionType } from '@prisma/client';
import { BadRequestException, NotFoundException } from '@nestjs/common';

describe('ChoreService - AI Integration', () => {
  let service: ChoreService;
  let prisma: PrismaService;
  let aiService: AiService;
  let eventsGateway: EventsGateway;

  const mockPrisma = {
    assignedChore: {
      findFirst: jest.fn(),
      update: jest.fn(),
    },
    user: {
      update: jest.fn(),
    },
    transaction: {
      create: jest.fn(),
    },
    $transaction: jest.fn(async (cb) => cb(mockPrisma)),
  };

  const mockAiService = {
    analyzeChoreImage: jest.fn(),
  };

  const mockEventsGateway = {
    emitToFamily: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ChoreService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: AiService, useValue: mockAiService },
        { provide: EventsGateway, useValue: mockEventsGateway },
      ],
    }).compile();

    service = module.get<ChoreService>(ChoreService);
    prisma = module.get<PrismaService>(PrismaService);
    aiService = module.get<AiService>(AiService);
    eventsGateway = module.get<EventsGateway>(EventsGateway);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('submitChore with AI', () => {
    const kidId = 'kid-1';
    const familyId = 'family-1';
    const choreId = 'chore-1';
    const dto = { proofImageUrl: 'http://example.com/image.jpg' };

    const mockChore = {
      id: choreId,
      familyId,
      kidId,
      title: 'Wash Dishes',
      status: ChoreStatus.PENDING,
      requireProof: true,
      aiReview: true,
      starsReward: 10,
    };

    it('should throw NotFoundException if chore not found', async () => {
      mockPrisma.assignedChore.findFirst.mockResolvedValueOnce(null);
      await expect(
        service.submitChore(kidId, familyId, choreId, dto),
      ).rejects.toThrow(NotFoundException);
    });

    it('HAPPY PATH: should auto approve if AI returns isApproved = true', async () => {
      mockPrisma.assignedChore.findFirst.mockResolvedValueOnce(mockChore);
      mockAiService.analyzeChoreImage.mockResolvedValueOnce({
        isApproved: true,
        confidence: 0.95,
        message: 'Looks good',
      });
      mockPrisma.assignedChore.update.mockResolvedValueOnce({
        id: choreId,
        status: ChoreStatus.APPROVED,
      });

      const result = await service.submitChore(kidId, familyId, choreId, dto);

      expect(aiService.analyzeChoreImage).toHaveBeenCalledWith(
        dto.proofImageUrl,
        mockChore.title,
      );
      expect(prisma.assignedChore.update).toHaveBeenCalledWith({
        where: { id: choreId },
        data: { proofImageUrl: dto.proofImageUrl },
      });
      expect(prisma.assignedChore.update).toHaveBeenCalledWith({
        where: { id: choreId },
        data: { status: ChoreStatus.APPROVED },
      });
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: kidId },
        data: {
          starBalance: { increment: mockChore.starsReward },
          totalStarsEarned: { increment: mockChore.starsReward },
        },
      });
      expect(eventsGateway.emitToFamily).toHaveBeenCalledWith(
        familyId,
        'chore_submitted',
        expect.objectContaining({
          status: ChoreStatus.APPROVED,
        }),
      );
    });

    it('SAD PATH: should fallback to WAITING_APPROVAL if AI confidence is low', async () => {
      mockPrisma.assignedChore.findFirst.mockResolvedValueOnce(mockChore);
      mockAiService.analyzeChoreImage.mockResolvedValueOnce({
        isApproved: false,
        confidence: 0.35,
        message: 'Not sure',
      });
      mockPrisma.assignedChore.update.mockResolvedValueOnce({
        id: choreId,
        status: ChoreStatus.WAITING_APPROVAL,
      });

      const result = await service.submitChore(kidId, familyId, choreId, dto);

      expect(prisma.assignedChore.update).toHaveBeenCalledWith({
        where: { id: choreId },
        data: {
          status: ChoreStatus.WAITING_APPROVAL,
          proofImageUrl: dto.proofImageUrl,
          parentFeedback:
            'Hệ thống AI không thể tự động duyệt, vui lòng kiểm tra thủ công.',
        },
      });
      expect(eventsGateway.emitToFamily).toHaveBeenCalledWith(
        familyId,
        'chore_submitted',
        expect.objectContaining({
          status: ChoreStatus.WAITING_APPROVAL,
        }),
      );
    });

    it('SAD PATH: should reject if AI returns definitely not approved', async () => {
      mockPrisma.assignedChore.findFirst.mockResolvedValueOnce(mockChore);
      mockAiService.analyzeChoreImage.mockResolvedValueOnce({
        isApproved: false,
        confidence: 0.8,
        message: 'No dishes detected',
      });
      mockPrisma.assignedChore.update.mockResolvedValueOnce({
        id: choreId,
        status: ChoreStatus.REJECTED,
      });

      const result = await service.submitChore(kidId, familyId, choreId, dto);

      expect(prisma.assignedChore.update).toHaveBeenCalledWith({
        where: { id: choreId },
        data: {
          status: ChoreStatus.REJECTED,
          parentFeedback: 'No dishes detected',
          proofImageUrl: dto.proofImageUrl,
        },
      });
      expect(eventsGateway.emitToFamily).toHaveBeenCalledWith(
        familyId,
        'chore_submitted',
        expect.objectContaining({
          status: ChoreStatus.REJECTED,
        }),
      );
    });
  });
});
