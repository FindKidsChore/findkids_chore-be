import { Test, TestingModule } from '@nestjs/testing';
import { LedgerService } from './ledger.service';
import { achievementPersistenceFixture } from '../achievements/achievement-test.fixture';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { BadRequestException } from '@nestjs/common';
import { TransactionType } from '@prisma/client';

describe('LedgerService', () => {
  let service: LedgerService;
  let prisma: PrismaService;

  const mockPrisma = {
    ...achievementPersistenceFixture(),
    $queryRaw: jest.fn().mockResolvedValue([]),
    user: {
      update: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
    },
    transaction: {
      create: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
    },
    $transaction: jest.fn(async (cb) => cb(mockPrisma)),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LedgerService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<LedgerService>(LedgerService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('getHistory', () => {
    it.each([
      [undefined, {}],
      [
        'CHORES',
        { type: { in: ['EARN', 'PENALTY'] }, referenceId: { not: null } },
      ],
      ['REWARDS', { type: 'SPEND' }],
      ['MANUAL', { type: { in: ['EARN', 'PENALTY'] }, referenceId: null }],
    ])(
      'applies the %s filter before paging and counting',
      async (filter, conditions) => {
        mockPrisma.transaction.findMany.mockResolvedValue([]);
        mockPrisma.transaction.count.mockResolvedValue(51);
        const result = await service.getHistory(
          'family',
          'kid',
          '2',
          '50',
          filter,
        );
        const where = { familyId: 'family', userId: 'kid', ...conditions };
        expect(mockPrisma.transaction.findMany).toHaveBeenCalledWith({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: 50,
          take: 50,
        });
        expect(mockPrisma.transaction.count).toHaveBeenCalledWith({ where });
        expect(result.meta).toEqual({
          page: 2,
          limit: 50,
          total: 51,
          totalPages: 2,
        });
      },
    );
  });

  describe('awardStars', () => {
    const familyId = 'family-1';
    const userId = 'kid-1';
    const amount = 10;
    const description = 'Completed chore';

    it('should throw BadRequestException if amount is less than or equal to 0', async () => {
      await expect(
        service.awardStars(mockPrisma as any, familyId, userId, 0),
      ).rejects.toThrow(BadRequestException);
    });

    it('should successfully award stars and create a transaction (EARN type)', async () => {
      const mockUser = { id: userId, starBalance: 10, totalStarsEarned: 10 };
      const mockTransaction = { id: 'txn-1', amount: 10, type: 'EARN' };

      mockPrisma.user.update.mockResolvedValueOnce(mockUser);
      mockPrisma.transaction.create.mockResolvedValueOnce(mockTransaction);

      const result = await service.awardStars(
        mockPrisma as any,
        familyId,
        userId,
        amount,
        description,
        undefined,
        'EARN',
      );

      expect(mockPrisma.user.update).toHaveBeenCalledWith({
        where: { id: userId, familyId },
        data: {
          starBalance: { increment: amount },
          totalStarsEarned: { increment: amount },
        },
      });
      expect(mockPrisma.transaction.create).toHaveBeenCalledWith({
        data: {
          familyId,
          userId,
          type: 'EARN',
          amount,
          description,
          referenceId: undefined,
        },
      });
      expect(result).toEqual({ user: mockUser, transaction: mockTransaction });
    });
  });

  describe('spendStars', () => {
    const familyId = 'family-1';
    const userId = 'kid-1';
    const amount = 5;
    const description = 'Bought gift';

    it('should throw BadRequestException if amount <= 0', async () => {
      await expect(
        service.spendStars(mockPrisma as any, familyId, userId, -5),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if user is not found', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce(null);
      await expect(
        service.spendStars(mockPrisma as any, familyId, userId, amount),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if insufficient star balance', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        id: userId,
        starBalance: 3, // Less than amount (5)
      });
      await expect(
        service.spendStars(mockPrisma as any, familyId, userId, amount),
      ).rejects.toThrow(BadRequestException);
    });

    it('should successfully spend stars and create a SPEND transaction', async () => {
      const mockUser = { id: userId, starBalance: 10 };
      const updatedUser = { id: userId, starBalance: 5 };
      const mockTransaction = { id: 'txn-2', amount: -5, type: 'SPEND' };

      mockPrisma.user.findUnique.mockResolvedValueOnce(mockUser);
      mockPrisma.user.update.mockResolvedValueOnce(updatedUser);
      mockPrisma.transaction.create.mockResolvedValueOnce(mockTransaction);

      const result = await service.spendStars(
        mockPrisma as any,
        familyId,
        userId,
        amount,
        description,
        undefined,
        'SPEND',
      );

      expect(mockPrisma.user.update).toHaveBeenCalledWith({
        where: { id: userId, familyId, starBalance: { gte: amount } },
        data: { starBalance: { decrement: amount } },
      });
      expect(mockPrisma.transaction.create).toHaveBeenCalledWith({
        data: {
          familyId,
          userId,
          type: 'SPEND',
          amount: -amount,
          description,
          referenceId: undefined,
        },
      });
      expect(result).toEqual({
        user: updatedUser,
        transaction: mockTransaction,
      });
    });
  });

  describe('createManualTransaction', () => {
    const familyId = 'family-1';
    const childId = 'kid-1';
    const amount = 10;
    const description = 'Manual transaction';

    it('should throw BadRequestException if child is not found', async () => {
      mockPrisma.user.findFirst.mockResolvedValueOnce(null);
      await expect(
        service.createManualTransaction(
          familyId,
          childId,
          'EARN',
          amount,
          description,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should call awardStars when type is EARN', async () => {
      mockPrisma.user.findFirst.mockResolvedValueOnce({
        id: childId,
        role: 'KID',
      });
      // Since awardStars and spendStars are methods on the same class, we can mock them by using jest.spyOn
      const awardStarsSpy = jest
        .spyOn(service, 'awardStars')
        .mockResolvedValueOnce({ user: {} as any, transaction: {} as any });

      await service.createManualTransaction(
        familyId,
        childId,
        'EARN',
        amount,
        description,
      );

      expect(awardStarsSpy).toHaveBeenCalledWith(
        mockPrisma,
        familyId,
        childId,
        amount,
        description,
        undefined,
        'EARN',
      );
    });

    it('should call spendStars when type is PENALTY', async () => {
      mockPrisma.user.findFirst.mockResolvedValueOnce({
        id: childId,
        role: 'KID',
      });
      const spendStarsSpy = jest
        .spyOn(service, 'spendStars')
        .mockResolvedValueOnce({ user: {} as any, transaction: {} as any });

      await service.createManualTransaction(
        familyId,
        childId,
        'PENALTY',
        amount,
        description,
      );

      expect(spendStarsSpy).toHaveBeenCalledWith(
        mockPrisma,
        familyId,
        childId,
        amount,
        description,
        undefined,
        'PENALTY',
      );
    });
  });

  describe('getHistory', () => {
    it('should return paginated transactions and metadata', async () => {
      const familyId = 'family-1';
      const childId = 'kid-1';
      const page = 2;
      const limit = 10;
      const mockTransactions = [{ id: 'tx-1' }, { id: 'tx-2' }];
      const total = 15;

      mockPrisma.transaction.findMany.mockResolvedValueOnce(mockTransactions);
      mockPrisma.transaction.count.mockResolvedValueOnce(total);

      const result = await service.getHistory(familyId, childId, page, limit);

      expect(mockPrisma.transaction.findMany).toHaveBeenCalledWith({
        where: { familyId, userId: childId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: 10, // (2 - 1) * 10
        take: limit,
      });
      expect(mockPrisma.transaction.count).toHaveBeenCalledWith({
        where: { familyId, userId: childId },
      });
      expect(result).toEqual({
        data: mockTransactions,
        meta: {
          total,
          page,
          limit,
          totalPages: 2, // Math.ceil(15 / 10)
        },
      });
    });
  });
});
