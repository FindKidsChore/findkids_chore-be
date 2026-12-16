import { Test, TestingModule } from '@nestjs/testing';
import { FamilyService } from './family.service';
import { PrismaService } from '../../shared/prisma/prisma.service';
import {
  ForbiddenException,
  UnauthorizedException,
  NotFoundException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { EventEmitter2 } from '@nestjs/event-emitter';

describe('FamilyService', () => {
  let service: FamilyService;
  let prisma: PrismaService;

  const mockPrisma = {
    $transaction: jest.fn(),
    $queryRaw: jest.fn(),
    family: {
      findUnique: jest.fn(),
    },
    user: {
      findUniqueOrThrow: jest.fn().mockResolvedValue({ avatarUrl: null }),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn(),
    },
    assignedChore: { findMany: jest.fn().mockResolvedValue([]) },
    callLog: { findMany: jest.fn().mockResolvedValue([]) },
    shopItem: { updateMany: jest.fn() },
    choreReminderDelivery: { deleteMany: jest.fn() },
    choreOverdueNotice: { deleteMany: jest.fn() },
    profileDeletion: { create: jest.fn() },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FamilyService,
        { provide: EventEmitter2, useValue: { emit: jest.fn() } },
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<FamilyService>(FamilyService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('getFamilyDetails', () => {
    // Kịch bản 1: Cố gắng lấy thông tin của một Family không tồn tại.
    // Kỳ vọng: Bắn ra lỗi NotFoundException (Lỗi 404).
    it('should throw NotFoundException if family not found', async () => {
      mockPrisma.family.findUnique.mockResolvedValueOnce(null);
      await expect(service.getFamilyDetails('f1')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should return family with nested users on success', async () => {
      const mockFamily = {
        id: 'f1',
        name: 'Fam',
        users: [
          { id: 'u1', name: 'John', role: Role.PARENT, parentAlias: 'Ba' },
          { id: 'u2', name: 'Jane', role: Role.PARENT, parentAlias: null },
        ],
      };
      mockPrisma.family.findUnique.mockResolvedValueOnce(mockFamily);
      const result = await service.getFamilyDetails('f1');
      expect(result.members).toEqual([
        { id: 'u1', name: 'John', role: Role.PARENT, displayName: 'Ba' },
        { id: 'u2', name: 'Jane', role: Role.PARENT, displayName: 'Jane' },
      ]);
      expect(result.users).toEqual(result.members);
    });

    it('shows child birthdays only in the parent view', async () => {
      const birthday = new Date('2015-08-15T00:00:00.000Z');
      const family = {
        users: [
          { role: Role.KID, birthday },
          { role: Role.PARENT, birthday },
        ],
      };
      mockPrisma.family.findUnique
        .mockResolvedValueOnce(family)
        .mockResolvedValueOnce(family);

      const parentView = await service.getFamilyDetails('f1', true);
      expect(parentView.members[0].birthday).toBe('2015-08-15');
      expect(parentView.members[1]).not.toHaveProperty('birthday');

      const childView = await service.getFamilyDetails('f1');
      expect(childView.members[0]).not.toHaveProperty('birthday');
    });
  });

  it('saves the authenticated parent alias together with the new kid', async () => {
    const kid = { id: 'kid1', name: 'Bé Bi', role: Role.KID };
    mockPrisma.user.findFirst.mockResolvedValueOnce({ id: 'p1' });
    const update = Promise.resolve({ id: 'p1' });
    const create = Promise.resolve(kid);
    mockPrisma.user.update.mockReturnValueOnce(update);
    mockPrisma.user.create.mockReturnValueOnce(create);
    mockPrisma.$transaction.mockResolvedValueOnce([{ id: 'p1' }, kid]);

    await expect(
      service.addFamilyMember('p1', 'f1', {
        role: Role.KID,
        name: 'Bé Bi',
        birthday: '2020-01-01T00:00:00.000Z',
        parentAlias: 'Ba',
      }),
    ).resolves.toEqual(kid);
    expect(mockPrisma.$transaction).toHaveBeenCalledWith([update, create]);
    expect(mockPrisma.user.update).toHaveBeenCalledWith({
      where: { id: 'p1', familyId: 'f1', role: Role.PARENT },
      data: { parentAlias: 'Ba' },
      select: { id: true },
    });
  });

  describe('updateKidProfile', () => {
    // Kịch bản 3: Một tài khoản không phải là Parent gọi API đổi tên bé.
    // Kỳ vọng: Bắn ra lỗi UnauthorizedException (Cấm quyền truy cập).
    it('should throw UnauthorizedException if caller is not parent', async () => {
      mockPrisma.user.findFirst.mockResolvedValueOnce(null);
      await expect(
        service.updateKidProfile('p1', 'f1', 'k1', {}),
      ).rejects.toThrow(UnauthorizedException);
    });

    // Kịch bản 4: Phụ huynh muốn sửa profile cho một bé không tồn tại trong nhà.
    // Kỳ vọng: Bắn ra lỗi NotFoundException.
    it('should throw NotFoundException if kid not found', async () => {
      mockPrisma.user.findFirst.mockResolvedValueOnce({
        id: 'p1',
        role: Role.PARENT,
      });
      mockPrisma.user.findFirst.mockResolvedValueOnce(null); // Kid search
      await expect(
        service.updateKidProfile('p1', 'f1', 'k1', {}),
      ).rejects.toThrow(NotFoundException);
    });

    // Kịch bản 5: Cập nhật thành công tên và ảnh đại diện cho trẻ.
    // Kỳ vọng: Hàm Prisma update được gọi với đúng tham số tên mới.
    it('should update kid profile successfully', async () => {
      mockPrisma.user.findFirst.mockResolvedValueOnce({
        id: 'p1',
        role: Role.PARENT,
      });
      mockPrisma.user.findFirst.mockResolvedValueOnce({
        id: 'k1',
        role: Role.KID,
      });
      mockPrisma.user.update.mockResolvedValueOnce({
        id: 'k1',
        name: 'New Name',
      });

      const result = await service.updateKidProfile('p1', 'f1', 'k1', {
        fullName: 'New Name',
        avatarUrl: 'https://example.com/avatar.png',
        birthday: '2015-08-15',
      });
      expect(result.name).toBe('New Name');
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'k1', familyId: 'f1', role: Role.KID },
        data: {
          name: 'New Name',
          avatarUrl: 'https://example.com/avatar.png',
          birthday: new Date('2015-08-15'),
          isVoiceOver: undefined,
          allowProofPhotoUpload: undefined,
        },
      });
    });
  });

  describe('deleteKid', () => {
    const owner = { id: 'p1', familyId: 'f1', isOwner: true };

    beforeEach(() => {
      mockPrisma.$transaction.mockImplementationOnce((work) =>
        work(mockPrisma),
      );
    });

    it.each([null, { id: 'p1', familyId: 'f1', isOwner: false }])(
      'blocks callers without ownership (%j)',
      async (actor) => {
        mockPrisma.user.findUnique.mockResolvedValueOnce(actor);
        await expect(service.deleteKid('p1', 'k1')).rejects.toThrow(
          ForbiddenException,
        );
        expect(mockPrisma.user.deleteMany).not.toHaveBeenCalled();
      },
    );

    it('returns not found for a child outside the family', async () => {
      mockPrisma.user.findUnique
        .mockResolvedValueOnce(owner)
        .mockResolvedValueOnce(owner);
      mockPrisma.user.findFirst.mockResolvedValueOnce(null);
      await expect(service.deleteKid('p1', 'k1')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('allows the owner to delete a child scoped to their family', async () => {
      mockPrisma.user.findFirst.mockResolvedValueOnce({ id: 'k1' });
      mockPrisma.user.findUnique
        .mockResolvedValueOnce(owner)
        .mockResolvedValueOnce(owner);
      mockPrisma.user.deleteMany.mockResolvedValueOnce({ count: 1 });
      await expect(service.deleteKid('p1', 'k1')).resolves.toEqual({
        success: true,
      });
      expect(prisma.user.deleteMany).toHaveBeenCalledWith({
        where: { id: 'k1', familyId: 'f1', role: Role.KID },
      });
    });
  });
});
