import { ConflictException, ForbiddenException } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { PetStreakController } from './pet-streak.controller';
import {
  calendarDay,
  describePet,
  familyTimeZone,
  PetProgress,
} from './pet-streak.rules';
import { PetStreakService } from './pet-streak.service';
import { recordPetTask } from './pet-streak-write';
import type { PrismaService } from '../../shared/prisma/prisma.service';

const zone = 'Asia/Ho_Chi_Minh';
const hour = 3_600_000;
const now = new Date('2026-12-01T03:00:00Z');
const progress = (overrides: Partial<PetProgress> = {}): PetProgress => ({
  bestStreak: 3,
  lastActivityAt: now,
  lostAt: null,
  restoreMonth: null,
  restoresUsed: 0,
  ...overrides,
});

describe('Bé Bông rules', () => {
  it.each([
    [2, 0],
    [3, 1],
    [29, 1],
    [30, 2],
    [100, 2],
    [101, 3],
  ])('unlocks the correct animation for %i days', (bestStreak, phase) => {
    expect(describePet(progress({ bestStreak }), [], now, zone).phase).toBe(
      phase,
    );
  });

  it.each([
    [23, 'ACTIVE'],
    [24, 'FROZEN'],
    [71, 'FROZEN'],
    [72, 'LOST'],
  ])('applies the elapsed-time boundary at %i hours', (hours, state) => {
    const lastActivityAt = new Date(now.getTime() - hours * hour);
    expect(describePet(progress({ lastActivityAt }), [], now, zone).state).toBe(
      state,
    );
  });

  it('uses family-local days and preserves unlocked growth after a break', () => {
    expect(calendarDay(new Date('2026-11-30T17:00:00Z'), zone)).toBe(
      '2026-12-01',
    );
    expect(familyTimeZone({ timeZone: 'Invalid/Zone' })).toBe(zone);
    const days = [
      '2026-11-20',
      '2026-11-21',
      '2026-11-22',
      '2026-11-22',
      '2026-11-30',
    ];
    expect(describePet(progress(), days, now, zone)).toMatchObject({
      currentStreak: 1,
      bestStreak: 3,
      phase: 1,
    });
  });

  it('keeps loss after a new submission until restored', async () => {
    const tx = {
      petStreak: {
        createMany: jest.fn(),
        findUniqueOrThrow: jest
          .fn()
          .mockResolvedValue(
            progress({ lastActivityAt: new Date(now.getTime() - 72 * hour) }),
          ),
        update: jest.fn(),
      },
      $queryRaw: jest.fn(),
    };
    await recordPetTask(
      tx as unknown as Prisma.TransactionClient,
      'kid',
      { day: '2026-12-01', at: now },
      false,
    );
    expect(tx.petStreak.update).toHaveBeenCalledWith({
      where: { kidId: 'kid' },
      data: { lastActivityAt: now, lostAt: now },
    });
  });
});

describe('Bé Bông restore', () => {
  const tx = {
    family: { findUnique: jest.fn().mockResolvedValue({ settings: null }) },
    petStreak: {
      createMany: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      update: jest.fn(),
    },
    $queryRaw: jest.fn(),
  };
  const service = new PetStreakService({
    $transaction: (fn: (client: typeof tx) => unknown) => fn(tx),
  } as unknown as PrismaService);

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers().setSystemTime(now);
  });
  afterEach(() => jest.useRealTimers());

  it('rejects a fourth restore this month', async () => {
    tx.petStreak.findUniqueOrThrow.mockResolvedValue(
      progress({ lostAt: now, restoreMonth: '2026-12', restoresUsed: 3 }),
    );
    await expect(service.restore('kid', 'family')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(tx.petStreak.update).not.toHaveBeenCalled();
  });

  it('restores an unlocked phase and resets allowance for a new month without awarding a day', async () => {
    tx.petStreak.findUniqueOrThrow.mockResolvedValue(
      progress({
        bestStreak: 30,
        lostAt: now,
        restoreMonth: '2026-11',
        restoresUsed: 3,
      }),
    );
    tx.petStreak.update.mockImplementation(({ data }) =>
      Promise.resolve({ ...progress({ bestStreak: 30 }), ...data, days: [] }),
    );
    await expect(service.restore('kid', 'family')).resolves.toMatchObject({
      state: 'ACTIVE',
      phase: 2,
      restoresRemaining: 2,
      currentStreak: 0,
    });
    expect(tx.petStreak.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { kidId: 'kid' },
        data: {
          lostAt: null,
          lastActivityAt: now,
          restoreMonth: '2026-12',
          restoresUsed: 1,
        },
      }),
    );
  });

  it('scopes both endpoints to the authenticated kid and refuses parents', () => {
    const controller = new PetStreakController(service);
    expect(() =>
      controller.getStatus({ id: 'p', familyId: 'f', role: Role.PARENT }),
    ).toThrow(ForbiddenException);
    expect(() =>
      controller.restore({ id: 'p', familyId: 'f', role: Role.PARENT }),
    ).toThrow(ForbiddenException);
  });
});
