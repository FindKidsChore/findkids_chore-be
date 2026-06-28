import { Test, TestingModule } from '@nestjs/testing';
import { FamilyService } from './family.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { UnauthorizedException, NotFoundException } from '@nestjs/common';
import { Role } from '@prisma/client';

describe('FamilyService', () => {
  let service: FamilyService;
  let prisma: PrismaService;

  const mockPrisma = {
    family: {
      findUnique: jest.fn(),
    },
    user: {
      findFirst: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FamilyService,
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
        users: [{ id: 'u1', name: 'John', role: Role.PARENT }],
      };
      mockPrisma.family.findUnique.mockResolvedValueOnce(mockFamily);
      const result = await service.getFamilyDetails('f1');
      expect(result).toEqual(mockFamily);
    });
  });

  describe('updateKidProfile', () => {
    it('should throw UnauthorizedException if caller is not parent', async () => {
      mockPrisma.user.findFirst.mockResolvedValueOnce(null);
      await expect(
        service.updateKidProfile('p1', 'f1', 'k1', {}),
      ).rejects.toThrow(UnauthorizedException);
    });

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
      });
      expect(result.name).toBe('New Name');
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'k1' },
        data: { name: 'New Name', avatarUrl: undefined },
      });
    });
  });

  describe('deleteKid', () => {
    it('should throw UnauthorizedException if caller is not parent', async () => {
      mockPrisma.user.findFirst.mockResolvedValueOnce(null);
      await expect(service.deleteKid('p1', 'f1', 'k1')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should throw NotFoundException if kid not found', async () => {
      mockPrisma.user.findFirst.mockResolvedValueOnce({
        id: 'p1',
        role: Role.PARENT,
      });
      mockPrisma.user.findFirst.mockResolvedValueOnce(null);
      await expect(service.deleteKid('p1', 'f1', 'k1')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should successfully delete kid', async () => {
      mockPrisma.user.findFirst.mockResolvedValueOnce({
        id: 'p1',
        role: Role.PARENT,
      });
      mockPrisma.user.findFirst.mockResolvedValueOnce({
        id: 'k1',
        role: Role.KID,
      });
      mockPrisma.user.delete.mockResolvedValueOnce({ id: 'k1' });

      const result = await service.deleteKid('p1', 'f1', 'k1');
      expect(result.success).toBe(true);
      expect(prisma.user.delete).toHaveBeenCalledWith({ where: { id: 'k1' } });
    });
  });
});
