import {
  Injectable,
  NotFoundException,
  BadRequestException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { CreateShopItemDto, EquipItemDto } from './dto/shop.dto';
import { Role, TransactionType } from '@prisma/client';
import { NotificationService } from '../notifications/notification.service';
import { EventsGateway } from '../events/events.gateway';

@Injectable()
export class ShopService {
  constructor(
    private prisma: PrismaService,
    private notificationService: NotificationService,
    private eventsGateway: EventsGateway,
  ) { }

  /**
   * Lấy danh sách các vật phẩm trong Shop.
   * Bao gồm các vật phẩm hệ thống mặc định (familyId = null) và các vật phẩm custom do phụ huynh tạo.
   * @param familyId ID của gia đình.
   */
  async getShopItems(familyId: string, kidId?: string) {
    const kidFilter = kidId
      ? [{ targetKidId: null }, { targetKidId: kidId }]
      : [{ targetKidId: null }];

    return this.prisma.shopItem.findMany({
      where: {
        AND: [
          { OR: [{ familyId: null }, { familyId }] },
          { OR: kidFilter },
        ],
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
      throw new UnauthorizedException(
        'UNAUTHORIZED_ONLY_PARENTS_CREATE_REWARD',
      );

    const reward = await this.prisma.shopItem.create({
      data: {
        familyId,
        name: dto.name,
        type: dto.type,
        priceStars: dto.priceStars,
        unlockLevel: dto.unlockLevel,
        buffEffect: dto.buffEffect,
        imageUrl: dto.imageUrl,
        targetKidId: dto.targetKidId,
        renewalType: dto.renewalType,
        customRenewalDays: dto.customRenewalDays,
      },
    });

    // Phát sự kiện Socket và Push Notification báo cho bé có phần thưởng mới
    const targetKids = dto.targetKidId
      ? [{ id: dto.targetKidId }]
      : await this.prisma.user.findMany({
        where: { familyId, role: Role.KID },
        select: { id: true },
      });

    for (const k of targetKids) {
      this.notificationService.queuePush({
        userId: k.id,
        title: 'Phần thưởng mới! 🎁',
        body: `Bố/mẹ vừa tạo phần thưởng mới: ${reward.name}. Hãy vào xem ngay!`,
        data: { type: 'REWARD_CREATED' },
      });
    }

    this.eventsGateway.emitToFamily(familyId, 'reward_created', {
      rewardId: reward.id,
      name: reward.name,
      targetKidId: dto.targetKidId,
    });

    return reward;
  }

  /**
   * Cập nhật phần thưởng
   */
  async updateCustomReward(
    parentId: string,
    familyId: string,
    id: string,
    dto: CreateShopItemDto,
  ) {
    const parent = await this.prisma.user.findFirst({
      where: { id: parentId, familyId, role: Role.PARENT },
    });
    if (!parent)
      throw new UnauthorizedException(
        'UNAUTHORIZED_ONLY_PARENTS_UPDATE_REWARD',
      );

    const item = await this.prisma.shopItem.findFirst({
      where: { id, familyId },
    });
    if (!item) throw new NotFoundException('NOT_FOUND_ITEM');

    return this.prisma.shopItem.update({
      where: { id },
      data: {
        name: dto.name,
        type: dto.type,
        priceStars: dto.priceStars,
        unlockLevel: dto.unlockLevel,
        buffEffect: dto.buffEffect,
        imageUrl: dto.imageUrl,
        targetKidId: dto.targetKidId,
        renewalType: dto.renewalType,
        customRenewalDays: dto.customRenewalDays,
      },
    });
  }

  /**
   * Xóa phần thưởng
   */
  async deleteCustomReward(parentId: string, familyId: string, id: string) {
    const parent = await this.prisma.user.findFirst({
      where: { id: parentId, familyId, role: Role.PARENT },
    });
    if (!parent)
      throw new UnauthorizedException(
        'UNAUTHORIZED_ONLY_PARENTS_DELETE_REWARD',
      );

    const item = await this.prisma.shopItem.findFirst({
      where: { id, familyId },
    });
    if (!item) throw new NotFoundException('NOT_FOUND_ITEM');

    await this.prisma.shopItem.delete({
      where: { id },
    });

    return { success: true };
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
    if (!kid) throw new NotFoundException('NOT_FOUND_KID_IN_FAMILY');

    const item = await this.prisma.shopItem.findFirst({
      where: {
        id: itemId,
        OR: [{ familyId: null }, { familyId }],
      },
    });
    if (!item) throw new NotFoundException('NOT_FOUND_ITEM');

    if (kid.level < item.unlockLevel) {
      throw new BadRequestException('BAD_REQUEST_LEVEL_REQUIREMENT');
    }

    if (kid.starBalance < item.priceStars) {
      throw new BadRequestException('BAD_REQUEST_NOT_ENOUGH_STARS');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      // 0. Pessimistic Lock: Khóa dòng dữ liệu của User này lại
      const lockedUsers = await tx.$queryRaw<{ starBalance: number }[]>`
        SELECT "starBalance" FROM "User" WHERE id = ${kidId} FOR UPDATE
      `;

      if (!lockedUsers || lockedUsers.length === 0) {
        throw new NotFoundException('Kid not found during transaction');
      }

      if (lockedUsers[0].starBalance < item.priceStars) {
        throw new BadRequestException(
          'BAD_REQUEST_NOT_ENOUGH_STARS_CONCURRENCY',
        );
      }

      // 0.5 Kiểm tra giới hạn đổi thưởng (Renewal Limits) với ACID
      if (item.renewalType && item.renewalType !== 'ANYTIME') {
        let limitStartDate: Date | null = null;
        const now = new Date();

        switch (item.renewalType) {
          case 'DAILY':
            limitStartDate = new Date(now);
            limitStartDate.setHours(0, 0, 0, 0);
            break;
          case 'WEEKLY':
            limitStartDate = new Date(now);
            const day = limitStartDate.getDay();
            const diff = limitStartDate.getDate() - day + (day === 0 ? -6 : 1);
            limitStartDate.setDate(diff);
            limitStartDate.setHours(0, 0, 0, 0);
            break;
          case 'CUSTOM':
            const customDays = item.customRenewalDays || 1;
            limitStartDate = new Date(now);
            limitStartDate.setDate(limitStartDate.getDate() - customDays);
            limitStartDate.setHours(0, 0, 0, 0);
            break;
          case 'NONE':
            break;
        }

        const whereClause: any = {
          userId: kid.id,
          itemId: item.id,
        };

        if (limitStartDate) {
          whereClause.createdAt = { gte: limitStartDate };
        }

        const purchaseCount = await tx.inventory.count({
          where: whereClause,
        });

        if (purchaseCount > 0) {
          throw new BadRequestException('BAD_REQUEST_REWARD_LIMIT_REACHED');
        }
      }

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
        throw new BadRequestException(
          'BAD_REQUEST_NOT_ENOUGH_STARS_CONCURRENCY',
        );
      }

      // 2. Add to inventory IF System Reward
      let inventory = null;
      if (item.familyId === null) {
        inventory = await tx.inventory.create({
          data: {
            userId: kid.id,
            itemId: item.id,
          },
        });
      }

      // 3. Log transaction
      const transaction = await tx.transaction.create({
        data: {
          familyId,
          userId: kid.id,
          type: TransactionType.SPEND,
          amount: item.priceStars,
          description: `Bought item: ${item.name}`,
          referenceId: item.id,
        },
      });

      return { transaction, inventory };
    });

    // Notify parents that the kid has redeemed a reward
    const parents = await this.prisma.user.findMany({
      where: { familyId, role: Role.PARENT },
    });

    for (const parent of parents) {
      this.notificationService.queuePush({
        userId: parent.id,
        title: 'Bé vừa đổi thưởng! 🎉',
        body: `${kid.name} vừa dùng ${item.priceStars} sao để đổi phần thưởng: ${item.name}.`,
        data: { type: 'REWARD_REDEEMED' },
      });
    }

    this.eventsGateway.emitToFamily(familyId, 'reward_redeemed', {
      kidId: kid.id,
      kidName: kid.name,
      itemName: item.name,
      itemId: item.id,
    });

    return result;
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
    if (!inv) throw new NotFoundException('NOT_FOUND_INVENTORY_ITEM');

    if (inv.item.type === 'REAL_REWARD') {
      throw new BadRequestException('BAD_REQUEST_CANNOT_EQUIP_REAL_REWARD');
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
    return { success: true, message: 'Item equipped successfully' };
  }

  /**
   * Phụ huynh đánh dấu đã trao phần thưởng thực tế (Real Reward) cho bé.
   * Cập nhật trạng thái thành DELIVERED và gửi Push Notification.
   * @param parentId ID của phụ huynh.
   * @param familyId ID của gia đình.
   * @param inventoryId ID của bản ghi Inventory (Túi đồ).
   */
  async consumeReward(parentId: string, familyId: string, inventoryId: string) {
    const parent = await this.prisma.user.findFirst({
      where: { id: parentId, familyId, role: Role.PARENT },
    });
    if (!parent)
      throw new UnauthorizedException(
        'UNAUTHORIZED_ONLY_PARENTS_CONSUME_REWARD',
      );

    const inv = await this.prisma.inventory.findUnique({
      where: { id: inventoryId },
      include: { user: true, item: true },
    });

    if (!inv || inv.user.familyId !== familyId) {
      throw new NotFoundException('NOT_FOUND_INVENTORY_IN_FAMILY');
    }

    if (inv.item.type !== 'REAL_REWARD') {
      throw new BadRequestException('BAD_REQUEST_ONLY_REAL_REWARD_CONSUMED');
    }

    if (inv.rewardStatus === 'DELIVERED') {
      throw new BadRequestException('BAD_REQUEST_REWARD_ALREADY_CONSUMED');
    }

    const updated = await this.prisma.inventory.update({
      where: { id: inventoryId },
      data: { rewardStatus: 'DELIVERED' },
    });

    // Notify kid
    this.notificationService.queuePush({
      userId: inv.userId,
      title: 'Quà đã được trao! 🎁',
      body: `Bố/mẹ đã trao cho con phần thưởng: ${inv.item.name}.`,
      data: { inventoryId, type: 'REWARD_DELIVERED' },
    });

    // Phát event qua Socket.io
    this.eventsGateway.emitToFamily(familyId, 'reward_delivered', {
      inventoryId,
      itemName: inv.item.name,
      userId: inv.userId,
    });

    return updated;
  }

  /**
   * Lấy metadata của các vật phẩm Avatar dành cho 3D Engine.
   * @param familyId ID của gia đình
   */
  async getAvatarMetadata(familyId: string) {
    return this.prisma.shopItem.findMany({
      where: {
        OR: [{ familyId: null }, { familyId }],
        type: {
          in: [
            'AVATAR_HEAD',
            'AVATAR_FACE',
            'AVATAR_BODY',
            'AVATAR_BACK',
            'AVATAR_AURA',
          ],
        },
      },
      select: {
        id: true,
        name: true,
        type: true,
        metadata: true,
      },
    });
  }
}
