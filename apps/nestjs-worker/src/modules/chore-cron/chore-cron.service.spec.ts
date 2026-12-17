import { ChoreCronService } from './chore-cron.service';
import { ConfigService } from '@nestjs/config';

it('checks 501 recurring templates in three locked batches and skips existing clones', async () => {
  const currentTime = new Date(2026, 11, 6, 9, 0);
  const alarmTime = '09:00';
  const templates = Array.from({ length: 501 }, (_, i) => ({
    id: String(i),
    repeatSchedule: ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
    dueDate: new Date(2020, 0, 1),
    endDate: null,
    excludedDates: [],
    alarmTime,
  }));
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([{ locked: 1 }]),
    assignedChore: {
      findMany: jest
        .fn()
        .mockImplementation(({ where }) =>
          where.id
            ? templates.filter((t) => where.id.in.includes(t.id))
            : [{ baseChoreId: '0' }],
        ),
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const prisma = {
    assignedChore: { findMany: jest.fn().mockResolvedValue(templates) },
    $transaction: jest.fn((fn) => fn(tx)),
  };
  await new ChoreCronService(
    prisma as never,
    {} as never,
  ).handleRecurringChores(currentTime);
  expect(prisma.assignedChore.findMany).toHaveBeenCalledWith({
    where: expect.objectContaining({ OR: [{ alarmTime }] }),
  });
  expect(tx.$queryRaw).toHaveBeenCalledTimes(3);
  expect(tx.assignedChore.findMany).toHaveBeenCalledTimes(6);
  const created = tx.assignedChore.createMany.mock.calls.flatMap(
    ([arg]) => arg.data,
  );
  expect(created).toHaveLength(500);
  expect(created.some((c) => c.baseChoreId === '0')).toBe(false);
});

describe('overdue recovery scans', () => {
  function setup(enabled = true) {
    const prisma = {
      assignedChore: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const queue = {
      waitUntilReady: jest.fn().mockResolvedValue({}),
      add: jest.fn().mockResolvedValue({}),
    };
    const service = new ChoreCronService(
      prisma as never,
      queue as never,
      new ConfigService({ CHORE_OVERDUE_ENABLED: String(enabled) }),
    );
    return { prisma, queue, service };
  }

  it('scans overdue chores after recurring startup catch-up completes', async () => {
    const { service, prisma, queue } = setup();
    const recurring = jest
      .spyOn(service, 'handleRecurringChores')
      .mockImplementation(async () => {
        expect(prisma.assignedChore.findMany).not.toHaveBeenCalled();
      });
    prisma.assignedChore.findMany.mockResolvedValue([
      { id: 'c1', penaltyVersion: 2 },
    ]);
    await service.onApplicationBootstrap();
    expect(recurring).toHaveBeenCalledWith(expect.any(Date), 'startup');
    expect(queue.waitUntilReady).toHaveBeenCalled();
    expect(queue.add).toHaveBeenCalledWith(
      'chore-overdue',
      { choreId: 'c1', version: 2 },
      expect.objectContaining({ attempts: 3 }),
    );
  });

  it('skips queries and queue operations when disabled', async () => {
    const { service, prisma, queue } = setup(false);
    await service.handleOverdueChores('startup');
    expect(prisma.assignedChore.findMany).not.toHaveBeenCalled();
    expect(queue.waitUntilReady).not.toHaveBeenCalled();
  });

  it('visits all 501 chores with a fixed cutoff and stable keyset, regardless of queue processing', async () => {
    const { service, prisma, queue } = setup();
    const chores = Array.from({ length: 501 }, (_, i) => ({
      id: String(i).padStart(4, '0'),
      penaltyVersion: 1,
    }));
    prisma.assignedChore.findMany.mockImplementation(async ({ where }) =>
      chores.filter((c) => !where.id || c.id > where.id.gt).slice(0, 250),
    );
    await service.handleOverdueChores('startup');
    expect(queue.add).toHaveBeenCalledTimes(501);
    expect(
      new Set(queue.add.mock.calls.map((call) => call[1].choreId)).size,
    ).toBe(501);
    const queries = prisma.assignedChore.findMany.mock.calls.map(
      ([query]) => query,
    );
    expect(queries).toHaveLength(3);
    expect(queries[1].where.id).toEqual({ gt: '0249' });
    expect(queries[2].where.id).toEqual({ gt: '0499' });
    for (const query of queries) {
      expect(query.orderBy).toEqual({ id: 'asc' });
      expect(query.where.nextReminderAt.lte).toBe(
        queries[0].where.nextReminderAt.lte,
      );
      expect(query.where.status.in).toEqual(['PENDING', 'REJECTED']);
    }
  });

  it('does not overlap the startup scan with the scheduled scan', async () => {
    const { service, prisma, queue } = setup();
    let release!: () => void;
    queue.waitUntilReady.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve({});
        }),
    );
    const startup = service.handleOverdueChores('startup');
    await service.handleOverdueChores();
    expect(queue.waitUntilReady).toHaveBeenCalledTimes(1);
    release();
    await startup;
    expect(prisma.assignedChore.findMany).toHaveBeenCalledTimes(1);
  });

  it('uses identical queue IDs across workers and scan modes in the same minute', async () => {
    jest.useFakeTimers({ now: new Date('2030-01-01T12:00:10Z') });
    try {
      const first = setup(),
        second = setup();
      for (const fixture of [first, second])
        fixture.prisma.assignedChore.findMany.mockResolvedValue([
          { id: 'c1', penaltyVersion: 3 },
        ]);
      await first.service.handleOverdueChores('startup');
      await second.service.handleOverdueChores();
      expect(first.queue.add.mock.calls[0][2].jobId).toBe(
        second.queue.add.mock.calls[0][2].jobId,
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it.each(['database', 'queue'])(
    'retries on the next scan after a %s failure',
    async (failure) => {
      const { service, prisma, queue } = setup();
      if (failure === 'database')
        prisma.assignedChore.findMany.mockRejectedValueOnce(
          new Error('offline'),
        );
      else queue.add.mockRejectedValueOnce(new Error('offline'));
      prisma.assignedChore.findMany.mockResolvedValue([
        { id: 'c1', penaltyVersion: 1 },
      ]);
      await expect(
        service.handleOverdueChores('startup'),
      ).resolves.toBeUndefined();
      await service.handleOverdueChores();
      expect(queue.add).toHaveBeenLastCalledWith(
        'chore-overdue',
        expect.objectContaining({ choreId: 'c1' }),
        expect.anything(),
      );
      expect(prisma.assignedChore.findMany).toHaveBeenCalledTimes(2);
    },
  );

  it('bounds Redis readiness waiting and allows the next scan to recover', async () => {
    jest.useFakeTimers();
    try {
      const { service, prisma, queue } = setup();
      queue.waitUntilReady.mockImplementationOnce(() => new Promise(() => {}));
      const scan = service.handleOverdueChores('startup');
      await jest.advanceTimersByTimeAsync(5000);
      await scan;
      expect(prisma.assignedChore.findMany).not.toHaveBeenCalled();
      await service.handleOverdueChores();
      expect(prisma.assignedChore.findMany).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });
});

it.each([
  ['ended', { endDate: new Date(2020, 0, 2) }],
  ['rescheduled', { alarmTime: '10:00' }],
])('skips a template %s after the initial scan', async (_reason, change) => {
  const now = new Date(2026, 11, 6, 9, 0);
  const template = {
    id: 'ended',
    repeatSchedule: ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
    dueDate: new Date(2020, 0, 1),
    endDate: null,
    excludedDates: [],
    alarmTime: '09:00',
  };
  const tx = {
    $queryRaw: jest.fn(),
    assignedChore: {
      findMany: jest.fn().mockResolvedValue([{ ...template, ...change }]),
      createMany: jest.fn(),
    },
  };
  const prisma = {
    assignedChore: { findMany: jest.fn().mockResolvedValue([template]) },
    $transaction: jest.fn((fn) => fn(tx)),
  };
  await new ChoreCronService(
    prisma as never,
    {} as never,
  ).handleRecurringChores(now);
  expect(tx.assignedChore.createMany).not.toHaveBeenCalled();
});

it('includes templates without an alarm at midnight', async () => {
  const prisma = {
    assignedChore: { findMany: jest.fn().mockResolvedValue([]) },
  };
  await new ChoreCronService(
    prisma as never,
    {} as never,
  ).handleRecurringChores(new Date(2026, 11, 6, 0, 0));
  expect(prisma.assignedChore.findMany).toHaveBeenCalledWith({
    where: expect.objectContaining({
      OR: [{ alarmTime: '00:00' }, { alarmTime: null }],
    }),
  });
});

it('runs one catch-up scan at application startup without queuing reminders', async () => {
  jest.useFakeTimers({ now: new Date(2026, 11, 6, 10, 30) });
  try {
    const prisma = {
      assignedChore: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const queue = { add: jest.fn() };
    await new ChoreCronService(
      prisma as never,
      queue as never,
    ).onApplicationBootstrap();
    expect(prisma.assignedChore.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.assignedChore.findMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        OR: [{ alarmTime: { lte: '10:30' } }, { alarmTime: null }],
      }),
    });
    expect(queue.add).not.toHaveBeenCalled();
  } finally {
    jest.useRealTimers();
  }
});

it('sends reminders for instances, never for recurring templates', async () => {
  const template = {
    id: 'template',
    baseChoreId: null,
    repeatSchedule: ['SAT'],
    kidId: 'kid',
    title: 'Dọn giường',
    starsReward: 2,
  };
  const instance = {
    ...template,
    id: 'instance',
    baseChoreId: 'template',
    repeatSchedule: null,
  };
  const prisma = {
    assignedChore: {
      findMany: jest.fn().mockResolvedValue([template, instance]),
    },
  };
  const queue = { add: jest.fn() };
  await new ChoreCronService(
    prisma as never,
    queue as never,
  ).handleChoreReminders();
  expect(queue.add).toHaveBeenCalledTimes(1);
  expect(queue.add).toHaveBeenCalledWith(
    'send-push',
    expect.objectContaining({
      data: expect.objectContaining({ choreId: 'instance' }),
    }),
    expect.anything(),
  );
});
