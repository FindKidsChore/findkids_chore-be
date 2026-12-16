import { ProfileDeletionCleanupService } from './profile-deletion-cleanup.service';
import { ChatThreadGuard } from '../chat/chat-thread.guard';
import { EventsGateway } from '../events/events.gateway';

describe('Profile deletion lifecycle', () => {
  function setup(createdAt = new Date(Date.now() - 20 * 60000)) {
    const prisma: any = {
      profileDeletion: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    const redis: any = {
      keys: jest.fn().mockResolvedValue([]),
      del: jest.fn(),
      get: jest.fn().mockResolvedValue(null),
    };
    const events: any = {
      revokeProfile: jest.fn(),
      emitToFamily: jest.fn().mockResolvedValue(true),
    };
    const chat: any = {
      deletionThreadIds: jest.fn().mockResolvedValue([]),
      purgeDeletedProfile: jest.fn(),
    };
    const service = new ProfileDeletionCleanupService(
      prisma,
      redis,
      events,
      chat,
      { get: jest.fn() } as never,
    );
    const media = jest
      .spyOn(service, 'purgeMedia')
      .mockResolvedValue({ review: false });
    const row: any = {
      id: 'deletion',
      userId: 'kid',
      familyId: 'family',
      attempts: 1,
      createdAt,
      steps: {},
      manifest: { calls: [], choreIds: [], media: [] },
    };
    return { prisma, redis, events, chat, service, media, row };
  }

  it('revokes access immediately but defers final external sweep until uploads expire', async () => {
    const f = setup(new Date());
    await f.service.process(f.row);
    expect(f.events.revokeProfile).toHaveBeenCalledWith('kid');
    expect(f.redis.del).toHaveBeenCalledWith(
      expect.arrayContaining([
        'jwt:public_key:kid',
        'presence:user:kid:sockets',
      ]),
    );
    expect(f.chat.purgeDeletedProfile).not.toHaveBeenCalled();
    expect(f.media).not.toHaveBeenCalled();
    expect(f.prisma.profileDeletion.updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'RETRY',
          nextAttemptAt: new Date(+f.row.createdAt + 16 * 60000),
        }),
      }),
    );
  });

  it('retains completed checkpoints when a later step fails, and retries without revoking twice', async () => {
    const f = setup();
    f.chat.purgeDeletedProfile.mockRejectedValueOnce(
      new Error('Dynamo unavailable'),
    );
    await f.service.process(f.row);
    const failed =
      f.prisma.profileDeletion.updateMany.mock.calls.at(-1)[0].data;
    expect(failed.status).toBe('RETRY');
    expect(failed.lastError).toBe('CHAT_FAILED');
    expect(failed.steps.sessions).toBe('COMPLETED');
    expect(f.media).not.toHaveBeenCalled();
    await f.service.process({ ...f.row, attempts: 2, steps: failed.steps });
    expect(f.events.revokeProfile).toHaveBeenCalledTimes(1);
    expect(f.media).toHaveBeenCalledTimes(1);
    expect(f.prisma.profileDeletion.updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'COMPLETED', manifest: {} }),
      }),
    );
  });

  it('exposes exhausted retries and ownership review without falsely reporting complete', async () => {
    const f = setup();
    f.row.attempts = 10;
    f.redis.keys.mockRejectedValueOnce(new Error('Redis unavailable'));
    await f.service.process(f.row);
    expect(
      f.prisma.profileDeletion.updateMany.mock.calls.at(-1)[0].data.status,
    ).toBe('FAILED');
    f.media.mockResolvedValue({ review: true });
    await f.service.process({ ...f.row, attempts: 1 });
    expect(
      f.prisma.profileDeletion.updateMany.mock.calls.at(-1)[0].data,
    ).toMatchObject({ status: 'REVIEW_REQUIRED', completedAt: null });
  });

  it('restricts chat to the current family; deleted peers allow historical reads only', async () => {
    const prisma: any = {
      user: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ id: 'kid', familyId: 'family', role: 'KID' }),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      profileDeletion: {
        findFirst: jest.fn().mockResolvedValue({ id: 'deleted' }),
      },
    };
    const guard = new ChatThreadGuard(prisma);
    const req: any = {
      user: { id: 'kid' },
      method: 'GET',
      params: { threadId: 'kid_old' },
      url: '/messages',
    };
    const ctx: any = { switchToHttp: () => ({ getRequest: () => req }) };
    expect(await guard.canActivate(ctx)).toBe(true);
    req.method = 'POST';
    await expect(guard.canActivate(ctx)).rejects.toThrow();
    req.params.threadId = 'FAMILY_other';
    await expect(guard.canActivate(ctx)).rejects.toThrow();
    req.params.threadId = 'other_old';
    await expect(guard.canActivate(ctx)).rejects.toThrow();
    req.params.threadId = 'FAMILY_family';
    expect(await guard.canActivate(ctx)).toBe(true);
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(guard.canActivate(ctx)).rejects.toThrow();
  });

  it('rejects socket handshake for a deleted user even while a Redis key remains', async () => {
    const jwt: any = {
      decode: () => ({ sub: 'kid' }),
      verify: () => ({ sub: 'kid', familyId: 'old' }),
    };
    const prisma: any = {
      user: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    const redis: any = { get: jest.fn().mockResolvedValue('key') };
    const gateway = new EventsGateway(
      jwt,
      prisma,
      {} as never,
      redis,
      {} as never,
    );
    const client: any = {
      handshake: { auth: { token: 'fixture' } },
      data: {},
      join: jest.fn(),
      disconnect: jest.fn(),
    };
    await gateway.handleConnection(client);
    expect(client.disconnect).toHaveBeenCalled();
    expect(client.join).not.toHaveBeenCalled();
  });

  it('does not broadcast family updates to IDs that no longer belong to the family', async () => {
    const prisma: any = {
      user: { findMany: jest.fn().mockResolvedValue([{ id: 'remaining' }]) },
    };
    const gateway = new EventsGateway(
      {} as never,
      prisma,
      {} as never,
      {} as never,
      {} as never,
    );
    const emit = jest.fn();
    const to = jest.fn().mockReturnValue({ emit });
    gateway.server = { to } as never;
    expect(await gateway.emitToFamily('family', 'chore_updated', {})).toBe(
      true,
    );
    expect(to).toHaveBeenCalledWith(['USER#remaining']);
    prisma.user.findMany.mockRejectedValue(new Error('DB unavailable'));
    expect(await gateway.emitToFamily('family', 'chore_updated', {})).toBe(
      false,
    );
    expect(emit).toHaveBeenCalledTimes(1);
  });
});
