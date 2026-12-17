import { ForbiddenException } from '@nestjs/common';
import { ACHIEVEMENTS } from './achievement.catalog';
import {
  choreAchievementEvidence,
  recordAchievement,
} from './achievement-recording';
import { AchievementsController } from './achievements.controller';
import { AchievementNoticesService } from './achievement-notices.service';

describe('Achievement rules and delivery', () => {
  it.each(ACHIEVEMENTS)('$code only unlocks at its threshold', async (rule) => {
    const totals = {
      completed: 0,
      morning: 0,
      evening: 0,
      earned: 0,
      purchases: 0,
      balance: 0,
    };
    const tx: any = {
      $queryRaw: jest.fn(),
      achievementContribution: {
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
        aggregate: jest.fn(),
      },
      achievement: { createMany: jest.fn().mockResolvedValue({ count: 1 }) },
      achievementNotice: { create: jest.fn() },
    };
    const aggregate = () => ({
      _sum: { ...totals },
      _max: { balance: totals.balance },
    });
    totals[rule.metric] = rule.target - 1;
    tx.achievementContribution.aggregate.mockImplementation(aggregate);
    await recordAchievement(tx, 'kid', 'family', { eventKey: 'first' });
    expect(
      tx.achievement.createMany.mock.calls.some(
        ([arg]) => arg.data.badgeType === rule.code,
      ),
    ).toBe(false);
    totals[rule.metric]++;
    await recordAchievement(tx, 'kid', 'family', { eventKey: 'second' });
    expect(tx.achievement.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ userId: 'kid', badgeType: rule.code }),
        skipDuplicates: true,
      }),
    );
    tx.achievement.createMany.mockClear();
    tx.achievementContribution.createMany.mockResolvedValue({ count: 0 });
    await recordAchievement(tx, 'kid', 'family', { eventKey: 'second' });
    expect(tx.achievement.createMany).not.toHaveBeenCalled();
  });

  it('counts the accepted submission snapshot even after the deadline/period changes', () => {
    const at = new Date('2026-12-16T01:30:00Z');
    const chore: any = {
      id: 'task',
      submittedAt: at,
      submittedDeadline: at,
      submittedPeriod: 'MORNING',
      timeOfDay: 'EVENING',
      dueDate: new Date('2026-12-15'),
    };
    expect(choreAchievementEvidence(chore).morning).toBe(1);
    expect(
      choreAchievementEvidence({ ...chore, submittedAt: new Date(+at + 1) })
        .morning,
    ).toBe(0);
    expect(
      choreAchievementEvidence({ ...chore, submittedAt: null }).morning,
    ).toBe(0);
    expect(
      choreAchievementEvidence({ ...chore, submittedDeadline: null }).morning,
    ).toBe(0);
    expect(
      choreAchievementEvidence({ ...chore, submittedPeriod: 'AFTERNOON' })
        .evening,
    ).toBe(0);
    expect(
      choreAchievementEvidence({ ...chore, submittedPeriod: 'EVENING' })
        .evening,
    ).toBe(1);
  });

  it('rejects parent use of kid routes and kid use of parent routes', () => {
    const api = new AchievementsController({} as never);
    const parent: any = { id: 'parent', role: 'PARENT', familyId: 'family' };
    const kid: any = { id: 'kid', role: 'KID', familyId: 'family' };
    expect(() => api.me(parent)).toThrow(ForbiddenException);
    expect(() => api.seen(parent, 'FIRST_STEP')).toThrow(ForbiddenException);
    expect(() => api.kid(kid, 'other')).toThrow(ForbiddenException);
    expect(() => api.me({ ...kid, familyId: null })).toThrow(
      ForbiddenException,
    );
  });

  it('retries realtime independently of push and retains stable event IDs', async () => {
    const row = {
      id: 'event',
      userId: 'kid',
      familyId: 'family',
      code: 'FIRST_STEP',
    };
    const tx: any = {
      user: { findFirst: jest.fn().mockResolvedValue({ id: 'kid' }) },
      achievementNotice: {
        findMany: jest.fn().mockResolvedValue([row]),
        update: jest.fn(),
      },
    };
    const events = {
      emitToFamily: jest.fn().mockImplementationOnce(() => {
        throw new Error('socket down');
      }),
    };
    const notifications = { queuePush: jest.fn() };
    const service = new AchievementNoticesService(
      tx,
      events as never,
      notifications as never,
    );
    await service.realtime();
    expect(tx.achievementNotice.update).not.toHaveBeenCalled();
    await service.realtime();
    expect(events.emitToFamily).toHaveBeenLastCalledWith(
      'family',
      'achievement_unlocked',
      { eventId: 'event', kidId: 'kid', code: 'FIRST_STEP' },
    );
    expect(tx.achievementNotice.update).toHaveBeenCalled();
    expect(notifications.queuePush).not.toHaveBeenCalled();
  });

  it('defers push at night without marking it queued', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-16T16:00:00Z'));
    try {
      const tx: any = {
        achievementNotice: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'event',
              code: 'FIRST_STEP',
              userId: 'kid',
              familyId: 'family',
            },
          ]),
          update: jest.fn(),
        },
      };
      const notifications = { queuePush: jest.fn() };
      await new AchievementNoticesService(
        tx,
        {} as never,
        notifications as never,
      ).push();
      expect(notifications.queuePush).not.toHaveBeenCalled();
      expect(tx.achievementNotice.update).toHaveBeenCalledWith({
        where: { id: 'event' },
        data: { pushAfter: new Date('2026-12-17T01:00:00Z') },
      });
    } finally {
      jest.useRealTimers();
    }
  });
});
