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
import { recordAchievement } from '../achievements/achievement-recording';

@Injectable()
export class ShopService {
  constructor(
    private prisma: PrismaService,
    private notificationService: NotificationService,
    private eventsGateway: EventsGateway,
  ) {}

  async getRewardTemplates() {
    return this.prisma.rewardTemplate.findMany({
      select: { id: true, name: true, iconUrl: true, defaultPoints: true },
      orderBy: { id: 'asc' },
    });
  }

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
        AND: [{ OR: [{ familyId: null }, { familyId }] }, { OR: kidFilter }],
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
        template: { key: 'REWARD_CREATED', params: { reward: reward.name } },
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

    const updatedItem = await this.prisma.shopItem.update({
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

    this.eventsGateway.emitToFamily(familyId, 'reward_updated', {
      rewardId: updatedItem.id,
    });

    return updatedItem;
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

    this.eventsGateway.emitToFamily(familyId, 'reward_deleted', {
      rewardId: id,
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
    // 1. Lấy thông tin bé từ DB, đảm bảo bé này thuộc đúng familyId đang request
    const kid = await this.prisma.user.findFirst({
      where: { id: kidId, familyId, role: Role.KID },
    });
    if (!kid) throw new NotFoundException('NOT_FOUND_KID_IN_FAMILY');

    // 2. Tìm vật phẩm muốn mua. Nó có thể là đồ hệ thống (familyId = null) hoặc đồ custom của gia đình
    const item = await this.prisma.shopItem.findFirst({
      where: {
        id: itemId,
        OR: [{ familyId: null }, { familyId }],
      },
    });
    if (!item) throw new NotFoundException('NOT_FOUND_ITEM');

    // 3. Kiểm tra xem bé có đủ cấp độ (level) để mở khoá vật phẩm này chưa
    if (kid.level < item.unlockLevel) {
      throw new BadRequestException('BAD_REQUEST_LEVEL_REQUIREMENT');
    }

    // 4. Kiểm tra sơ bộ xem bé có đủ sao không (chưa lock, sẽ check kỹ lại trong transaction)
    if (kid.starBalance < item.priceStars) {
      throw new BadRequestException('BAD_REQUEST_NOT_ENOUGH_STARS');
    }

    // 5. Bắt đầu phiên giao dịch (Transaction). Mọi thứ trong này đều phải thành công hoặc thất bại cùng nhau (ACID)
    const result = await this.prisma.$transaction(async (tx) => {
      // 5.1 Pessimistic Lock: Khóa dòng dữ liệu của User (bé) này lại.
      // Điều này ngăn chặn lỗi "Race Condition" (ví dụ: bé ấn "Mua" 2 lần thật nhanh cùng lúc) dẫn tới âm sao.
      const lockedUsers = await tx.$queryRaw<{ starBalance: number }[]>`
        SELECT "starBalance" FROM "User" WHERE id = ${kidId} FOR UPDATE
      `;

      if (!lockedUsers || lockedUsers.length === 0) {
        throw new NotFoundException('Kid not found during transaction');
      }

      // 5.2 Kiểm tra lại số dư sao 1 lần nữa sau khi đã khóa dòng dữ liệu, đảm bảo tuyệt đối an toàn
      if (lockedUsers[0].starBalance < item.priceStars) {
        throw new BadRequestException(
          'BAD_REQUEST_NOT_ENOUGH_STARS_CONCURRENCY',
        );
      }

      // 5.3 Kiểm tra giới hạn đổi thưởng (Renewal Limits)
      // Ví dụ: Vật phẩm này chỉ được đổi 1 lần/ngày hoặc 1 lần/tuần
      if (item.renewalType && item.renewalType !== 'ANYTIME') {
        let limitStartDate: Date | null = null;
        const now = new Date();

        // Xác định khoảng thời gian cần kiểm tra dựa trên loại giới hạn
        switch (item.renewalType) {
          case 'DAILY':
            limitStartDate = new Date(now);
            limitStartDate.setHours(0, 0, 0, 0); // Đầu ngày hôm nay
            break;
          case 'WEEKLY': {
            limitStartDate = new Date(now);
            const day = limitStartDate.getDay();
            const diff = limitStartDate.getDate() - day + (day === 0 ? -6 : 1);
            limitStartDate.setDate(diff); // Thứ 2 đầu tuần hiện tại
            limitStartDate.setHours(0, 0, 0, 0);
            break;
          }
          case 'CUSTOM': {
            const customDays = item.customRenewalDays || 1;
            limitStartDate = new Date(now);
            // Nếu customDays = 1 (1 ngày 1 lần), limitStartDate là đầu ngày hôm nay (trừ 0)
            // Nếu customDays = 2, limitStartDate là đầu ngày hôm qua (trừ 1)
            limitStartDate.setDate(limitStartDate.getDate() - (customDays - 1));
            limitStartDate.setHours(0, 0, 0, 0);
            break;
          }
          case 'NONE':
            break; // NONE có thể hiểu là không giới hạn hoặc không thể mua lại
        }

        const whereClause: any = {
          userId: kid.id,
          itemId: item.id,
        };

        if (limitStartDate) {
          whereClause.createdAt = { gte: limitStartDate }; // Lọc các lượt mua tính từ limitStartDate trở lại đây
        }

        // Đếm xem bé đã mua vật phẩm này bao nhiêu lần trong khoảng thời gian trên
        const purchaseCount = await tx.inventory.count({
          where: whereClause,
        });

        // Nếu số lần mua > 0 tức là đã mua rồi, báo lỗi vượt quá giới hạn
        if (purchaseCount > 0) {
          throw new BadRequestException('BAD_REQUEST_REWARD_LIMIT_REACHED');
        }
      }

      // 5.4 Tiến hành trừ sao của bé
      const updatedKid = await tx.user.update({
        where: { id: kid.id },
        data: {
          starBalance: {
            decrement: item.priceStars, // Lệnh decrement an toàn của Prisma
          },
        },
      });

      // 5.5 (Phòng hờ) Nếu vì lý do nào đó mà sao bị âm sau khi trừ thì throw lỗi, Transaction sẽ tự động Rollback (hoàn tác)
      if (updatedKid.starBalance < 0) {
        throw new BadRequestException(
          'BAD_REQUEST_NOT_ENOUGH_STARS_CONCURRENCY',
        );
      }

      // 5.6 Thêm vào túi đồ (Inventory)
      // Tất cả vật phẩm (Avatar hay phần thưởng thực tế) đều được thêm vào túi đồ để quản lý trạng thái
      // Ví dụ: REAL_REWARD sẽ có trạng thái mặc định là PENDING và chờ Phụ huynh cập nhật thành DELIVERED.
      const inventory = await tx.inventory.create({
        data: {
          userId: kid.id,
          itemId: item.id,
        },
      });

      // 5.7 Ghi lại lịch sử giao dịch (Transaction Log)
      // Phụ huynh sẽ thấy được lịch sử này trên app (Ai đã mua gì, tốn bao nhiêu sao)
      const transaction = await tx.transaction.create({
        data: {
          familyId,
          userId: kid.id,
          type: TransactionType.SPEND, // Loại: Tiêu sao
          amount: -item.priceStars, // Lưu số âm cho nhất quán với ledger
          description: `Đã đổi: ${item.name}`,
          referenceId: item.id,
        },
      });

      await recordAchievement(tx, kid.id, familyId, {
        eventKey: `purchase:${inventory.id}`,
        purchases: 1,
        balance: lockedUsers[0].starBalance,
        evidence: { inventoryId: inventory.id, transactionId: transaction.id },
      });
      // Trả về dữ liệu để ngoài block transaction có thể sử dụng (ví dụ: thông báo qua socket)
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
        template: {
          key: 'REWARD_REDEEMED',
          params: { kid: kid.name, reward: item.name, stars: item.priceStars },
        },
        data: { type: 'REWARD_REDEEMED', kidId: kid.id },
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
      template: { key: 'REWARD_DELIVERED', params: { reward: inv.item.name } },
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
