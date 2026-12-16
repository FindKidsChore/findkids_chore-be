import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { FamilyParentProfileSchema } from '@findkids/ts-types';
import { FamilyService } from './family.service';

describe('Family parent profiles', () => {
  const owner = {
    id: 'owner',
    familyId: 'family',
    isOwner: true,
    status: 'ACTIVE',
    email: 'owner@example.test',
  };
  const pending = {
    id: 'pending',
    familyId: 'family',
    isOwner: false,
    status: 'PENDING',
    email: null,
    birthday: new Date('1990-02-02'),
  };
  const tx = {
    user: {
      findUniqueOrThrow: jest.fn().mockResolvedValue({ avatarUrl: null }),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      count: jest.fn(),
      deleteMany: jest.fn(),
      delete: jest.fn(),
    },
    family: { delete: jest.fn() },
    assignedChore: {
      updateMany: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
    },
    callLog: { findMany: jest.fn().mockResolvedValue([]) },
    shopItem: { updateMany: jest.fn() },
    choreReminderDelivery: { deleteMany: jest.fn() },
    choreOverdueNotice: { deleteMany: jest.fn() },
    profileDeletion: { create: jest.fn() },
    $queryRaw: jest.fn(),
  };
  const prisma = { ...tx, $transaction: jest.fn((work) => work(tx)) };
  const service = new FamilyService(
    prisma as unknown as ConstructorParameters<typeof FamilyService>[0],
    { emit: jest.fn() } as unknown as ConstructorParameters<
      typeof FamilyService
    >[1],
  );

  beforeEach(() => {
    jest.clearAllMocks();
    tx.user.findUnique.mockImplementation(async ({ where }) =>
      where.id === 'owner' ? owner : pending,
    );
    tx.user.findFirst.mockResolvedValue(null);
    tx.user.count.mockResolvedValue(0);
    tx.user.deleteMany.mockResolvedValue({ count: 1 });
  });

  it('validates and returns birthday as a date without a timezone', async () => {
    expect(
      FamilyParentProfileSchema.safeParse({
        name: 'Parent',
        birthday: '1990-02-30',
        parentAlias: null,
      }).success,
    ).toBe(false);
    expect(await service.getParentProfile('owner', 'pending')).toMatchObject({
      birthday: '1990-02-02',
      canEdit: true,
      canInvite: true,
      canDelete: true,
    });
    expect(tx.user.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'pending', familyId: 'family', role: 'PARENT' },
      }),
    );
  });

  it('rejects cross-family profiles', async () => {
    tx.user.findUnique.mockResolvedValueOnce(owner).mockResolvedValueOnce(null);
    await expect(service.getParentProfile('owner', 'outside')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('saves an avatar alongside parent profile fields', async () => {
    const avatarUrl = 'https://example.test/avatar.png';
    tx.user.update.mockResolvedValueOnce({ ...pending, avatarUrl });
    await expect(
      service.updateParentProfile('owner', 'pending', {
        name: 'Parent',
        birthday: '1990-02-02',
        parentAlias: null,
        avatarUrl,
      }),
    ).resolves.toMatchObject({ avatarUrl });
    expect(tx.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ avatarUrl }),
      }),
    );
  });

  it('lets the owner remove a pending profile', async () => {
    await expect(
      service.deleteParentProfile('owner', 'pending'),
    ).resolves.toEqual({ success: true });
    expect(tx.user.deleteMany).toHaveBeenCalledWith({
      where: {
        id: 'pending',
        familyId: 'family',
        role: 'PARENT',
        isOwner: false,
      },
    });
  });

  it('lets the owner delete an active parent and preserves their assigned tasks', async () => {
    tx.user.findUnique
      .mockResolvedValueOnce(owner)
      .mockResolvedValueOnce(owner)
      .mockResolvedValueOnce({
        ...pending,
        status: 'ACTIVE',
        email: 'parent@example.test',
      });
    await expect(
      service.deleteParentProfile('owner', 'pending'),
    ).resolves.toEqual({ success: true });
    expect(tx.assignedChore.updateMany).toHaveBeenCalledWith({
      where: { familyId: 'family', parentId: 'pending' },
      data: { parentId: 'owner' },
    });
  });

  it('does not let a non-owner delete even their own profile', async () => {
    await expect(
      service.getParentProfile('pending', 'pending'),
    ).resolves.toMatchObject({ canEdit: true, canDelete: false });
    await expect(
      service.deleteParentProfile('pending', 'pending'),
    ).rejects.toThrow(ForbiddenException);
    expect(tx.user.deleteMany).not.toHaveBeenCalled();
    expect(tx.user.delete).not.toHaveBeenCalled();
  });

  it('blocks an owner from deleting a parent outside their family', async () => {
    tx.user.findUnique
      .mockResolvedValueOnce(owner)
      .mockResolvedValueOnce(owner)
      .mockResolvedValueOnce(null);
    await expect(
      service.deleteParentProfile('owner', 'outside'),
    ).rejects.toThrow(NotFoundException);
    expect(tx.assignedChore.updateMany).not.toHaveBeenCalled();
  });

  it('preserves family tasks and transfers ownership before deleting the caller', async () => {
    tx.user.findFirst.mockResolvedValue({ id: 'replacement' });
    await expect(
      service.deleteParentProfile('owner', 'owner'),
    ).resolves.toEqual({ success: true });
    expect(tx.assignedChore.updateMany).toHaveBeenCalledWith({
      where: { familyId: 'family', parentId: 'owner' },
      data: { parentId: 'replacement' },
    });
    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: 'replacement' },
      data: { isOwner: true },
    });
    expect(tx.user.delete).toHaveBeenCalledWith({
      where: { id: 'owner', role: 'PARENT', familyId: 'family' },
    });
    expect(tx.family.delete).not.toHaveBeenCalled();
  });

  it('blocks deletion of the last parent while members remain', async () => {
    tx.user.count.mockResolvedValue(1);
    await expect(service.deleteParentProfile('owner', 'owner')).rejects.toThrow(
      ConflictException,
    );
    expect(tx.user.delete).not.toHaveBeenCalled();
    expect(tx.family.delete).not.toHaveBeenCalled();
  });
});
