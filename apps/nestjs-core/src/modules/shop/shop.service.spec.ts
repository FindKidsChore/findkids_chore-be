import { Test, TestingModule } from '@nestjs/testing';
import { ShopService } from './shop.service';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Role, TransactionType, ItemType } from '@prisma/client';

describe('ShopService', () => {
  let service: ShopService;
  let prisma: PrismaService;

  const mockPrisma = {
    user: {
      findFirst: jest.fn(),
      update: jest.fn(),
    },
    shopItem: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
    },
    inventory: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    transaction: {
      create: jest.fn(),
    },
    $transaction: jest.fn(async (cb) => cb(mockPrisma)),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ShopService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<ShopService>(ShopService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('buyItem', () => {
    const kidId = 'kid-1';
    const familyId = 'family-1';
    const itemId = 'item-1';

    const mockKid = {
      id: kidId,
      familyId,
      role: Role.KID,
      level: 2,
      starBalance: 100,
    };

    const mockItem = {
      id: itemId,
      familyId: null,
      name: 'Magic Hat',
      type: ItemType.AVATAR_HEAD,
      priceStars: 50,
      unlockLevel: 1,
    };

    // Kịch bản 1: Bé cố gắng mua một vật phẩm nhưng tài khoản bé không tồn tại.
    // Kỳ vọng: Báo lỗi NotFoundException.
    it('should throw NotFoundException if kid not found', async () => {
      mockPrisma.user.findFirst.mockResolvedValueOnce(null);
      await expect(service.buyItem(kidId, familyId, itemId)).rejects.toThrow(
        NotFoundException,
      );
    });

    // Kịch bản 2: Bé cố mua một vật phẩm không tồn tại trong cửa hàng.
    // Kỳ vọng: Báo lỗi NotFoundException.
    it('should throw NotFoundException if item not found', async () => {
      mockPrisma.user.findFirst.mockResolvedValueOnce(mockKid);
      mockPrisma.shopItem.findFirst.mockResolvedValueOnce(null);
      await expect(service.buyItem(kidId, familyId, itemId)).rejects.toThrow(
        NotFoundException,
      );
    });

    // Kịch bản 3: Level của bé thấp hơn yêu cầu unlock của vật phẩm.
    // Kỳ vọng: Cửa hàng từ chối bán, báo lỗi BadRequestException.
    it('should throw BadRequestException if kid level is too low', async () => {
      mockPrisma.user.findFirst.mockResolvedValueOnce(mockKid);
      mockPrisma.shopItem.findFirst.mockResolvedValueOnce({
        ...mockItem,
        unlockLevel: 3,
      });
      await expect(service.buyItem(kidId, familyId, itemId)).rejects.toThrow(
        BadRequestException,
      );
    });

    // Kịch bản 4: Bé không có đủ số sao (starBalance) để mua vật phẩm.
    // Kỳ vọng: Báo lỗi BadRequestException.
    it('should throw BadRequestException if kid does not have enough stars', async () => {
      mockPrisma.user.findFirst.mockResolvedValueOnce({
        ...mockKid,
        starBalance: 10,
      });
      mockPrisma.shopItem.findFirst.mockResolvedValueOnce(mockItem);
      await expect(service.buyItem(kidId, familyId, itemId)).rejects.toThrow(
        BadRequestException,
      );
    });

    // Kịch bản 5 (HAPPY PATH): Mua đồ thành công.
    // Kỳ vọng: Trừ sao của bé, thêm vật phẩm vào kho đồ, và ghi nhận Transaction loại SPEND.
    it('HAPPY PATH: should successfully deduct stars and add item to inventory', async () => {
      mockPrisma.user.findFirst.mockResolvedValueOnce(mockKid);
      mockPrisma.shopItem.findFirst.mockResolvedValueOnce(mockItem);

      const mockUpdatedKid = { ...mockKid, starBalance: 50 };
      mockPrisma.user.update.mockResolvedValueOnce(mockUpdatedKid);

      const mockInventory = { id: 'inv-1', userId: kidId, itemId };
      mockPrisma.inventory.create.mockResolvedValueOnce(mockInventory);

      const result = await service.buyItem(kidId, familyId, itemId);

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: kidId },
        data: { starBalance: { decrement: 50 } },
      });

      expect(prisma.inventory.create).toHaveBeenCalledWith({
        data: { userId: kidId, itemId },
      });

      expect(prisma.transaction.create).toHaveBeenCalledWith({
        data: {
          familyId,
          userId: kidId,
          type: TransactionType.SPEND,
          amount: 50,
          description: `Bought item: Magic Hat`,
          referenceId: itemId,
        },
      });

      expect(result).toEqual(mockInventory);
    });
  });

  describe('equipItem', () => {
    const kidId = 'kid-1';
    const inventoryId = 'inv-1';

    // Kịch bản 6: Trang bị một vật phẩm mới.
    // Kỳ vọng: Tự động tháo (unequip) tất cả các vật phẩm cùng loại (Mutually Exclusive), rồi trang bị vật phẩm mới.
    it('should unequip same type items when equipping new item (Mutually Exclusive)', async () => {
      // Mock inventory item to equip
      const mockInvItem = {
        id: inventoryId,
        userId: kidId,
        item: { type: ItemType.AVATAR_HEAD },
      };

      // Mock currently equipped item of same type
      const mockSameTypeItems = [{ id: 'old-inv' }];

      mockPrisma.inventory.findFirst.mockResolvedValueOnce(mockInvItem);
      mockPrisma.inventory.findMany.mockResolvedValueOnce(mockSameTypeItems);
      mockPrisma.inventory.updateMany.mockResolvedValueOnce({ count: 1 });
      mockPrisma.inventory.update.mockResolvedValueOnce({
        id: inventoryId,
        isEquipped: true,
      });

      const result = await service.equipItem(kidId, inventoryId, {
        isEquipped: true,
      });

      // Ensure it finds same type items
      expect(prisma.inventory.findMany).toHaveBeenCalledWith({
        where: {
          userId: kidId,
          isEquipped: true,
          item: { type: ItemType.AVATAR_HEAD },
        },
      });

      // Ensure it updates (unequips) old items
      expect(prisma.inventory.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ['old-inv'] } },
        data: { isEquipped: false },
      });

      // Ensure it equips new item
      expect(prisma.inventory.update).toHaveBeenCalledWith({
        where: { id: inventoryId },
        data: { isEquipped: true },
      });
    });
  });
});
