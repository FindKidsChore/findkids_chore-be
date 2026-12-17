import { ChoreService } from './chore.service';
import { AiService } from '../ai/ai.service';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { EventsGateway } from '../events/events.gateway';
import { NotificationService } from '../notifications/notification.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { achievementPersistenceFixture } from '../achievements/achievement-test.fixture';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

describe('Chore AI review and atomic award', () => {
  let service: ChoreService;
  let record: any;
  const prisma = {
    assignedChore: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      updateMany: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn(),
      create: jest.fn(),
      findUniqueOrThrow: jest.fn(),
    },
    taskTemplate: { findMany: jest.fn() },
    family: { findUnique: jest.fn() },
    petStreak: {
      createMany: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      update: jest.fn(),
    },
    petStreakDay: { createMany: jest.fn(), findMany: jest.fn() },
    user: { findUnique: jest.fn(), update: jest.fn(), findFirst: jest.fn() },
    transaction: { create: jest.fn() },
    choreReviewNotice: {
      create: jest.fn(),
      deleteMany: jest.fn(),
      findMany: jest.fn(),
    },
    $transaction: jest.fn(),
    $queryRaw: jest.fn(),
  };
  const ai = {
    analyzeChoreImage: jest.fn(),
    approvalThreshold: 0.8,
    twoTierEnabled: false,
    isTwoTierTypeEnabled: (type: string) => type === 'MAKE_BED',
  };
  const events = { emitToFamily: jest.fn() };
  const notifications = { queuePush: jest.fn() };
  const emitter = { emit: jest.fn() };
  const good = {
    isApproved: true,
    confidence: 0.95,
    message: 'AI_APPROVED',
    detectedLabel: 'bed_made',
    modelVersion: 'findkids-chore-v1',
  };
  const proof = { proofImageUrl: 'https://cdn.example.com/proof.jpg' };

  beforeEach(() => {
    jest.resetAllMocks();
    Object.assign(prisma, achievementPersistenceFixture());
    prisma.user.update.mockResolvedValue({ starBalance: 5 });
    prisma.transaction.create.mockResolvedValue({ id: 'ledger-1' });
    notifications.queuePush.mockResolvedValue(undefined);
    ai.twoTierEnabled = false;
    prisma.assignedChore.findMany.mockResolvedValue([]);
    record = {
      id: 'c1',
      familyId: 'f1',
      kidId: 'k1',
      parentId: 'p1',
      title: 'Custom title',
      status: 'PENDING',
      requireProof: true,
      aiReview: true,
      aiChoreType: 'MAKE_BED',
      starsReward: 5,
      aiAttemptCount: 0,
      aiSubmissionIds: [],
      updatedAt: new Date('2026-11-19'),
      repeatSchedule: null,
      excludedDates: [],
    };
    prisma.assignedChore.findFirst.mockImplementation(async () => ({
      ...record,
    }));
    prisma.assignedChore.findUniqueOrThrow.mockImplementation(async () => ({
      ...record,
    }));
    prisma.assignedChore.updateMany.mockImplementation(
      async ({ where, data }) => {
        if (
          record.status !== where.status ||
          record.updatedAt.getTime() !== where.updatedAt.getTime()
        )
          return { count: 0 };
        const ids = data.aiSubmissionIds
          ? [...record.aiSubmissionIds, data.aiSubmissionIds.push]
          : record.aiSubmissionIds;
        Object.assign(record, data, {
          aiSubmissionIds: ids,
          updatedAt: new Date(record.updatedAt.getTime() + 1),
        });
        return { count: 1 };
      },
    );
    prisma.user.findUnique.mockResolvedValue({ name: 'Kid' });
    prisma.family.findUnique.mockResolvedValue({ settings: null });
    prisma.petStreak.findUniqueOrThrow.mockResolvedValue({
      bestStreak: 0,
      lastActivityAt: null,
      lostAt: null,
    });
    prisma.petStreakDay.createMany.mockResolvedValue({ count: 1 });
    prisma.petStreakDay.findMany.mockImplementation(async () => [
      { day: record.petSubmittedDay ?? '2026-11-19' },
    ]);
    prisma.user.findFirst.mockResolvedValue({ id: 'p1' });
    prisma.$transaction.mockImplementation(async (fn) => fn(prisma));
    ai.analyzeChoreImage.mockResolvedValue(good);
    service = new ChoreService(
      prisma as unknown as PrismaService,
      ai as unknown as AiService,
      events as unknown as EventsGateway,
      notifications as unknown as NotificationService,
      emitter as unknown as EventEmitter2,
    );
  });

  it('credits the day from submission, even if the parent approves later', async () => {
    record.status = 'WAITING_APPROVAL';
    record.petSubmittedDay = '2026-11-19';
    await service.reviewChore('p1', 'f1', 'c1', { status: 'APPROVED' });
    expect(prisma.petStreakDay.createMany).toHaveBeenCalledWith({
      data: { kidId: 'k1', day: '2026-11-19' },
      skipDuplicates: true,
    });
  });

  it('preserves family/kid scope and local-day boundaries, templates and pending reviews', async () => {
    const from = '2026-11-19T17:00:00.000Z',
      to = '2026-11-20T17:00:00.000Z';
    await service.getKidChores('family', 'kid', from, to);
    expect(prisma.assignedChore.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          familyId: 'family',
          kidId: 'kid',
          OR: expect.arrayContaining([
            { dueDate: { gte: new Date(from), lt: new Date(to) } },
            expect.objectContaining({
              baseChoreId: null,
              repeatSchedule: expect.anything(),
            }),
            expect.objectContaining({
              status: { in: ['WAITING_APPROVAL', 'REJECTED'] },
            }),
          ]),
        }),
      }),
    );
    await expect(
      service.getKidChores('family', 'kid', from, '2027-01-01T00:00:00Z'),
    ).rejects.toThrow();
    await expect(
      service.getFamilyChores('family', undefined, from),
    ).rejects.toThrow();
  });

  it('shows a template that starts later in the selected day but hides excluded days', async () => {
    const template = {
      ...record,
      repeatSchedule: ['SAT'],
      dueDate: new Date(2026, 10, 28, 9),
      endDate: null,
      baseChoreId: null,
    };
    prisma.assignedChore.findMany.mockResolvedValue([template]);
    const from = new Date(2026, 10, 28).toISOString();
    const to = new Date(2026, 10, 29).toISOString();
    expect(await service.getKidChores('f1', 'k1', from, to)).toHaveLength(1);
    prisma.assignedChore.findMany.mockResolvedValue([
      { ...template, excludedDates: ['2026-11-28'] },
    ]);
    expect(await service.getKidChores('f1', 'k1', from, to)).toHaveLength(0);
  });

  it('keeps a stable ID order for family and kid lists when deadlines are tied', async () => {
    await service.getKidChores('f1', 'k1');
    await service.getFamilyChores('f1');
    for (const [query] of prisma.assignedChore.findMany.mock.calls) {
      expect(query.orderBy).toEqual([{ dueDate: 'asc' }, { id: 'asc' }]);
    }
  });

  it('returns icon, suggested stars and AI labels from the database catalog', async () => {
    const templates = [
      {
        id: 'chore-template-02',
        title: 'Dọn giường',
        icon: 'https://example.com/bed.png',
        recommendedStars: 1,
        aiChoreType: 'MAKE_BED',
      },
    ];
    prisma.taskTemplate.findMany.mockResolvedValue(templates);
    expect(await service.getTemplates()).toEqual(templates);
    expect(prisma.taskTemplate.findMany).toHaveBeenCalledWith({
      select: {
        id: true,
        title: true,
        icon: true,
        recommendedStars: true,
        aiChoreType: true,
      },
      orderBy: { id: 'asc' },
    });
  });

  it('defaults recurring delete to SINGLE and keeps the template and approved history', async () => {
    record.repeatSchedule = ['SAT'];
    record.dueDate = new Date(2026, 10, 1);
    prisma.assignedChore.update.mockResolvedValue(record);
    await service.deleteChore('p1', 'f1', 'c1', undefined, '2026-11-28');
    expect(prisma.assignedChore.update).toHaveBeenCalledWith({
      where: { id: 'c1' },
      data: { excludedDates: { push: '2026-11-28' } },
    });
    expect(prisma.assignedChore.deleteMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        baseChoreId: 'c1',
        status: { in: ['PENDING', 'REJECTED'] },
      }),
    });
    expect(prisma.assignedChore.delete).not.toHaveBeenCalled();
  });

  it('ends only future recurring occurrences without deleting approved ones', async () => {
    record.repeatSchedule = ['SAT'];
    record.dueDate = new Date(2026, 10, 1);
    prisma.assignedChore.update.mockResolvedValue(record);
    await service.deleteChore('p1', 'f1', 'c1', 'ALL_FOLLOWING', '2026-11-28');
    expect(prisma.assignedChore.update).toHaveBeenCalledWith({
      where: { id: 'c1' },
      data: { endDate: new Date(2026, 10, 27, 23, 59, 59, 999) },
    });
    expect(prisma.assignedChore.deleteMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        baseChoreId: 'c1',
        status: { in: ['PENDING', 'REJECTED'] },
      }),
    });
  });

  it('defaults recurring update to a single-day override without changing the template', async () => {
    record.repeatSchedule = ['SAT'];
    record.dueDate = new Date(2026, 10, 1);
    prisma.assignedChore.findFirst
      .mockResolvedValueOnce(record)
      .mockResolvedValueOnce(null);
    prisma.assignedChore.create.mockResolvedValue({ id: 'override' });
    await service.updateChore(
      'p1',
      'f1',
      'c1',
      { title: 'Tên mới' },
      undefined,
      '2026-11-28',
    );
    expect(prisma.assignedChore.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        baseChoreId: 'c1',
        title: 'Tên mới',
        repeatSchedule: expect.anything(),
        dueDate: new Date(2026, 10, 28, 23, 59, 59, 999),
      }),
    });
    expect(prisma.assignedChore.update).not.toHaveBeenCalled();
  });

  it('splits an updated series from the selected date while protecting submitted days', async () => {
    record.repeatSchedule = ['SAT'];
    record.dueDate = new Date(2026, 10, 1);
    prisma.assignedChore.findMany.mockResolvedValue([
      { dueDate: new Date(2026, 11, 5, 23, 59, 59, 999) },
    ]);
    prisma.assignedChore.create.mockResolvedValue({ id: 'new-template' });
    await service.updateChore(
      'p1',
      'f1',
      'c1',
      { title: 'Tên mới' },
      'ALL_FOLLOWING',
      '2026-11-28',
    );
    expect(prisma.assignedChore.findMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        status: { in: ['APPROVED', 'WAITING_APPROVAL', 'EXPIRED'] },
      }),
      select: { dueDate: true },
    });
    expect(prisma.assignedChore.update).toHaveBeenCalledWith({
      where: { id: 'c1' },
      data: { endDate: new Date(2026, 10, 27, 23, 59, 59, 999) },
    });
    expect(prisma.assignedChore.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        title: 'Tên mới',
        dueDate: new Date(2026, 10, 28),
        excludedDates: ['2026-12-05'],
      }),
    });
  });

  it('updates a full series and only pending instances, not approved history', async () => {
    record.repeatSchedule = ['SAT'];
    record.dueDate = new Date(2026, 10, 1);
    prisma.assignedChore.update.mockResolvedValue(record);
    prisma.assignedChore.updateMany.mockResolvedValue({ count: 1 });
    prisma.assignedChore.findMany.mockResolvedValue([
      {
        ...record,
        id: 'instance',
        penaltyVersion: 1,
        dueDate: new Date(2026, 10, 28),
      },
    ]);
    await service.updateChore(
      'p1',
      'f1',
      'c1',
      { title: 'Tên mới' },
      'ALL',
      '2026-11-28',
    );
    expect(prisma.assignedChore.update).toHaveBeenCalledWith({
      where: { id: 'c1' },
      data: expect.objectContaining({ title: 'Tên mới' }),
    });
    expect(prisma.assignedChore.updateMany).toHaveBeenCalledWith({
      where: { id: 'instance', status: 'PENDING', updatedAt: record.updatedAt },
      data: expect.objectContaining({
        title: 'Tên mới',
        penaltyVersion: 2,
        reminderCount: 0,
      }),
    });
  });

  it('approves the stable type and saves evidence with a single award', async () => {
    const result = await service.submitChore('k1', 'f1', 'c1', proof);
    expect(ai.analyzeChoreImage).toHaveBeenCalledWith(
      proof.proofImageUrl,
      'MAKE_BED',
    );
    expect(result).toMatchObject({
      status: 'APPROVED',
      reviewSource: 'AI',
      aiConfidence: 0.95,
      aiDetectedLabel: 'bed_made',
      aiModelVersion: 'findkids-chore-v1',
    });
    expect(prisma.user.update).toHaveBeenCalledTimes(1);
    expect(prisma.transaction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ amount: 5, referenceId: 'c1' }),
    });
  });

  it.each([
    {
      ...good,
      isApproved: false,
      confidence: 0.99,
      message: 'AI_NOT_COMPLETED',
    },
    { ...good, confidence: 0.79 },
    { ...good, confidence: 90 },
    { ...good, confidence: NaN },
    { ...good, detectedLabel: 'washed_dishes' },
    { ...good, modelVersion: '' },
    { ...good, message: 'AI_CONFLICTING_EVIDENCE' },
  ])('requires parent review for unsafe AI result %#', async (response) => {
    ai.analyzeChoreImage.mockResolvedValue(response);
    const result = await service.submitChore('k1', 'f1', 'c1', proof);
    expect(result.status).toBe('WAITING_APPROVAL');
    expect(result.reviewSource).toBeNull();
    expect(prisma.transaction.create).not.toHaveBeenCalled();
  });

  it('accepts the exact approval threshold', async () => {
    ai.analyzeChoreImage.mockResolvedValue({ ...good, confidence: 0.8 });
    expect((await service.submitChore('k1', 'f1', 'c1', proof)).status).toBe(
      'APPROVED',
    );
  });

  it('falls back on transport errors', async () => {
    ai.analyzeChoreImage.mockRejectedValue(new Error('offline'));
    expect((await service.submitChore('k1', 'f1', 'c1', proof)).status).toBe(
      'WAITING_APPROVAL',
    );
  });

  it('keeps legacy unmapped chores and no-proof chores manual', async () => {
    record.aiChoreType = null;
    expect((await service.submitChore('k1', 'f1', 'c1', proof)).status).toBe(
      'WAITING_APPROVAL',
    );
    expect(ai.analyzeChoreImage).not.toHaveBeenCalled();
  });

  it.each([
    ['CLEAN_ROOM', false],
    ['FEED_PET', false],
    ['CLEAN_ROOM', true],
    ['FEED_PET', true],
    ['FOLD_CLOTHES', false],
    ['TAKE_OUT_TRASH', false],
    ['FOLD_CLOTHES', true],
    ['TAKE_OUT_TRASH', true],
  ] as const)(
    'keeps paused %s manual with twoTier=%s',
    async (type, twoTier) => {
      record.aiChoreType = type;
      ai.twoTierEnabled = twoTier;
      const enabled = jest
        .spyOn(ai, 'isTwoTierTypeEnabled')
        .mockReturnValue(true);
      try {
        prisma.assignedChore.findMany.mockResolvedValue([{ ...record }]);
        const rows = await service.getKidChores('f1', 'k1');
        expect(rows[0].aiAssessmentAvailable).toBe(false);
        expect(
          await service.submitChore('k1', 'f1', 'c1', {
            ...proof,
            submissionId: 'paused',
          }),
        ).toMatchObject({ status: 'WAITING_APPROVAL', aiAttemptCount: 0 });
        expect(ai.analyzeChoreImage).not.toHaveBeenCalled();
        expect(prisma.transaction.create).not.toHaveBeenCalled();
      } finally {
        enabled.mockRestore();
      }
    },
  );

  it('does not award twice for simultaneous submissions', async () => {
    const results = await Promise.allSettled([
      service.submitChore('k1', 'f1', 'c1', proof),
      service.submitChore('k1', 'f1', 'c1', proof),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(prisma.user.update).toHaveBeenCalledTimes(1);
    expect(prisma.transaction.create).toHaveBeenCalledTimes(1);
  });

  it('does not approve stale evidence after an edit while AI is running', async () => {
    ai.analyzeChoreImage.mockImplementation(async () => {
      record.updatedAt = new Date(record.updatedAt.getTime() + 1);
      return good;
    });
    await expect(service.submitChore('k1', 'f1', 'c1', proof)).rejects.toThrow(
      ConflictException,
    );
    expect(prisma.transaction.create).not.toHaveBeenCalled();
    expect(events.emitToFamily).not.toHaveBeenCalled();
  });

  it('rolls back by propagating DB failure without switching to manual review', async () => {
    prisma.transaction.create.mockRejectedValue(new Error('DB failure'));
    await expect(service.submitChore('k1', 'f1', 'c1', proof)).rejects.toThrow(
      'DB failure',
    );
    expect(prisma.assignedChore.updateMany).toHaveBeenCalledTimes(1);
    expect(emitter.emit).not.toHaveBeenCalled();
  });

  it('rejects missing proof and foreign chore', async () => {
    await expect(service.submitChore('k1', 'f1', 'c1', {})).rejects.toThrow(
      BadRequestException,
    );
    prisma.assignedChore.findFirst.mockResolvedValue(null);
    await expect(service.submitChore('k1', 'f1', 'c1', proof)).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.assignedChore.findFirst).toHaveBeenCalledWith({
      where: { id: 'c1', familyId: 'f1', kidId: 'k1' },
    });
  });

  it('retains parent source for manual approval and prevents concurrent rejection', async () => {
    record.status = 'WAITING_APPROVAL';
    const result = await service.reviewChore('p1', 'f1', 'c1', {
      status: 'APPROVED',
    });
    expect(result.reviewSource).toBe('PARENT');
    await expect(
      service.reviewChore('p1', 'f1', 'c1', { status: 'REJECTED' }),
    ).rejects.toThrow(BadRequestException);
    expect(record.status).toBe('APPROVED');
  });

  it('directly approves a proof-required AI task without consuming an AI attempt or awarding twice', async () => {
    record.dueDate = new Date(2026, 10, 19, 20);
    record.aiAttemptCount = 1;
    const dto = { status: 'APPROVED', confirmCompletion: true } as const;
    const result = await service.reviewChore('p1', 'f1', 'c1', dto);
    expect(result).toMatchObject({
      status: 'APPROVED',
      reviewSource: 'PARENT',
      aiAttemptCount: 1,
    });
    await service.reviewChore('p1', 'f1', 'c1', dto);
    expect(ai.analyzeChoreImage).not.toHaveBeenCalled();
    expect(prisma.transaction.create).toHaveBeenCalledTimes(1);
    expect(prisma.user.update).toHaveBeenCalledTimes(1);
  });

  it('asks the parent to reload if the child has just submitted a proof', async () => {
    record.status = 'WAITING_APPROVAL';
    record.dueDate = new Date(2026, 10, 19, 20);
    await expect(
      service.reviewChore('p1', 'f1', 'c1', {
        status: 'APPROVED',
        confirmCompletion: true,
      }),
    ).rejects.toThrow(ConflictException);
    expect(prisma.transaction.create).not.toHaveBeenCalled();
  });

  it('materializes the selected recurring occurrence and only approves that instance', async () => {
    const template = {
      ...record,
      id: 'template',
      dueDate: new Date(2026, 10, 18),
      repeatSchedule: ['THU'],
    };
    record.id = 'instance';
    record.dueDate = new Date(2026, 10, 19, 23, 59, 59, 999);
    prisma.assignedChore.findFirst
      .mockResolvedValueOnce(template)
      .mockResolvedValueOnce(template)
      .mockResolvedValueOnce(null);
    prisma.assignedChore.create.mockResolvedValueOnce(record);
    await service.reviewChore('p1', 'f1', 'template', {
      status: 'APPROVED',
      confirmCompletion: true,
      targetDate: '2026-11-19',
    });
    expect(prisma.assignedChore.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        baseChoreId: 'template',
        kidId: 'k1',
        dueDate: record.dueDate,
      }),
    });
    expect(prisma.transaction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        referenceId: 'instance',
        userId: 'k1',
        amount: 5,
      }),
    });
    expect(events.emitToFamily).toHaveBeenCalledWith(
      'f1',
      'chore_reviewed',
      expect.objectContaining({ choreId: 'instance' }),
    );
  });

  it('requires a supported AI type and proof when creating a chore', async () => {
    await expect(
      service.createChore('p1', 'f1', {
        aiReview: true,
        requireProof: false,
      } as any),
    ).rejects.toThrow('AI_REVIEW_REQUIRES_PROOF_AND_SUPPORTED_TYPE');
  });

  describe('two-tier attempt lifecycle', () => {
    const fail = {
      isApproved: false,
      confidence: 0.95,
      detectedLabel: 'bed_unmade',
      message: 'AI_NOT_COMPLETED',
      modelVersion: 'findkids-vision-v2',
      route: 'VLM',
      feedback: 'Con trải chăn phẳng nhé.',
    };
    const pass = {
      ...fail,
      detectedLabel: 'bed_made',
      message: 'AI_APPROVED',
      isApproved: true,
    };
    const submit = (id: string, manual = false) =>
      service.submitChore('k1', 'f1', 'c1', {
        proofImageUrl: proof.proofImageUrl + id,
        submissionId: id,
        requestParentReview: manual,
      });
    beforeEach(() => {
      ai.twoTierEnabled = true;
      ai.analyzeChoreImage.mockResolvedValue(fail);
    });

    it('counts distinct verdicts only and notifies the parent on the third rejection', async () => {
      expect(await submit('a')).toMatchObject({
        status: 'PENDING',
        aiAttemptCount: 1,
      });
      expect(await submit('a')).toMatchObject({ aiAttemptCount: 1 });
      expect(await submit('b')).toMatchObject({
        status: 'PENDING',
        aiAttemptCount: 2,
      });
      expect(notifications.queuePush).not.toHaveBeenCalled();
      expect(emitter.emit).not.toHaveBeenCalled();
      expect(await submit('c')).toMatchObject({
        status: 'WAITING_APPROVAL',
        aiAttemptCount: 3,
        aiFeedback: fail.feedback,
      });
      await submit('c');
      await expect(submit('d')).rejects.toThrow(BadRequestException);
      expect(ai.analyzeChoreImage).toHaveBeenCalledTimes(3);
      expect(prisma.choreReviewNotice.create).toHaveBeenCalledTimes(1);
      expect(notifications.queuePush).toHaveBeenCalledTimes(1);
      expect(notifications.queuePush).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'p1' }),
        expect.any(String),
      );
      expect(prisma.transaction.create).not.toHaveBeenCalled();
    });
    it('retains attempts when a child leaves and reopens the same task before uploading a new photo', async () => {
      await submit('first-photo');
      prisma.assignedChore.findMany.mockImplementation(async () => [
        { ...record },
      ]);
      // Reopening the app does not carry any request/session state from the first submission.
      const reopened = new ChoreService(
        prisma as unknown as PrismaService,
        ai as unknown as AiService,
        events as unknown as EventsGateway,
        notifications as unknown as NotificationService,
        emitter as unknown as EventEmitter2,
      );
      const [task] = await reopened.getKidChores('f1', 'k1');
      expect(task).toMatchObject({ id: 'c1', aiAttemptCount: 1 });
      const nextPhoto = {
        proofImageUrl: 'https://cdn.example.com/new-photo.jpg',
        submissionId: 'second-photo',
      };
      expect(
        await reopened.submitChore('k1', 'f1', task.id, nextPhoto),
      ).toMatchObject({ id: task.id, aiAttemptCount: 2, status: 'PENDING' });
      expect((await reopened.getKidChores('f1', 'k1'))[0].aiAttemptCount).toBe(
        2,
      );
      // A transport retry of that exact submission must not spend the last attempt.
      expect(
        await reopened.submitChore('k1', 'f1', task.id, nextPhoto),
      ).toMatchObject({ aiAttemptCount: 2 });
      expect(await submit('third-photo')).toMatchObject({
        aiAttemptCount: 3,
        status: 'WAITING_APPROVAL',
      });
      expect(ai.analyzeChoreImage).toHaveBeenCalledTimes(3);
    });

    it('awards once for a third-attempt VLM approval', async () => {
      await submit('a');
      await submit('b');
      ai.analyzeChoreImage.mockResolvedValue(pass);
      await Promise.allSettled([submit('c'), submit('c')]);
      expect(await submit('c')).toMatchObject({
        status: 'APPROVED',
        reviewSource: 'AI',
        aiAttemptCount: 3,
      });
      expect(prisma.transaction.create).toHaveBeenCalledTimes(1);
      expect(prisma.choreReviewNotice.create).not.toHaveBeenCalled();
    });
    it.each([
      ['MAKE_BED', 'bed'],
      ['CLEAN_DESK', 'dining table'],
      ['WASH_DISHES', 'bowl'],
      ['WASH_DISHES', 'cup'],
      ['WASH_DISHES', 'sink'],
    ])(
      'accepts Gemini approval after COCO detects %s / %s',
      async (type, label) => {
        record.aiChoreType = type;
        const enabled = jest
          .spyOn(ai, 'isTwoTierTypeEnabled')
          .mockReturnValue(true);
        try {
          ai.analyzeChoreImage.mockResolvedValue({
            ...pass,
            detectedLabel: label,
          });
          expect(await submit('c')).toMatchObject({
            status: 'APPROVED',
            reviewSource: 'AI',
          });
        } finally {
          enabled.mockRestore();
        }
      },
    );
    it.each([
      ['MAKE_BED', 'bed_made'],
      ['CLEAN_DESK', 'tidy_desk'],
      ['WASH_DISHES', 'washed_dishes'],
    ])(
      'accepts a configured %s VLM verdict only for its positive trained label',
      async (type, label) => {
        record.aiChoreType = type;
        const enabled = jest
          .spyOn(ai, 'isTwoTierTypeEnabled')
          .mockReturnValue(true);
        try {
          ai.analyzeChoreImage.mockResolvedValue({
            ...pass,
            detectedLabel: 'person',
          });
          expect(await submit('a')).toMatchObject({
            aiRoute: 'UNAVAILABLE',
            aiAttemptCount: 0,
          });
          ai.analyzeChoreImage.mockResolvedValue({
            ...pass,
            detectedLabel: label,
          });
          expect(await submit('a')).toMatchObject({
            status: 'APPROVED',
            reviewSource: 'AI',
          });
          expect(ai.analyzeChoreImage).toHaveBeenCalledWith(
            proof.proofImageUrl + 'a',
            type,
            'a',
          );
        } finally {
          enabled.mockRestore();
        }
      },
    );
    it.each([
      { ...pass, route: 'CONFLICT' },
      { ...pass, confidence: 0.3 },
      { ...pass, detectedLabel: 'person' },
      { ...pass, detectedLabel: 'bed_unmade' },
      { ...pass, message: 'AI_BUSY' },
      good,
    ])(
      'does not spend a turn on unavailable, untrusted or uncertain results %#',
      async (result) => {
        ai.analyzeChoreImage.mockResolvedValue(result);
        expect(await submit('a')).toMatchObject({
          aiRoute: 'UNAVAILABLE',
          aiAttemptCount: 0,
        });
        expect(prisma.assignedChore.updateMany).not.toHaveBeenCalled();
        expect(await submit('a', true)).toMatchObject({
          status: 'WAITING_APPROVAL',
          aiAttemptCount: 0,
        });
      },
    );
    it('recovers pending push intent with the same BullMQ job key', async () => {
      notifications.queuePush.mockRejectedValueOnce(new Error('Redis offline'));
      const result = await submit('a', true);
      expect(prisma.choreReviewNotice.deleteMany).not.toHaveBeenCalled();
      const id = notifications.queuePush.mock.calls[0][1];
      prisma.choreReviewNotice.findMany.mockResolvedValue([
        { id, chore: result },
      ]);
      await service.retryReviewNotices();
      expect(notifications.queuePush.mock.calls[1][1]).toBe(id);
      expect(prisma.choreReviewNotice.deleteMany).toHaveBeenCalledWith({
        where: { id },
      });
    });
    it.each(['CLEAN_ROOM', 'CLEAN_DESK'])(
      'routes unsupported or disabled type %s to parent without inference',
      async (type) => {
        record.aiChoreType = type;
        expect(await submit('a')).toMatchObject({
          status: 'WAITING_APPROVAL',
          aiAttemptCount: 0,
        });
        expect(ai.analyzeChoreImage).not.toHaveBeenCalled();
      },
    );
  });
});
