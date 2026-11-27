import { ChoreService } from './chore.service';
import { AiService } from '../ai/ai.service';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { EventsGateway } from '../events/events.gateway';
import { NotificationService } from '../notifications/notification.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';

describe('Chore AI review and atomic award', () => {
  let service: ChoreService;
  let record: any;
  const prisma = {
    assignedChore: { findMany: jest.fn(), findFirst: jest.fn(), updateMany: jest.fn(), findUniqueOrThrow: jest.fn() },
    user: { findUnique: jest.fn(), update: jest.fn(), findFirst: jest.fn() },
    transaction: { create: jest.fn() },
    choreReviewNotice: { create: jest.fn(), deleteMany: jest.fn(), findMany: jest.fn() },
    $transaction: jest.fn(),
  };
  const ai = { analyzeChoreImage: jest.fn(), approvalThreshold: .8, twoTierEnabled: false,
    isTwoTierTypeEnabled: (type: string) => type === 'MAKE_BED' };
  const events = { emitToFamily: jest.fn() };
  const notifications = { queuePush: jest.fn() };
  const emitter = { emit: jest.fn() };
  const good = { isApproved: true, confidence: .95, message: 'AI_APPROVED',
    detectedLabel: 'bed_made', modelVersion: 'findkids-chore-v1' };
  const proof = { proofImageUrl: 'https://cdn.example.com/proof.jpg' };

  beforeEach(() => {
    jest.resetAllMocks();
    ai.twoTierEnabled = false;
    prisma.assignedChore.findMany.mockResolvedValue([]);
    record = { id: 'c1', familyId: 'f1', kidId: 'k1', parentId: 'p1', title: 'Custom title',
      status: 'PENDING', requireProof: true, aiReview: true, aiChoreType: 'MAKE_BED',
      starsReward: 5, aiAttemptCount: 0, aiSubmissionIds: [], updatedAt: new Date('2026-11-19'), repeatSchedule: null };
    prisma.assignedChore.findFirst.mockImplementation(async () => ({ ...record }));
    prisma.assignedChore.findUniqueOrThrow.mockImplementation(async () => ({ ...record }));
    prisma.assignedChore.updateMany.mockImplementation(async ({ where, data }) => {
      if (record.status !== where.status || record.updatedAt.getTime() !== where.updatedAt.getTime())
        return { count: 0 };
      const ids = data.aiSubmissionIds ? [...record.aiSubmissionIds, data.aiSubmissionIds.push] : record.aiSubmissionIds;
      Object.assign(record, data, { aiSubmissionIds: ids, updatedAt: new Date(record.updatedAt.getTime() + 1) });
      return { count: 1 };
    });
    prisma.user.findUnique.mockResolvedValue({ name: 'Kid' });
    prisma.user.findFirst.mockResolvedValue({ id: 'p1' });
    prisma.$transaction.mockImplementation(async (fn) => fn(prisma));
    ai.analyzeChoreImage.mockResolvedValue(good);
    service = new ChoreService(prisma as unknown as PrismaService, ai as unknown as AiService,
      events as unknown as EventsGateway, notifications as unknown as NotificationService,
      emitter as unknown as EventEmitter2);
  });

  it('preserves family/kid scope and local-day boundaries, templates and pending reviews', async () => {
    const from = '2026-11-19T17:00:00.000Z', to = '2026-11-20T17:00:00.000Z';
    await service.getKidChores('family', 'kid', from, to);
    expect(prisma.assignedChore.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ familyId: 'family', kidId: 'kid', OR: expect.arrayContaining([
        { dueDate: { gte: new Date(from), lt: new Date(to) } },
        expect.objectContaining({ baseChoreId: null, repeatSchedule: expect.anything() }),
        expect.objectContaining({ status: { in: ['WAITING_APPROVAL', 'REJECTED'] } }),
      ]) }),
    }));
    await expect(service.getKidChores('family', 'kid', from, '2027-01-01T00:00:00Z')).rejects.toThrow();
    await expect(service.getFamilyChores('family', undefined, from)).rejects.toThrow();
  });

  it('approves the stable type and saves evidence with a single award', async () => {
    const result = await service.submitChore('k1', 'f1', 'c1', proof);
    expect(ai.analyzeChoreImage).toHaveBeenCalledWith(proof.proofImageUrl, 'MAKE_BED');
    expect(result).toMatchObject({ status: 'APPROVED', reviewSource: 'AI', aiConfidence: .95,
      aiDetectedLabel: 'bed_made', aiModelVersion: 'findkids-chore-v1' });
    expect(prisma.user.update).toHaveBeenCalledTimes(1);
    expect(prisma.transaction.create).toHaveBeenCalledWith({ data: expect.objectContaining({ amount: 5, referenceId: 'c1' }) });
  });

  it.each([
    { ...good, isApproved: false, confidence: .99, message: 'AI_NOT_COMPLETED' },
    { ...good, confidence: .79 }, { ...good, confidence: 90 }, { ...good, confidence: NaN },
    { ...good, detectedLabel: 'washed_dishes' }, { ...good, modelVersion: '' },
    { ...good, message: 'AI_CONFLICTING_EVIDENCE' },
  ])('requires parent review for unsafe AI result %#', async response => {
    ai.analyzeChoreImage.mockResolvedValue(response);
    const result = await service.submitChore('k1', 'f1', 'c1', proof);
    expect(result.status).toBe('WAITING_APPROVAL');
    expect(result.reviewSource).toBeNull();
    expect(prisma.transaction.create).not.toHaveBeenCalled();
  });

  it('accepts the exact approval threshold', async () => {
    ai.analyzeChoreImage.mockResolvedValue({ ...good, confidence: .8 });
    expect((await service.submitChore('k1', 'f1', 'c1', proof)).status).toBe('APPROVED');
  });

  it('falls back on transport errors', async () => {
    ai.analyzeChoreImage.mockRejectedValue(new Error('offline'));
    expect((await service.submitChore('k1', 'f1', 'c1', proof)).status).toBe('WAITING_APPROVAL');
  });

  it('keeps legacy unmapped chores and no-proof chores manual', async () => {
    record.aiChoreType = null;
    expect((await service.submitChore('k1', 'f1', 'c1', proof)).status).toBe('WAITING_APPROVAL');
    expect(ai.analyzeChoreImage).not.toHaveBeenCalled();
  });

  it('does not award twice for simultaneous submissions', async () => {
    const results = await Promise.allSettled([
      service.submitChore('k1', 'f1', 'c1', proof),
      service.submitChore('k1', 'f1', 'c1', proof),
    ]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(prisma.user.update).toHaveBeenCalledTimes(1);
    expect(prisma.transaction.create).toHaveBeenCalledTimes(1);
  });

  it('does not approve stale evidence after an edit while AI is running', async () => {
    ai.analyzeChoreImage.mockImplementation(async () => {
      record.updatedAt = new Date(record.updatedAt.getTime() + 1);
      return good;
    });
    await expect(service.submitChore('k1', 'f1', 'c1', proof)).rejects.toThrow(ConflictException);
    expect(prisma.transaction.create).not.toHaveBeenCalled();
    expect(events.emitToFamily).not.toHaveBeenCalled();
  });

  it('rolls back by propagating DB failure without switching to manual review', async () => {
    prisma.transaction.create.mockRejectedValue(new Error('DB failure'));
    await expect(service.submitChore('k1', 'f1', 'c1', proof)).rejects.toThrow('DB failure');
    expect(prisma.assignedChore.updateMany).toHaveBeenCalledTimes(1);
    expect(emitter.emit).not.toHaveBeenCalled();
  });

  it('rejects missing proof and foreign chore', async () => {
    await expect(service.submitChore('k1', 'f1', 'c1', {})).rejects.toThrow(BadRequestException);
    prisma.assignedChore.findFirst.mockResolvedValue(null);
    await expect(service.submitChore('k1', 'f1', 'c1', proof)).rejects.toThrow(NotFoundException);
    expect(prisma.assignedChore.findFirst).toHaveBeenCalledWith({ where: { id: 'c1', familyId: 'f1', kidId: 'k1' } });
  });

  it('retains parent source for manual approval and prevents concurrent rejection', async () => {
    record.status = 'WAITING_APPROVAL';
    const result = await service.reviewChore('p1', 'f1', 'c1', { status: 'APPROVED' });
    expect(result.reviewSource).toBe('PARENT');
    await expect(service.reviewChore('p1', 'f1', 'c1', { status: 'REJECTED' })).rejects.toThrow(BadRequestException);
    expect(record.status).toBe('APPROVED');
  });

  it('requires a supported AI type and proof when creating a chore', async () => {
    await expect(service.createChore('p1', 'f1', { aiReview: true, requireProof: false } as any))
      .rejects.toThrow('AI_REVIEW_REQUIRES_PROOF_AND_SUPPORTED_TYPE');
  });

  describe('two-tier attempt lifecycle', () => {
    const fail = { isApproved: false, confidence: 0, detectedLabel: '', message: 'AI_NOT_COMPLETED',
      modelVersion: 'findkids-vision-v2', route: 'FAST_REJECT', feedback: 'Chụp rõ toàn bộ giường nhé.' };
    const pass = { ...fail, route: 'VLM', confidence: .95, detectedLabel: 'bed', message: 'AI_APPROVED', isApproved: true };
    const submit = (id: string, manual = false) => service.submitChore('k1', 'f1', 'c1',
      { proofImageUrl: proof.proofImageUrl + id, submissionId: id, requestParentReview: manual });
    beforeEach(() => { ai.twoTierEnabled = true; ai.analyzeChoreImage.mockResolvedValue(fail); });

    it('counts distinct verdicts only and notifies the parent on the third rejection', async () => {
      expect(await submit('a')).toMatchObject({ status: 'PENDING', aiAttemptCount: 1 });
      expect(await submit('a')).toMatchObject({ aiAttemptCount: 1 });
      expect(await submit('b')).toMatchObject({ status: 'PENDING', aiAttemptCount: 2 });
      expect(notifications.queuePush).not.toHaveBeenCalled();
      expect(emitter.emit).not.toHaveBeenCalled();
      expect(await submit('c')).toMatchObject({ status: 'WAITING_APPROVAL', aiAttemptCount: 3, aiFeedback: fail.feedback });
      await submit('c');
      await expect(submit('d')).rejects.toThrow(BadRequestException);
      expect(ai.analyzeChoreImage).toHaveBeenCalledTimes(3);
      expect(prisma.choreReviewNotice.create).toHaveBeenCalledTimes(1);
      expect(notifications.queuePush).toHaveBeenCalledTimes(1);
      expect(notifications.queuePush).toHaveBeenCalledWith(expect.objectContaining({ userId: 'p1' }), expect.any(String));
      expect(prisma.transaction.create).not.toHaveBeenCalled();
    });
    it('awards once for a third-attempt VLM approval', async () => {
      await submit('a'); await submit('b');
      ai.analyzeChoreImage.mockResolvedValue(pass);
      await Promise.allSettled([submit('c'), submit('c')]);
      expect(await submit('c')).toMatchObject({ status: 'APPROVED', reviewSource: 'AI', aiAttemptCount: 3 });
      expect(prisma.transaction.create).toHaveBeenCalledTimes(1);
      expect(prisma.choreReviewNotice.create).not.toHaveBeenCalled();
    });
    it.each([{ ...pass, route: 'FAST_APPROVE' }, { ...pass, confidence: .3 },
      { ...pass, detectedLabel: 'person' }, { ...pass, message: 'AI_BUSY' }, good])(
      'does not spend a turn on unavailable, untrusted or uncertain results %#', async result => {
        ai.analyzeChoreImage.mockResolvedValue(result);
        expect(await submit('a')).toMatchObject({ aiRoute: 'UNAVAILABLE', aiAttemptCount: 0 });
        expect(prisma.assignedChore.updateMany).not.toHaveBeenCalled();
        expect(await submit('a', true)).toMatchObject({ status: 'WAITING_APPROVAL', aiAttemptCount: 0 });
      });
    it('recovers pending push intent with the same BullMQ job key', async () => {
      notifications.queuePush.mockRejectedValueOnce(new Error('Redis offline'));
      const result = await submit('a', true);
      expect(prisma.choreReviewNotice.deleteMany).not.toHaveBeenCalled();
      const id = notifications.queuePush.mock.calls[0][1];
      prisma.choreReviewNotice.findMany.mockResolvedValue([{ id, chore: result }]);
      await service.retryReviewNotices();
      expect(notifications.queuePush.mock.calls[1][1]).toBe(id);
      expect(prisma.choreReviewNotice.deleteMany).toHaveBeenCalledWith({ where: { id } });
    });
    it.each(['CLEAN_ROOM','CLEAN_DESK'])('routes unsupported or disabled type %s to parent without inference', async type => {
      record.aiChoreType = type;
      expect(await submit('a')).toMatchObject({ status: 'WAITING_APPROVAL', aiAttemptCount: 0 });
      expect(ai.analyzeChoreImage).not.toHaveBeenCalled();
    });
  });
});
