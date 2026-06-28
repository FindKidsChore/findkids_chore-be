import {
  Injectable,
  NotFoundException,
  BadRequestException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { CreateShopItemDto, EquipItemDto } from './dto/shop.dto';
import { Role, TransactionType } from '@prisma/client';

@Injectable()
export class ShopService {
  constructor(private prisma: PrismaService) {}

  /**
   * Lấy danh sách các vật phẩm trong Shop.
   * Bao gồm các vật phẩm hệ thống mặc định (familyId = null) và các vật phẩm custom do phụ huynh tạo.
   * @param familyId ID của gia đình.
   */
  async getShopItems(familyId: string) {
    return this.prisma.shopItem.findMany({
      where: {
        OR: [{ familyId: null }, { familyId }],
      },
      orderBy: { priceStars: 'asc' },
    });
  }

  /**
   * Phụ huynh tự tạo phần thưởng thực tế (Real Reward) cho bé (Ví dụ: Mua đồ chơi, Đi xem phim).
   * @param parentId ID của phụ huynh.
   * @param familyId ID của gia đình.
   * @param dto Thông tin phần thưởng (Tên, Giá, Ảnh).
   */
  async createCustomReward(
    parentId: string,
    familyId: string,
    dto: CreateShopItemDto,
  ) {
    const parent = await this.prisma.user.findFirst({
      where: { id: parentId, familyId, role: Role.PARENT },
    });
    if (!parent)
      throw new UnauthorizedException('Only parents can create custom rewards');

    return this.prisma.shopItem.create({
      data: {
        familyId,
        name: dto.name,
        type: dto.type,
        priceStars: dto.priceStars,
        unlockLevel: dto.unlockLevel,
        buffEffect: dto.buffEffect,
        imageUrl: dto.imageUrl,
      },
    });
  }

  /**
   * Bé mua vật phẩm bằng Sao (Stars).
   * Yêu cầu Transaction ACID để: Trừ sao -> Thêm vào túi đồ (Inventory) -> Ghi log (Spend).
   * Ngăn chặn tình trạng số dư âm hoặc race condition (mua 2 lần).
   * @param kidId ID của trẻ.
   * @param familyId ID của gia đình.
   * @param itemId ID vật phẩm.
   */
  async buyItem(kidId: string, familyId: string, itemId: string) {
    const kid = await this.prisma.user.findFirst({
      where: { id: kidId, familyId, role: Role.KID },
    });
    if (!kid) throw new NotFoundException('Kid not found in this family');

    const item = await this.prisma.shopItem.findFirst({
      where: {
        id: itemId,
        OR: [{ familyId: null }, { familyId }],
      },
    });
    if (!item) throw new NotFoundException('Item not found');

    if (kid.level < item.unlockLevel) {
      throw new BadRequestException(
        `You need to be level ${item.unlockLevel} to buy this item`,
      );
    }

    if (kid.starBalance < item.priceStars) {
      throw new BadRequestException('Not enough stars');
    }

    return this.prisma.$transaction(async (tx) => {
      // 1. Deduct stars
      const updatedKid = await tx.user.update({
        where: { id: kid.id },
        data: {
          starBalance: {
            decrement: item.priceStars,
          },
        },
      });

      // Prevent overdraft natively via Prisma check if we want, but logic check is sufficient if isolated
      if (updatedKid.starBalance < 0) {
        throw new BadRequestException('Not enough stars (Concurrency)');
      }

      // 2. Add to inventory
      const inventory = await tx.inventory.create({
        data: {
          userId: kid.id,
          itemId: item.id,
        },
      });

      // 3. Log transaction
      await tx.transaction.create({
        data: {
          familyId,
          userId: kid.id,
          type: TransactionType.SPEND,
          amount: item.priceStars,
          description: `Bought item: ${item.name}`,
          referenceId: item.id,
        },
      });

      return inventory;
    });
  }

  /**
   * Lấy danh sách các vật phẩm đang sở hữu trong túi đồ (Inventory).
   * @param userId ID của người dùng.
   */
  async getInventory(userId: string) {
    return this.prisma.inventory.findMany({
      where: { userId },
      include: {
        item: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Trẻ trang bị hoặc tháo vật phẩm kỹ thuật số (như quần áo Avatar).
   * Lưu ý: Hiện tại chưa có thuật toán Mutually Exclusive, sẽ được cải tiến sau.
   * @param kidId ID của trẻ.
   * @param inventoryId ID của bản ghi inventory.
   * @param dto Cờ isEquipped.
   */
  async equipItem(kidId: string, inventoryId: string, dto: EquipItemDto) {
    const inv = await this.prisma.inventory.findFirst({
      where: { id: inventoryId, userId: kidId },
      include: { item: true },
    });
    if (!inv) throw new NotFoundException('Inventory item not found');

    if (inv.item.type === 'REAL_REWARD') {
      throw new BadRequestException('Cannot equip a real reward');
    }

    if (dto.isEquipped) {
      // Logic Mutually Exclusive: Tháo tất cả các món đồ cùng loại đang được mặc
      const sameTypeItems = await this.prisma.inventory.findMany({
        where: {
          userId: kidId,
          isEquipped: true,
          item: { type: inv.item.type },
        },
      });

      if (sameTypeItems.length > 0) {
        await this.prisma.inventory.updateMany({
          where: { id: { in: sameTypeItems.map((i) => i.id) } },
          data: { isEquipped: false },
        });
      }
    }

    return this.prisma.inventory.update({
      where: { id: inventoryId },
      data: { isEquipped: dto.isEquipped },
    });
  }

  /**
   * Phụ huynh đánh dấu đã trao phần thưởng thực tế cho con (Consume Reward).
   * Chỉ áp dụng với loại REAL_REWARD.
   * @param parentId ID của phụ huynh.
   * @param familyId ID của gia đình.
   * @param inventoryId ID của bản ghi inventory cần tiêu thụ.
   */
  async consumeReward(parentId: string, familyId: string, inventoryId: string) {
    const parent = await this.prisma.user.findFirst({
      where: { id: parentId, familyId, role: Role.PARENT },
    });
    if (!parent)
      throw new UnauthorizedException('Only parents can consume rewards');

    const inv = await this.prisma.inventory.findUnique({
      where: { id: inventoryId },
      include: { user: true, item: true },
    });

    if (!inv || inv.user.familyId !== familyId) {
      throw new NotFoundException('Inventory item not found in this family');
    }

    if (inv.item.type !== 'REAL_REWARD') {
      throw new BadRequestException('Only REAL_REWARD can be consumed');
    }

    if (inv.isConsumed) {
      throw new BadRequestException('Reward is already consumed');
    }

    return this.prisma.inventory.update({
      where: { id: inventoryId },
      data: { isConsumed: true },
    });
  }
}
