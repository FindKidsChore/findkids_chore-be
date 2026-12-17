import { ChoreOverdueProcessor } from './chore-overdue.processor';
import { Logger } from '@nestjs/common';
import {
  deadlineOnDay,
  reminderSchedule,
  nextAwake,
  validRetryDeadline,
  clampChoreDueDate,
  clampChoreDeadlineTime,
} from '@findkids/ts-types';

describe('chore deadline policy', () => {
  const day = new Date('2030-01-01T00:00:00+07:00');
  it.each([
    ['MORNING', '08:00', '01:00', '08:30'],
    ['MORNING', '08:35', '01:00', '09:05'],
    ['MORNING', '11:30', '01:00', '12:00'],
    ['MORNING', '08:00', '08:00', '08:30'],
    ['MORNING', '08:00', '08:29', '08:30'],
    ['MORNING', '08:00', '08:30', '08:30'],
    ['MORNING', '08:00', '08:31', '08:31'],
    ['MORNING', '11:59', '11:59', '12:00'],
    ['AFTERNOON', '17:59', '17:59', '18:00'],
    ['EVENING', '20:59', '20:59', '21:00'],
    ['ANYTIME', '23:59', '23:59', '23:59'],
    ['AFTERNOON', '14:00', '01:00', '14:30'],
    ['EVENING', '20:30', '01:00', '21:00'],
  ])('normalizes %s end %s/%s to %s', (period, start, selected, expected) => {
    expect(clampChoreDeadlineTime(period, selected, start)).toBe(expected);
    expect(
      clampChoreDueDate(
        period,
        new Date(`2030-01-01T${selected}:00+07:00`),
        start,
      ),
    ).toEqual(new Date(`2030-01-01T${expected}:00+07:00`));
  });
  it.each([
    ['MORNING', '13:00', '12:00'],
    ['MORNING', '12:01', '12:00'],
    ['MORNING', '12:00', '12:00'],
    ['MORNING', '11:59', '11:59'],
    ['AFTERNOON', '18:01', '18:00'],
    ['EVENING', '21:01', '21:00'],
    ['ANYTIME', '23:59', '23:59'],
  ])(
    'caps %s %s at %s without changing the calendar day',
    (period, selected, expected) => {
      expect(deadlineOnDay(day, period, selected)).toEqual(
        new Date(`2030-01-01T${expected}:00+07:00`),
      );
      expect(
        clampChoreDueDate(period, new Date(`2030-01-01T${selected}:00+07:00`)),
      ).toEqual(new Date(`2030-01-01T${expected}:00+07:00`));
    },
  );
  it.each([
    ['MORNING', '05:00:00.000'],
    ['AFTERNOON', '11:00:00.000'],
    ['EVENING', '14:00:00.000'],
    ['ANYTIME', '16:59:59.999'],
  ])(
    'resolves %s in Vietnam time independently of process TZ',
    (period, utc) => {
      expect(deadlineOnDay(day, period).toISOString()).toBe(
        `2030-01-01T${utc}Z`,
      );
    },
  );
  it('uses an explicit time over the period default', () => {
    expect(deadlineOnDay(day, 'MORNING', '10:30').toISOString()).toBe(
      '2030-01-01T03:30:00.000Z',
    );
  });
  it('keeps anytime available until end of day despite early reminders', () => {
    const due = deadlineOnDay(day, 'ANYTIME');
    const plan = reminderSchedule(due, 'ANYTIME', day);
    expect(plan.nextReminderAt.toISOString()).toBe('2030-01-01T13:30:00.000Z');
    expect(plan.penaltyEligibleAt).toEqual(due);
  });
  it('spreads missed reminders into awake time rather than penalizing immediately', () => {
    const due = deadlineOnDay(day, 'MORNING');
    const now = new Date('2030-01-01T22:00:00+07:00');
    const plan = reminderSchedule(due, 'MORNING', now);
    expect(plan.nextReminderAt).toEqual(new Date('2030-01-02T08:00:00+07:00'));
    expect(plan.penaltyEligibleAt).toEqual(
      new Date('2030-01-02T08:30:00+07:00'),
    );
  });
  it('validates parent-selected redo deadlines and quiet time', () => {
    expect(
      validRetryDeadline(
        new Date('2030-01-01T12:30:00+07:00'),
        new Date('2030-01-01T12:00:00+07:00'),
      ),
    ).toBe(true);
    expect(
      validRetryDeadline(
        new Date('2030-01-01T12:29:00+07:00'),
        new Date('2030-01-01T12:00:00+07:00'),
      ),
    ).toBe(false);
    expect(nextAwake(new Date('2030-01-01T21:00:00+07:00'))).toEqual(
      new Date('2030-01-02T08:00:00+07:00'),
    );
  });
});

describe('overdue job guard', () => {
  it('writes immediate realtime and quiet-hour push entries in the penalty transaction', async () => {
    const now = new Date('2030-01-01T22:00:00+07:00');
    const chore = {
      id: 'c1',
      familyId: 'family',
      kidId: 'kid',
      parentId: 'parent',
      title: 'Task',
      status: 'PENDING',
      penaltyVersion: 1,
      penaltyEnabled: true,
      starsReward: 2,
      reminderCount: 3,
      dueDate: new Date('2030-01-01T20:00:00+07:00'),
      nextReminderAt: new Date('2030-01-01T20:30:00+07:00'),
      lastReminderAt: new Date('2030-01-01T20:20:00+07:00'),
      penaltyEligibleAt: new Date('2030-01-01T20:30:00+07:00'),
    };
    const tx = {
      assignedChore: {
        findUnique: jest.fn().mockResolvedValue(null),
        update: jest.fn(),
      },
      $queryRaw: jest
        .fn()
        .mockResolvedValueOnce([chore])
        .mockResolvedValueOnce([{ starBalance: 5 }]),
      choreReminderDelivery: { count: jest.fn().mockResolvedValue(3) },
      choreOverdueNotice: { upsert: jest.fn() },
      user: { update: jest.fn() },
      transaction: { create: jest.fn() },
    };
    const push = { sendPushNotification: jest.fn() };
    await new ChoreOverdueProcessor(
      { $transaction: (fn: (client: unknown) => unknown) => fn(tx) } as never,
      push as never,
      { get: () => 'true' } as never,
    ).process('c1', 1, now);
    const entries = tx.choreOverdueNotice.upsert.mock.calls.map(
      ([entry]) => entry.create,
    );
    const realtime = entries.filter(
      (e) => e.payload.type === 'CHORE_REALTIME_UPDATED',
    );
    const notices = entries.filter((e) => e.payload.type === 'CHORE_EXPIRED');
    expect(realtime).toHaveLength(2);
    expect(realtime[0].id).toBe(realtime[1].id); // upsert coalesces parent/kid into one family event
    expect(realtime[0].notBefore).toEqual(now);
    expect(notices).toHaveLength(2);
    for (const notice of notices) {
      expect(notice.notBefore).toEqual(new Date('2030-01-02T08:00:00+07:00'));
      expect(notice.payload.realtimeEventId).toBe(realtime[0].id);
    }
    expect(tx.user.update).toHaveBeenCalledTimes(1);
    expect(tx.transaction.create).toHaveBeenCalledTimes(1);
  });
  it.each([0, 1, 2])(
    'resumes after downtime from %i delivered reminders without replaying them',
    async (count) => {
      const now = new Date('2030-01-01T20:10:00+07:00');
      const tx = {
        assignedChore: {
          findUnique: jest.fn().mockResolvedValue(null),
          update: jest.fn(),
        },
        $queryRaw: jest.fn().mockResolvedValue([
          {
            id: 'c1',
            status: 'PENDING',
            penaltyVersion: 1,
            penaltyEnabled: true,
            reminderCount: count,
            nextReminderAt: new Date('2030-01-01T19:30:00+07:00'),
            dueDate: new Date('2030-01-01T20:00:00+07:00'),
            penaltyEligibleAt: new Date('2030-01-01T20:00:00+07:00'),
            kidId: 'kid',
            parentId: 'parent',
            familyId: 'family',
            starsReward: 2,
          },
        ]),
        choreReminderDelivery: { create: jest.fn() },
        choreOverdueNotice: { upsert: jest.fn() },
        user: { update: jest.fn() },
      };
      const push = {
        sendPushNotification: jest.fn().mockResolvedValue({ accepted: true }),
      };
      await new ChoreOverdueProcessor(
        { $transaction: (fn: (client: unknown) => unknown) => fn(tx) } as never,
        push as never,
        { get: () => 'true' } as never,
      ).process('c1', 1, now);
      expect(push.sendPushNotification).toHaveBeenCalledTimes(1);
      const update = tx.assignedChore.update.mock.calls[0][0].data;
      expect(update.reminderCount).toBe(count + 1);
      expect(update.nextReminderAt.getTime()).toBeGreaterThanOrEqual(
        now.getTime() + 600000,
      );
      expect(update.penaltyEligibleAt.getTime()).toBeGreaterThanOrEqual(
        now.getTime() + (3 - count) * 600000,
      );
      expect(tx.user.update).not.toHaveBeenCalled();
    },
  );

  it('defers missed reminders to 08:00 when restarted at night', async () => {
    const tx = {
      assignedChore: {
        findUnique: jest.fn().mockResolvedValue(null),
        update: jest.fn(),
      },
      $queryRaw: jest.fn().mockResolvedValue([
        {
          status: 'PENDING',
          penaltyVersion: 1,
          penaltyEnabled: true,
          reminderCount: 1,
          nextReminderAt: new Date('2030-01-01T19:40:00+07:00'),
        },
      ]),
    };
    const push = { sendPushNotification: jest.fn() };
    await new ChoreOverdueProcessor(
      { $transaction: (fn: (client: unknown) => unknown) => fn(tx) } as never,
      push as never,
      { get: () => 'true' } as never,
    ).process('c1', 1, new Date('2030-01-01T22:00:00+07:00'));
    expect(push.sendPushNotification).not.toHaveBeenCalled();
    expect(tx.assignedChore.update).toHaveBeenCalledWith({
      where: { id: 'c1' },
      data: { nextReminderAt: new Date('2030-01-02T08:00:00+07:00') },
    });
  });
  it('warns at startup when the rollout switch is off', () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    try {
      new ChoreOverdueProcessor(
        {} as never,
        {} as never,
        { get: () => 'false' } as never,
      ).onModuleInit();
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('DISABLED'));
    } finally {
      warn.mockRestore();
    }
  });
  it.each(['WAITING_APPROVAL', 'APPROVED', 'EXPIRED'])(
    'never sends or debits a %s chore',
    async (status) => {
      const tx = {
        assignedChore: { findUnique: jest.fn().mockResolvedValue(null) },
        $queryRaw: jest
          .fn()
          .mockResolvedValue([
            { status, penaltyVersion: 1, penaltyEnabled: true },
          ]),
      };
      const push = { sendPushNotification: jest.fn() };
      const prisma = {
        $transaction: (fn: (client: unknown) => unknown) => fn(tx),
      };
      await new ChoreOverdueProcessor(
        prisma as never,
        push as never,
        { get: () => 'true' } as never,
      ).process('c1', 1);
      expect(push.sendPushNotification).not.toHaveBeenCalled();
    },
  );
  it('does no work when the rollout switch is off', async () => {
    const prisma = { $transaction: jest.fn() };
    await new ChoreOverdueProcessor(
      prisma as never,
      {} as never,
      { get: () => 'false' } as never,
    ).process('c1', 1);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
