import { ChoreCronService } from './chore-cron.service';

it('checks 501 recurring templates in three locked batches and skips existing clones', async () => {
  const templates = Array.from({ length: 501 }, (_, i) => ({
    id: String(i), repeatSchedule: ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
  }));
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([{ locked: 1 }]),
    assignedChore: {
      findMany: jest.fn().mockResolvedValue([{ baseChoreId: '0' }]),
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const prisma = { assignedChore: { findMany: jest.fn().mockResolvedValue(templates) },
    $transaction: jest.fn(fn => fn(tx)) };
  await new ChoreCronService(prisma as never, {} as never).handleRecurringChores();
  expect(tx.$queryRaw).toHaveBeenCalledTimes(3);
  expect(tx.assignedChore.findMany).toHaveBeenCalledTimes(3);
  const created = tx.assignedChore.createMany.mock.calls.flatMap(([arg]) => arg.data);
  expect(created).toHaveLength(500);
  expect(created.some(c => c.baseChoreId === '0')).toBe(false);
});
