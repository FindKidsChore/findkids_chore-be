import { NotFoundException } from '@nestjs/common';
import { ChoreStatus, TransactionType } from '@prisma/client';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { ChildStatisticsService } from './child-statistics.service';

describe('ChildStatisticsService', () => {
  const prisma = {
    user: { findFirst: jest.fn() },
    assignedChore: { findMany: jest.fn(), findFirst: jest.fn() },
    archivedChoreOccurrence: { findMany: jest.fn(), findFirst: jest.fn() },
    transaction: { findMany: jest.fn(), findFirst: jest.fn() },
    shopItem: { findMany: jest.fn() },
    $transaction: jest.fn((queries: Promise<unknown>[]) =>
      Promise.all(queries),
    ),
  };
  const service = new ChildStatisticsService(
    prisma as unknown as PrismaService,
  );
  const date = (value: string) => new Date(value);
  const occurrence = (
    id: string,
    at: string,
    status: ChoreStatus,
    baseChoreId: string | null = null,
  ) => ({
    id,
    dueDate: date(at),
    status,
    baseChoreId,
    title: 'Task',
    imageUrl: null,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers({ now: date('2026-12-03T05:00:00Z') });
    prisma.user.findFirst.mockResolvedValue({
      family: { settings: { timeZone: 'Asia/Ho_Chi_Minh' } },
    });
    prisma.assignedChore.findMany.mockResolvedValue([]);
    prisma.archivedChoreOccurrence.findMany.mockResolvedValue([]);
    prisma.transaction.findMany.mockResolvedValue([]);
    prisma.assignedChore.findFirst.mockResolvedValue(null);
    prisma.archivedChoreOccurrence.findFirst.mockResolvedValue(null);
    prisma.transaction.findFirst.mockResolvedValue(null);
    prisma.shopItem.findMany.mockResolvedValue([]);
  });

  afterEach(() => jest.useRealTimers());

  it('rejects an out-of-family child before reading history', async () => {
    prisma.user.findFirst.mockResolvedValue(null);
    await expect(
      service.getSummary('family', 'other-kid', {
        from: '2026-12-01',
        to: '2026-12-03',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.user.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'other-kid', familyId: 'family', role: 'KID' },
      }),
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('groups family-local days, avoids counting replaced history twice, and separates stars', async () => {
    prisma.assignedChore.findMany
      .mockResolvedValueOnce([
        occurrence(
          'approved',
          '2026-12-01T17:00:00Z',
          ChoreStatus.APPROVED,
          'series',
        ),
        occurrence(
          'waiting',
          '2026-12-02T16:00:00Z',
          ChoreStatus.WAITING_APPROVAL,
        ),
        occurrence(
          'pending-today',
          '2026-12-03T16:59:59Z',
          ChoreStatus.PENDING,
          'series',
        ),
      ])
      .mockResolvedValueOnce([{ id: 'series', imageUrl: 'task.png' }]);
    prisma.archivedChoreOccurrence.findMany.mockResolvedValue([
      {
        ...occurrence('duplicate', '2026-12-02T07:00:00Z', ChoreStatus.PENDING),
        seriesId: 'series',
      },
      {
        ...occurrence('missed', '2026-12-01T08:00:00Z', ChoreStatus.REJECTED),
        seriesId: 'series',
      },
    ]);
    prisma.assignedChore.findFirst.mockResolvedValue({
      dueDate: date('2026-12-01T17:00:00Z'),
    });
    prisma.archivedChoreOccurrence.findFirst.mockResolvedValue({
      dueDate: date('2026-12-01T08:00:00Z'),
    });
    prisma.transaction.findMany.mockResolvedValue([
      { type: TransactionType.EARN, amount: 10, referenceId: 'approved' },
      { type: TransactionType.SPEND, amount: -3, referenceId: 'reward' },
      { type: TransactionType.SPEND, amount: -2, referenceId: 'reward' },
      { type: TransactionType.PENALTY, amount: -1, referenceId: null },
    ]);
    prisma.shopItem.findMany.mockResolvedValue([
      { id: 'reward', name: 'Reward' },
    ]);

    const result = await service.getSummary('family', 'kid', {
      from: '2026-12-01',
      to: '2026-12-06',
    });
    expect(result.to).toBe('2026-12-03');
    expect(result.firstRecordedDay).toBe('2026-12-01');
    expect(result.summary).toEqual({
      completed: 1,
      total: 4,
      missed: 1,
      waitingApproval: 1,
      today: { completed: 0, total: 1 },
    });
    expect(result.weekdays[3]).toEqual({ weekday: 3, completed: 1, total: 2 });
    expect(result.tasks).toContainEqual({
      id: 'series',
      title: 'Task',
      imageUrl: 'task.png',
      completed: 1,
      total: 3,
    });
    expect(result.stars).toEqual({
      earned: 10,
      spent: 5,
      other: [{ type: 'PENALTY', amount: -1 }],
      rewards: [{ id: 'reward', name: 'Reward', amount: 5 }],
    });
    expect(
      prisma.assignedChore.findMany.mock.calls[0][0].where.dueDate,
    ).toEqual({
      gte: date('2026-11-30T17:00:00Z'),
      lt: date('2026-12-03T17:00:00Z'),
    });
  });

  it('uses exact bounds across a daylight-saving transition for an empty report', async () => {
    prisma.user.findFirst.mockResolvedValue({
      family: { settings: { timeZone: 'America/New_York' } },
    });
    const result = await service.getSummary('family', 'kid', {
      from: '2026-03-08',
      to: '2026-03-08',
    });
    expect(result.summary).toMatchObject({
      completed: 0,
      total: 0,
      today: null,
    });
    expect(result.firstRecordedDay).toBeNull();
    expect(result.weekdays).toHaveLength(7);
    expect(
      prisma.assignedChore.findMany.mock.calls[0][0].where.dueDate,
    ).toEqual({
      gte: date('2026-03-08T05:00:00Z'),
      lt: date('2026-03-09T04:00:00Z'),
    });
  });
});
