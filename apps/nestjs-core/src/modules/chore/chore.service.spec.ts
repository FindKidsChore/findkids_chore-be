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
    assignedChore: { findFirst: jest.fn(), updateMany: jest.fn(), findUniqueOrThrow: jest.fn() },
    user: { findUnique: jest.fn(), update: jest.fn(), findFirst: jest.fn() },
    transaction: { create: jest.fn() },
    $transaction: jest.fn(),
  };
  const ai = { analyzeChoreImage: jest.fn(), approvalThreshold: .8 };
  const events = { emitToFamily: jest.fn() };
  const notifications = { queuePush: jest.fn() };
  const emitter = { emit: jest.fn() };
  const good = { isApproved: true, confidence: .95, message: 'AI_APPROVED',
    detectedLabel: 'bed_made', modelVersion: 'findkids-chore-v1' };
  const proof = { proofImageUrl: 'https://cdn.example.com/proof.jpg' };

  beforeEach(() => {
    jest.resetAllMocks();
    record = { id: 'c1', familyId: 'f1', kidId: 'k1', parentId: 'p1', title: 'Custom title',
      status: 'PENDING', requireProof: true, aiReview: true, aiChoreType: 'MAKE_BED',
      starsReward: 5, updatedAt: new Date('2026-11-19'), repeatSchedule: null };
    prisma.assignedChore.findFirst.mockImplementation(async () => ({ ...record }));
    prisma.assignedChore.findUniqueOrThrow.mockImplementation(async () => ({ ...record }));
    prisma.assignedChore.updateMany.mockImplementation(async ({ where, data }) => {
      if (record.status !== where.status || record.updatedAt.getTime() !== where.updatedAt.getTime())
        return { count: 0 };
      Object.assign(record, data, { updatedAt: new Date(record.updatedAt.getTime() + 1) });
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
});
