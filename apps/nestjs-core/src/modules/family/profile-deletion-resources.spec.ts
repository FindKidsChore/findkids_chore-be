import { ProfileDeletionCleanupService } from './profile-deletion-cleanup.service';
import { ChatService } from '../chat/chat.service';

const mockSend = jest.fn();
const mockRemove = jest.fn().mockResolvedValue(undefined);
const mockDeleteRoom = jest.fn();
jest.mock('@aws-sdk/client-s3', () => ({
  S3Client: jest.fn().mockImplementation(() => ({
    send: (command: unknown) => mockSend(command),
    destroy() {},
  })),
  ListObjectsV2Command: class {
    constructor(public input: unknown) {}
  },
  DeleteObjectCommand: class {
    constructor(public input: unknown) {}
  },
}));
jest.mock('livekit-server-sdk', () => ({
  RoomServiceClient: jest.fn().mockImplementation(() => ({
    removeParticipant: mockRemove,
    deleteRoom: mockDeleteRoom,
  })),
}));

describe('Deleted profile resource ownership', () => {
  it('does not recreate DynamoDB data from delayed system jobs or a deleted sender', async () => {
    const model: any = { create: jest.fn() };
    const prisma: any = {
      family: { findUnique: jest.fn().mockResolvedValue(null) },
      user: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    const chat = new ChatService(
      model,
      {} as never,
      prisma,
      {} as never,
      {} as never,
    );
    await expect(
      chat.sendMessage('SYSTEM', 'FAMILY_removed', 'old recap', 'SYSTEM'),
    ).rejects.toThrow('NOT_FOUND_FAMILY');
    await expect(
      chat.sendMessage('removed', 'FAMILY_removed', 'old message', 'TEXT'),
    ).rejects.toThrow();
    expect(model.create).not.toHaveBeenCalled();
  });
  const config: any = {
    get: (key: string, fallback?: string) =>
      ({
        CLOUD_BUCKET_NAME: 'fixture',
        CLOUD_REGION: 'ap-southeast-1',
        LIVEKIT_URL: 'wss://fixture.test',
        LIVEKIT_API_KEY: 'fixture',
        LIVEKIT_API_SECRET: 'fixture',
      })[key] ?? fallback,
  };
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('removes owned media only, preserving referenced and unrelated objects', async () => {
    const prisma: any = {
      user: {
        count: jest.fn(({ where }) =>
          Promise.resolve(
            where.avatarUrl.contains.endsWith('shared.jpg') ? 1 : 0,
          ),
        ),
      },
      assignedChore: { count: jest.fn().mockResolvedValue(0) },
      shopItem: { count: jest.fn().mockResolvedValue(0) },
    };
    const removed: string[] = [];
    mockSend.mockImplementation(async ({ input }) => {
      if (input.Prefix)
        return {
          Contents:
            input.Prefix === 'avatars/users/kid/'
              ? [
                  { Key: 'avatars/users/kid/shared.jpg' },
                  { Key: 'avatars/users/kid/private.jpg' },
                  { Key: 'avatars/users/kid/chat-attachment.jpg' },
                  { Key: 'achievement/shared.png' },
                ]
              : [],
        };
      removed.push(input.Key);
      return {};
    });
    const service = new ProfileDeletionCleanupService(
      prisma,
      {} as never,
      {} as never,
      {
        mediaReferences: async () => ['/avatars/users/kid/chat-attachment.jpg'],
      } as never,
      config,
    );
    const result = await service.purgeMedia({ userId: 'kid' } as never, {
      calls: [],
      choreIds: [],
      media: ['https://external.test/avatar.jpg'],
    });
    expect(result.review).toBe(false);
    expect(removed).toEqual(['avatars/users/kid/private.jpg']);
    const legacy = await service.purgeMedia({ userId: 'kid' } as never, {
      calls: [],
      choreIds: [],
      media: ['https://fixture.s3.amazonaws.com/legacy-unowned.jpg'],
    });
    expect(legacy.review).toBe(true);
    expect(removed).not.toContain('legacy-unowned.jpg');
  });

  it('revokes an old LiveKit token without ending the remaining group, and retries a Redis signaling race', async () => {
    const record = {
      familyId: 'family',
      roomName: 'FAMILY_family',
      callMode: 'GROUP',
      callerId: 'kid',
      targetUserIds: ['peer'],
      participantUserIds: ['kid', 'peer'],
    };
    const redis: any = {
      get: jest.fn((key) =>
        Promise.resolve(
          key.startsWith('call:active') ? 'call' : JSON.stringify(record),
        ),
      ),
      getClient: () => ({ eval: jest.fn().mockResolvedValue(0) }),
    };
    const service = new ProfileDeletionCleanupService(
      {} as never,
      redis,
      {} as never,
      {} as never,
      config,
    );
    await expect(
      service.purgeCalls(
        { userId: 'kid', familyId: 'family', deleteFamily: false } as never,
        {
          calls: [{ callId: 'call', threadId: 'FAMILY_family' }],
          choreIds: [],
          media: [],
        },
      ),
    ).rejects.toThrow('CALL_CHANGED_RETRY');
    expect(mockRemove).toHaveBeenCalledWith(
      'FAMILY_family',
      'kid',
      expect.objectContaining({ revokeTokenTs: expect.any(BigInt) }),
    );
    expect(mockDeleteRoom).not.toHaveBeenCalled();
  });

  it('keeps shared chat history and cleans personal edges through paginated queries', async () => {
    let data: any[] = [
      { pk: 'USER#kid', sk: 'THREAD#FAMILY_family' },
      { pk: 'USER#kid', sk: 'THREAD#kid_peer' },
      { pk: 'USER#peer', sk: 'THREAD#kid_peer', threadAvatar: 'old-avatar' },
      { pk: 'THREAD#FAMILY_family', sk: 'MSG#one' },
      { pk: 'THREAD#kid_peer', sk: 'MSG#two' },
    ];
    const model: any = {
      query: () => {
        let pk: string,
          after = '';
        const query: any = {
          eq: (value: string) => {
            pk = value;
            return query;
          },
          limit: () => query,
          startAt: (key: any) => {
            after = key.sk;
            return query;
          },
          exec: async () => {
            const rows = data
              .filter((row) => row.pk === pk && row.sk > after)
              .sort((a, b) => a.sk.localeCompare(b.sk));
            const batch: any = rows.slice(0, 1);
            if (rows.length > 1) batch.lastKey = { pk, sk: rows[0].sk };
            return batch;
          },
        };
        return query;
      },
      delete: async (key: any) => {
        data = data.filter((row) => row.pk !== key.pk || row.sk !== key.sk);
      },
      update: async (key: any, value: any) => {
        Object.assign(
          data.find((row) => row.pk === key.pk && row.sk === key.sk),
          value,
        );
      },
    };
    const prisma: any = {
      user: { findFirst: jest.fn().mockResolvedValue({ id: 'peer' }) },
    };
    const chat = new ChatService(
      model,
      {} as never,
      prisma,
      {} as never,
      {} as never,
    );
    expect(await chat.deletionThreadIds('kid', 'family', false)).toEqual([]);
    await chat.purgeDeletedProfile('kid', 'family', false);
    expect(data.some((row) => row.pk === 'USER#kid')).toBe(false);
    expect(data.filter((row) => row.pk.startsWith('THREAD#'))).toHaveLength(2);
    expect(data.find((row) => row.pk === 'USER#peer')).toMatchObject({
      threadName: 'Thành viên đã xóa',
      threadAvatar: '',
    });
  });
});
