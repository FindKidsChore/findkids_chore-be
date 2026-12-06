import {
  ConflictException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { CreateChoreBatchSchema } from '@findkids/ts-types';
import { ChoreService } from './chore.service';

describe('Chore batch assignment', () => {
  const kid1 = 'db01d785-3534-4631-8fa0-d1a53dfd3da2';
  const kid2 = '4cfbecdc-a164-49c5-a0ef-c96404cc9564';
  const children = [
    { id: kid1, name: 'First child' },
    { id: kid2, name: 'Second child' },
  ];
  const dto = CreateChoreBatchSchema.parse({
    requestId: '5ca325d3-62ad-4e37-a1ff-b8b980427296',
    kidIds: [kid1, kid2],
    title: 'Read a book',
    dueDate: '2026-12-01T00:00:00.000Z',
    starsReward: 5,
    repeatSchedule: ['TUE'],
  });
  const tx = {
    user: { findFirst: jest.fn(), findMany: jest.fn() },
    choreAssignmentBatch: {
      createMany: jest.fn(),
      findUniqueOrThrow: jest.fn(),
    },
    assignedChore: { create: jest.fn() },
  };
  const prisma = { $transaction: jest.fn(async (work) => work(tx)) };
  const events = { emitToFamily: jest.fn() };
  const notifications = { queuePush: jest.fn() };
  const service = new ChoreService(
    prisma as unknown as ConstructorParameters<typeof ChoreService>[0],
    {} as ConstructorParameters<typeof ChoreService>[1],
    events as unknown as ConstructorParameters<typeof ChoreService>[2],
    notifications as unknown as ConstructorParameters<typeof ChoreService>[3],
    {} as ConstructorParameters<typeof ChoreService>[4],
  );

  beforeEach(() => {
    jest.resetAllMocks();
    jest.useFakeTimers({ now: new Date(2026, 11, 1, 12) });
    tx.user.findFirst.mockResolvedValue({ name: 'Parent' });
    tx.user.findMany.mockResolvedValue(children);
    tx.choreAssignmentBatch.createMany.mockResolvedValue({ count: 1 });
    tx.assignedChore.create.mockImplementation(async ({ data }) => ({
      ...data,
      id: data.baseChoreId
        ? `${data.baseChoreId}-instance`
        : `template-${data.kidId}`,
    }));
    notifications.queuePush.mockResolvedValue(undefined);
    prisma.$transaction.mockImplementation(async (work) => {
      const result = await work(tx);
      expect(events.emitToFamily).not.toHaveBeenCalled();
      expect(notifications.queuePush).not.toHaveBeenCalled();
      return result;
    });
  });
  afterEach(() => jest.useRealTimers());

  it('creates two separate recurring assignments and notifies each child after commit', async () => {
    await expect(
      service.createChoreBatch('parent', 'family', dto),
    ).resolves.toEqual({ assignedCount: 2 });
    expect(tx.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { familyId: 'family', role: 'KID', id: { in: [kid2, kid1] } },
      }),
    );
    expect(tx.assignedChore.create).toHaveBeenCalledTimes(4);
    for (const { id } of children) {
      expect(tx.assignedChore.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          kidId: id,
          repeatSchedule: ['TUE'],
          starsReward: 5,
        }),
      });
      expect(tx.assignedChore.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          kidId: id,
          baseChoreId: `template-${id}`,
        }),
      });
      expect(notifications.queuePush).toHaveBeenCalledWith(
        expect.objectContaining({ userId: id }),
      );
    }
  });

  it('does not create an occurrence for today if the schedule starts tomorrow', async () => {
    await service.createChoreBatch('parent', 'family', {
      ...dto,
      dueDate: new Date(2026, 11, 2, 12).toISOString(),
    });
    expect(tx.assignedChore.create).toHaveBeenCalledTimes(2);
  });

  it('rejects a non-parent and a mixed-family selection before writing assignments', async () => {
    tx.user.findFirst.mockResolvedValueOnce(null);
    await expect(
      service.createChoreBatch('kid', 'family', dto),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(tx.choreAssignmentBatch.createMany).not.toHaveBeenCalled();

    tx.user.findMany.mockResolvedValueOnce(children.slice(0, 1));
    await expect(
      service.createChoreBatch('parent', 'family', dto),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.assignedChore.create).not.toHaveBeenCalled();
    expect(notifications.queuePush).not.toHaveBeenCalled();
  });

  it('replays a matching request, and rejects reuse of its key with different content', async () => {
    await service.createChoreBatch('parent', 'family', dto);
    const committed = tx.choreAssignmentBatch.createMany.mock.calls[0][0].data;
    jest.clearAllMocks();
    tx.choreAssignmentBatch.createMany.mockResolvedValue({ count: 0 });
    tx.choreAssignmentBatch.findUniqueOrThrow.mockResolvedValue(committed);

    await expect(
      service.createChoreBatch('parent', 'family', {
        ...dto,
        kidIds: [kid2, kid1],
      }),
    ).resolves.toEqual({ assignedCount: 2 });
    await expect(
      service.createChoreBatch('parent', 'family', {
        ...dto,
        starsReward: 6,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tx.assignedChore.create).not.toHaveBeenCalled();
    expect(notifications.queuePush).not.toHaveBeenCalled();
  });

  it('does not publish assignments when a write in the batch fails', async () => {
    tx.assignedChore.create.mockRejectedValueOnce(new Error('Write failed'));
    await expect(
      service.createChoreBatch('parent', 'family', dto),
    ).rejects.toThrow('Write failed');
    expect(events.emitToFamily).not.toHaveBeenCalled();
    expect(notifications.queuePush).not.toHaveBeenCalled();
  });

  it('rejects an empty selection and duplicate recipients regardless of case', () => {
    expect(
      CreateChoreBatchSchema.safeParse({ ...dto, kidIds: [] }).success,
    ).toBe(false);
    expect(
      CreateChoreBatchSchema.safeParse({
        ...dto,
        kidIds: [kid1, kid1.toUpperCase()],
      }).success,
    ).toBe(false);
  });
});
