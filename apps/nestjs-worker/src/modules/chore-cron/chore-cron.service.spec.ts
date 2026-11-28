import { ChoreCronService } from './chore-cron.service';

it('checks 501 recurring templates in three locked batches and skips existing clones', async () => {
  const currentTime = new Date();
  const alarmTime = `${String(currentTime.getHours()).padStart(2, '0')}:${String(currentTime.getMinutes()).padStart(2, '0')}`;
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
  ).handleRecurringChores();
  expect(tx.$queryRaw).toHaveBeenCalledTimes(3);
  expect(tx.assignedChore.findMany).toHaveBeenCalledTimes(6);
  const created = tx.assignedChore.createMany.mock.calls.flatMap(
    ([arg]) => arg.data,
  );
  expect(created).toHaveLength(500);
  expect(created.some((c) => c.baseChoreId === '0')).toBe(false);
});

it('does not generate from a template ended after the initial scan', async () => {
  const now = new Date();
  const alarmTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const template = {
    id: 'ended',
    repeatSchedule: ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
    dueDate: new Date(2020, 0, 1),
    endDate: null,
    excludedDates: [],
    alarmTime,
  };
  const tx = {
    $queryRaw: jest.fn(),
    assignedChore: {
      findMany: jest
        .fn()
        .mockResolvedValue([{ ...template, endDate: new Date(2020, 0, 2) }]),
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
  ).handleRecurringChores();
  expect(tx.assignedChore.createMany).not.toHaveBeenCalled();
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
