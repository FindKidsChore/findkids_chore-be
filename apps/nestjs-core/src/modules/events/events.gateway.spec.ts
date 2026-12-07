import type { Socket } from 'socket.io';

import { EventsGateway } from './events.gateway';

describe('EventsGateway call signaling', () => {
  const redisValues = new Map<string, string>();
  const redisSets = new Map<string, Set<string>>();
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
      targets.forEach((key) => redisSets.delete(key));
      return Promise.resolve(targets.length);
    }),
    addSetMember: jest.fn((key: string, member: string) => {
      const members = redisSets.get(key) || new Set<string>();
      const sizeBefore = members.size;
      members.add(member);
      redisSets.set(key, members);
      return Promise.resolve(members.size > sizeBefore);
    }),
    getSetMembers: jest.fn((key: string) =>
      Promise.resolve(Array.from(redisSets.get(key) || [])),
    ),
    removeSetMember: jest.fn((key: string, member: string) => {
      const removed = redisSets.get(key)?.delete(member) ? 1 : 0;
      return Promise.resolve(removed);
    }),
  };
  const notifications = { queuePush: jest.fn().mockResolvedValue(undefined) };
  const gateway = new EventsGateway(
    {} as never,
    prisma as never,
    {} as never,
    redis as never,
    notifications as never,
  );

  it('routes family messages and receipts to the canonical room with thread identity', () => {
    gateway.broadcastNewMessage('FAMILY_f1', { messageId: 'm1' });
    gateway.broadcastMessageRead('FAMILY_f1', 'k1', 'm1');
    expect(to.mock.calls).toEqual([
      [['thread:FAMILY_f1']],
      [['thread:FAMILY_f1']],
    ]);
    expect(roomEmit).toHaveBeenCalledWith('receive_message', {
      threadId: 'FAMILY_f1',
      messageId: 'm1',
    });
  });

  const createSocket = (userId: string) =>
    ({
      data: { user: { sub: userId, familyId: 'family-1' } },
      emit: jest.fn(),
    }) as unknown as Socket;

  beforeEach(() => {
    jest.clearAllMocks();
    redisValues.clear();
    redisSets.clear();
    gateway.server = { to } as never;
    prisma.user.findMany.mockResolvedValue([{ id: 'kid-1' }]);
    prisma.user.findUnique.mockResolvedValue({
      name: 'Bố An',
      avatarUrl: null,
    });
  });

  it('emits a trusted incoming call and stores its Redis lifecycle', async () => {
    prisma.user.findUnique.mockResolvedValueOnce({
      name: 'Tên hồ sơ',
      parentAlias: 'Bố An',
      avatarUrl: null,
    });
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
    const record = JSON.parse(redisValues.get('call:session:call-12345678')!);
    expect(notifications.queuePush).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'kid-1',
        data: expect.objectContaining({
          type: 'INCOMING_CALL',
          createdAt: record.createdAt,
          expiresAtMs: String(new Date(record.createdAt).getTime() + 60_000),
        }),
      }),
    );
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

  it('connects a group recipient while keeping other invitees eligible', async () => {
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
    ) as {
      status?: string;
      targetUserIds?: string[];
      participantUserIds?: string[];
    };
    expect(storedCall.status).toBe('CONNECTED');
    expect(storedCall.targetUserIds).toEqual(['kid-1', 'kid-2']);
    expect(storedCall.participantUserIds).toEqual(['parent-1', 'kid-1']);
    expect(redisValues.has('call:active:user:kid-2')).toBe(true);
    expect(roomEmit).toHaveBeenCalledWith(
      'call_accepted',
      expect.objectContaining({ acceptedBy: 'kid-1' }),
    );
  });

  it('allows multiple recipients to join a group conference', async () => {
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
    expect(acceptedEvents).toHaveLength(6);
    expect(
      [firstReceiver, secondReceiver].filter((socket) =>
        (socket.emit as jest.Mock).mock.calls.some(
          ([event]) => event === 'call_cancelled',
        ),
      ),
    ).toHaveLength(0);
  });

  it('keeps direct calls single-winner across two devices', async () => {
    prisma.user.findFirst.mockResolvedValue({ id: 'kid-1' });
    const callerSocket = createSocket('parent-1');
    const firstDevice = createSocket('kid-1');
    const secondDevice = createSocket('kid-1');
    const payload = {
      callId: 'call-direct-12345678',
      threadId: 'parent-1_kid-1',
      roomName: 'parent-1_kid-1',
      callType: 'AUDIO' as const,
    };
    await gateway.handleCallInitiate(payload, callerSocket);

    await Promise.all([
      gateway.handleCallAccept({ callId: payload.callId }, firstDevice),
      gateway.handleCallAccept({ callId: payload.callId }, secondDevice),
    ]);

    expect(
      [firstDevice, secondDevice].filter((socket) =>
        (socket.emit as jest.Mock).mock.calls.some(
          ([event]) => event === 'call_cancelled',
        ),
      ),
    ).toHaveLength(1);
  });

  it('lets one participant leave without ending a group conference', async () => {
    prisma.user.findMany.mockResolvedValue([{ id: 'kid-1' }, { id: 'kid-2' }]);
    const callerSocket = createSocket('parent-1');
    const firstReceiver = createSocket('kid-1');
    const secondReceiver = createSocket('kid-2');
    const payload = {
      callId: 'call-leave-12345678',
      threadId: 'FAMILY_family-1',
      roomName: 'FAMILY_family-1',
      callType: 'VIDEO' as const,
    };
    await gateway.handleCallInitiate(payload, callerSocket);
    await gateway.handleCallAccept({ callId: payload.callId }, firstReceiver);
    await gateway.handleCallAccept({ callId: payload.callId }, secondReceiver);

    await gateway.handleCallLeave({ callId: payload.callId }, firstReceiver);

    expect(redisValues.has(`call:session:${payload.callId}`)).toBe(true);
    expect(
      Array.from(redisSets.get(`call:participants:${payload.callId}`) || []),
    ).toEqual(['parent-1', 'kid-2']);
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

  const initiateDirect = async (callId = 'call-http-reject-123') => {
    prisma.user.findFirst.mockResolvedValue({ id: 'kid-1' });
    await gateway.handleCallInitiate(
      {
        callId,
        threadId: 'parent-1_kid-1',
        roomName: 'parent-1_kid-1',
        callType: 'AUDIO',
      },
      createSocket('parent-1'),
    );
    roomEmit.mockClear();
    return callId;
  };

  it('rejects through HTTP domain entry without a recipient socket and acknowledges duplicates', async () => {
    const callId = await initiateDirect();
    await expect(
      gateway.rejectCallForUser(callId, { sub: 'kid-1', familyId: 'family-1' }),
    ).resolves.toEqual({ rejected: true });
    expect(roomEmit).toHaveBeenCalledWith(
      'call_rejected',
      expect.objectContaining({ callId, isFinal: true }),
    );
    expect(prisma.callLog.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'REJECTED' }),
      }),
    );
    expect(redisValues.has(`call:session:${callId}`)).toBe(false);
    roomEmit.mockClear();
    await expect(
      gateway.rejectCallForUser(callId, { sub: 'kid-1', familyId: 'family-1' }),
    ).resolves.toEqual({ rejected: false });
    expect(roomEmit).not.toHaveBeenCalled();
  });

  it.each([
    { sub: 'kid-1', familyId: 'other-family' },
    { sub: 'uninvited', familyId: 'family-1' },
    { sub: 'parent-1', familyId: 'family-1' },
  ])(
    'refuses rejection from a different family, uninvited user or caller: %j',
    async (user) => {
      const callId = await initiateDirect();
      await expect(gateway.rejectCallForUser(callId, user)).rejects.toThrow(
        'Bạn không được mời',
      );
      expect(redisValues.has(`call:session:${callId}`)).toBe(true);
      expect(roomEmit).not.toHaveBeenCalled();
    },
  );

  it('does not turn an accepted direct call into a rejected call', async () => {
    const callId = await initiateDirect();
    await gateway.handleCallAccept({ callId }, createSocket('kid-1'));
    roomEmit.mockClear();
    await expect(
      gateway.rejectCallForUser(callId, { sub: 'kid-1', familyId: 'family-1' }),
    ).resolves.toEqual({ rejected: false });
    expect(JSON.parse(redisValues.get(`call:session:${callId}`)!).status).toBe(
      'CONNECTED',
    );
    expect(roomEmit).not.toHaveBeenCalled();
  });

  it('a late retry for the previous call preserves the next call locks', async () => {
    const oldId = await initiateDirect();
    await gateway.rejectCallForUser(oldId, {
      sub: 'kid-1',
      familyId: 'family-1',
    });
    const nextId = await initiateDirect('call-http-next-123');
    await gateway.rejectCallForUser(oldId, {
      sub: 'kid-1',
      familyId: 'family-1',
    });
    expect(redisValues.get('call:active:user:kid-1')).toBe(nextId);
    expect(redisValues.has(`call:session:${nextId}`)).toBe(true);
  });

  it('concurrent HTTP and socket rejection leave a single terminated invitation', async () => {
    const callId = await initiateDirect();
    await Promise.all([
      gateway.rejectCallForUser(callId, { sub: 'kid-1', familyId: 'family-1' }),
      gateway.handleCallReject({ callId }, createSocket('kid-1')),
    ]);
    expect(redisValues.has(`call:session:${callId}`)).toBe(false);
    expect(redisValues.has('call:active:user:kid-1')).toBe(false);
    expect(roomEmit).toHaveBeenCalledWith(
      'call_rejected',
      expect.objectContaining({ callId, isFinal: true }),
    );
  });

  it('a joined group participant cannot reject instead of leaving the conference', async () => {
    const callId = 'call-group-joined-123';
    await gateway.handleCallInitiate(
      {
        callId,
        threadId: 'FAMILY_family-1',
        roomName: 'FAMILY_family-1',
        callType: 'AUDIO',
      },
      createSocket('parent-1'),
    );
    await gateway.handleCallAccept({ callId }, createSocket('kid-1'));
    await expect(
      gateway.rejectCallForUser(callId, { sub: 'kid-1', familyId: 'family-1' }),
    ).resolves.toEqual({ rejected: false });
    expect(redisValues.get('call:active:user:kid-1')).toBe(callId);
    expect(JSON.parse(redisValues.get(`call:session:${callId}`)!).status).toBe(
      'CONNECTED',
    );
  });

  it('repeating a rejected group invitation preserves a subsequent busy lock', async () => {
    prisma.user.findMany.mockResolvedValue([{ id: 'kid-1' }, { id: 'kid-2' }]);
    const callId = 'call-group-retry-123';
    await gateway.handleCallInitiate(
      {
        callId,
        threadId: 'FAMILY_family-1',
        roomName: 'FAMILY_family-1',
        callType: 'AUDIO',
      },
      createSocket('parent-1'),
    );
    const recipient = { sub: 'kid-1', familyId: 'family-1' };
    await gateway.rejectCallForUser(callId, recipient);
    redisValues.set('call:active:user:kid-1', 'subsequent-call');
    roomEmit.mockClear();
    await expect(gateway.rejectCallForUser(callId, recipient)).resolves.toEqual(
      { rejected: true },
    );
    expect(redisValues.get('call:active:user:kid-1')).toBe('subsequent-call');
    expect(roomEmit).not.toHaveBeenCalled();
  });

  it.each(['accept-first', 'reject-first'])(
    'serializes a direct accept/reject race: %s',
    async (order) => {
      const callId = await initiateDirect();
      const accept = () =>
        gateway.handleCallAccept({ callId }, createSocket('kid-1'));
      const reject = () =>
        gateway.rejectCallForUser(callId, {
          sub: 'kid-1',
          familyId: 'family-1',
        });
      await Promise.all(
        order === 'accept-first' ? [accept(), reject()] : [reject(), accept()],
      );
      if (order === 'accept-first') {
        expect(
          JSON.parse(redisValues.get(`call:session:${callId}`)!).status,
        ).toBe('CONNECTED');
        expect(
          roomEmit.mock.calls.some(([event]) => event === 'call_rejected'),
        ).toBe(false);
      } else {
        expect(redisValues.has(`call:session:${callId}`)).toBe(false);
        expect(redisValues.get(`call:accepted:${callId}`)).toBe('REJECTED');
        expect(
          roomEmit.mock.calls.some(([event]) => event === 'call_accepted'),
        ).toBe(false);
      }
    },
  );
});
