import type { Socket } from 'socket.io';

import { EventsGateway } from './events.gateway';

describe('EventsGateway call signaling', () => {
  const redisValues = new Map<string, string>();
  const roomEmit = jest.fn();
  const to = jest.fn(() => ({ emit: roomEmit }));
  const prisma = {
    user: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
    },
    callLog: {
      create: jest.fn().mockResolvedValue({}),
      update: jest.fn().mockResolvedValue({}),
    },
  };
  const redis = {
    get: jest.fn((key: string) =>
      Promise.resolve(redisValues.get(key) ?? null),
    ),
    setEx: jest.fn((key: string, _seconds: number, value: string) => {
      redisValues.set(key, value);
      return Promise.resolve('OK');
    }),
    setIfAbsent: jest.fn((key: string, _seconds: number, value: string) => {
      if (redisValues.has(key)) return Promise.resolve(false);
      redisValues.set(key, value);
      return Promise.resolve(true);
    }),
    del: jest.fn((keys: string | string[]) => {
      const targets = Array.isArray(keys) ? keys : [keys];
      targets.forEach((key) => redisValues.delete(key));
      return Promise.resolve(targets.length);
    }),
  };
  const gateway = new EventsGateway(
    {} as never,
    prisma as never,
    {} as never,
    redis as never,
    { queuePush: jest.fn().mockResolvedValue(undefined) } as never,
  );

  const createSocket = (userId: string) =>
    ({
      data: { user: { sub: userId, familyId: 'family-1' } },
      emit: jest.fn(),
    }) as unknown as Socket;

  beforeEach(() => {
    jest.clearAllMocks();
    redisValues.clear();
    gateway.server = { to } as never;
    prisma.user.findMany.mockResolvedValue([{ id: 'kid-1' }]);
    prisma.user.findUnique.mockResolvedValue({
      name: 'Bố An',
      avatarUrl: null,
    });
  });

  it('emits a trusted incoming call and stores its Redis lifecycle', async () => {
    const callerSocket = createSocket('parent-1');
    const payload = {
      callId: 'call-12345678',
      threadId: 'FAMILY_family-1',
      roomName: 'FAMILY_family-1',
      callType: 'VIDEO' as const,
    };

    await gateway.handleCallInitiate(payload, callerSocket);

    expect(prisma.user.findMany).toHaveBeenCalledWith({
      where: { familyId: 'family-1', id: { not: 'parent-1' } },
      select: { id: true },
    });
    expect(to).toHaveBeenCalledWith('USER#kid-1');
    expect(roomEmit).toHaveBeenCalledWith(
      'call_incoming',
      expect.objectContaining({
        callerId: 'parent-1',
        callerName: 'Bố An',
        status: 'RINGING',
      }),
    );
    expect(redisValues.has('call:session:call-12345678')).toBe(true);
    expect(redisValues.get('call:active:user:kid-1')).toBe('call-12345678');
  });

  it('rejects a cross-family thread before emitting to recipients', async () => {
    const callerSocket = createSocket('parent-1');

    await gateway.handleCallInitiate(
      {
        callId: 'call-12345678',
        threadId: 'FAMILY_another-family',
        roomName: 'FAMILY_another-family',
        callType: 'AUDIO',
      },
      callerSocket,
    );

    expect(callerSocket.emit).toHaveBeenCalledWith(
      'call_error',
      expect.objectContaining({ callId: 'call-12345678' }),
    );
    expect(roomEmit).not.toHaveBeenCalled();
  });

  it('connects the first valid recipient and releases unanswered users', async () => {
    prisma.user.findMany.mockResolvedValue([{ id: 'kid-1' }, { id: 'kid-2' }]);
    const callerSocket = createSocket('parent-1');
    const receiverSocket = createSocket('kid-1');
    const payload = {
      callId: 'call-12345678',
      threadId: 'FAMILY_family-1',
      roomName: 'FAMILY_family-1',
      callType: 'VIDEO' as const,
    };
    await gateway.handleCallInitiate(payload, callerSocket);
    roomEmit.mockClear();

    await gateway.handleCallAccept({ callId: payload.callId }, receiverSocket);

    const storedCall = JSON.parse(
      redisValues.get(`call:session:${payload.callId}`) || '{}',
    ) as { status?: string; targetUserIds?: string[] };
    expect(storedCall.status).toBe('CONNECTED');
    expect(storedCall.targetUserIds).toEqual(['kid-1']);
    expect(redisValues.has('call:active:user:kid-2')).toBe(false);
    expect(roomEmit).toHaveBeenCalledWith(
      'call_accepted',
      expect.objectContaining({ acceptedBy: 'kid-1' }),
    );
  });

  it('atomically allows only one recipient to accept a group call', async () => {
    prisma.user.findMany.mockResolvedValue([{ id: 'kid-1' }, { id: 'kid-2' }]);
    const callerSocket = createSocket('parent-1');
    const firstReceiver = createSocket('kid-1');
    const secondReceiver = createSocket('kid-2');
    const payload = {
      callId: 'call-race-12345678',
      threadId: 'FAMILY_family-1',
      roomName: 'FAMILY_family-1',
      callType: 'VIDEO' as const,
    };
    await gateway.handleCallInitiate(payload, callerSocket);
    roomEmit.mockClear();

    await Promise.all([
      gateway.handleCallAccept({ callId: payload.callId }, firstReceiver),
      gateway.handleCallAccept({ callId: payload.callId }, secondReceiver),
    ]);

    const acceptedEvents = roomEmit.mock.calls.filter(
      ([event]) => event === 'call_accepted',
    );
    expect(acceptedEvents).toHaveLength(2);
    expect(
      [firstReceiver, secondReceiver].filter((socket) =>
        (socket.emit as jest.Mock).mock.calls.some(
          ([event]) => event === 'call_cancelled',
        ),
      ),
    ).toHaveLength(1);
  });

  it('finishes a group call when recipients reject concurrently', async () => {
    prisma.user.findMany.mockResolvedValue([{ id: 'kid-1' }, { id: 'kid-2' }]);
    const callerSocket = createSocket('parent-1');
    const payload = {
      callId: 'call-reject-12345678',
      threadId: 'FAMILY_family-1',
      roomName: 'FAMILY_family-1',
      callType: 'AUDIO' as const,
    };
    await gateway.handleCallInitiate(payload, callerSocket);
    roomEmit.mockClear();

    await Promise.all([
      gateway.handleCallReject(payload, createSocket('kid-1')),
      gateway.handleCallReject(payload, createSocket('kid-2')),
    ]);

    expect(redisValues.has(`call:session:${payload.callId}`)).toBe(false);
    expect(roomEmit).toHaveBeenCalledWith(
      'call_rejected',
      expect.objectContaining({ callId: payload.callId, isFinal: true }),
    );
  });

  it('refreshes a connected call with an authenticated heartbeat', async () => {
    const callerSocket = createSocket('parent-1');
    const receiverSocket = createSocket('kid-1');
    const payload = {
      callId: 'call-heartbeat-12345678',
      threadId: 'FAMILY_family-1',
      roomName: 'FAMILY_family-1',
      callType: 'AUDIO' as const,
    };
    await gateway.handleCallInitiate(payload, callerSocket);
    await gateway.handleCallAccept({ callId: payload.callId }, receiverSocket);

    await gateway.handleCallHeartbeat({ callId: payload.callId }, callerSocket);

    expect(callerSocket.emit).toHaveBeenCalledWith(
      'call_heartbeat_ack',
      expect.objectContaining({ callId: payload.callId }),
    );
    expect(redis.setEx).toHaveBeenCalledWith(
      'call:active:user:parent-1',
      90,
      payload.callId,
    );
  });
});
