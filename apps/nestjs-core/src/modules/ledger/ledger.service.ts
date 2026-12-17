import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { TransactionType, Prisma } from '@prisma/client';
import { recordAchievement } from '../achievements/achievement-recording';
import { randomUUID } from 'node:crypto';

/**
 * Service quản lý các nghiệp vụ tiền tệ số (Sao) của hệ thống.
 * Đảm bảo tính ACID của giao dịch thông qua Prisma Transaction và Pessimistic Locking.
 */
@Injectable()
export class LedgerService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * CỘNG SAO (Internal Service Method)
   * Hàm này được thiết kế để chạy an toàn bên trong hoặc bên ngoài một Prisma Transaction.
   * Chức năng: Cộng số dư sao (`starBalance`) và tổng sao tích luỹ (`totalStarsEarned`) cho User, đồng thời ghi log vào bảng `Transaction`.
   *
   * @param tx Prisma Client (hoặc Transaction Client nếu đang nằm trong 1 phiên transaction lớn hơn)
   * @param familyId ID của Gia đình
   * @param userId ID của Bé nhận sao
   * @param amount Số lượng sao cần cộng
   * @param description Mô tả lý do nhận sao (VD: "Làm xong việc nhà")
   * @param referenceId ID tham chiếu (VD: ID của Chore) để truy vết
   * @param type Loại giao dịch (Mặc định: 'EARN')
   */
  async awardStars(
    tx: Prisma.TransactionClient | PrismaService,
    familyId: string,
    userId: string,
    amount: number,
    description?: string,
    referenceId?: string,
    type: TransactionType = 'EARN',
  ): Promise<{
    user: import('@prisma/client').User;
    transaction: import('@prisma/client').Transaction;
  }> {
    if ('$transaction' in tx) {
      return tx.$transaction((client) =>
        this.awardStarsInTransaction(
          client,
          familyId,
          userId,
          amount,
          description,
          referenceId,
          type,
        ),
      );
    }
    return this.awardStarsInTransaction(
      tx,
      familyId,
      userId,
      amount,
      description,
      referenceId,
      type,
    );
  }

  private async awardStarsInTransaction(
    tx: Prisma.TransactionClient,
    familyId: string,
    userId: string,
    amount: number,
    description?: string,
    referenceId?: string,
    type: TransactionType = 'EARN',
  ) {
    if (amount <= 0)
      throw new BadRequestException('BAD_REQUEST_AMOUNT_POSITIVE');

    const user = await tx.user.update({
      where: { id: userId, familyId },
      data: {
        starBalance: { increment: amount },
        totalStarsEarned: type === 'EARN' ? { increment: amount } : undefined,
      },
    });

    const transaction = await tx.transaction.create({
      data: {
        familyId,
        userId,
        type,
        amount: amount, // Positive
        description,
        referenceId,
      },
    });

    await recordAchievement(tx, userId, familyId, {
      eventKey: `ledger:${transaction.id}`,
      earned: type === 'EARN' ? amount : 0,
      balance: user.starBalance,
    });
    return { user, transaction };
  }

  /**
   * TRỪ SAO (Internal Service Method)
   * Hàm này được thiết kế để chạy an toàn bên trong hoặc bên ngoài một Prisma Transaction.
   * Chức năng: Kiểm tra số dư, nếu đủ sẽ trừ số dư sao (`starBalance`) của User và ghi log vào bảng `Transaction` với amount âm.
   *
   * @param tx Prisma Client (hoặc Transaction Client)
   * @param familyId ID của Gia đình
   * @param userId ID của Bé bị trừ sao
   * @param amount Số lượng sao cần trừ
   * @param description Mô tả lý do (VD: "Đổi quà xem phim", "Bị phạt")
   * @param referenceId ID tham chiếu (VD: ID của ShopItem)
   * @param type Loại giao dịch (Mặc định: 'SPEND')
   * @throws BadRequestException nếu số lượng <= 0 hoặc số dư không đủ.
   */
  async spendStars(
    tx: Prisma.TransactionClient | PrismaService,
    familyId: string,
    userId: string,
    amount: number,
    description?: string,
    referenceId?: string,
    type: TransactionType = 'SPEND',
  ) {
    if ('$transaction' in tx)
      return tx.$transaction((client) =>
        this.spendStarsInTransaction(
          client,
          familyId,
          userId,
          amount,
          description,
          referenceId,
          type,
        ),
      );
    return this.spendStarsInTransaction(
      tx,
      familyId,
      userId,
      amount,
      description,
      referenceId,
      type,
    );
  }

  private async spendStarsInTransaction(
    tx: Prisma.TransactionClient,
    familyId: string,
    userId: string,
    amount: number,
    description?: string,
    referenceId?: string,
    type: TransactionType = 'SPEND',
  ) {
    if (amount <= 0) throw new BadRequestException('Amount must be positive');

    // Need to read first to prevent negative balance
    const user = await tx.user.findUnique({ where: { id: userId, familyId } });
    if (!user) throw new BadRequestException('BAD_REQUEST_USER_NOT_FOUND');
    if (user.starBalance < amount) {
      throw new BadRequestException('BAD_REQUEST_NOT_ENOUGH_STARS');
    }

    const updatedUser = await tx.user.update({
      where: { id: userId, familyId, starBalance: { gte: amount } },
      data: {
        starBalance: { decrement: amount },
      },
    });

    const transaction = await tx.transaction.create({
      data: {
        familyId,
        userId,
        type,
        amount: -amount, // Negative
        description,
        referenceId,
      },
    });

    await recordAchievement(tx, userId, familyId, {
      eventKey: `ledger:${transaction.id}`,
      balance: updatedUser.starBalance,
    });
    return { user: updatedUser, transaction };
  }

  /**
   * TẠO GIAO DỊCH THỦ CÔNG (Dành cho Phụ huynh)
   * Được gọi từ API `POST /ledger/manual-transaction`.
   * Bọc toàn bộ quá trình xác thực và cộng/trừ trong 1 `$transaction` để đảm bảo ACID.
   */
  async createManualTransaction(
    familyId: string,
    childId: string,
    type: 'EARN' | 'PENALTY',
    amount: number,
    description?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const child = await tx.user.findFirst({
        where: { id: childId, familyId, role: 'KID' },
      });
      if (!child) throw new BadRequestException('NOT_FOUND_KID_IN_FAMILY');

      if (type === 'EARN') {
        return this.awardStars(
          tx,
          familyId,
          childId,
          amount,
          description,
          undefined,
          'EARN',
        );
      } else {
        return this.spendStars(
          tx,
          familyId,
          childId,
          amount,
          description,
          undefined,
          'PENALTY',
        );
      }
    });
  }

  /**
   * XEM LỊCH SỬ GIAO DỊCH (Có phân trang)
   * Được gọi từ API `GET /ledger/history/:childId`.
   * Truy vấn song song (Promise.all) danh sách giao dịch và tổng số bản ghi để tối ưu tốc độ.
   */
  async getHistory(
    familyId: string,
    childId: string,
    page: number | string,
    limit: number | string,
    type?: string,
  ) {
    const parsedPage = Number(page) || 1;
    const parsedLimit = Number(limit) || 10;
    const skip = (parsedPage - 1) * parsedLimit;

    const whereClause: Prisma.TransactionWhereInput = {
      familyId,
      userId: childId,
    };

    if (type === 'CHORES') {
      whereClause.type = {
        in: [TransactionType.EARN, TransactionType.PENALTY],
      };
      whereClause.referenceId = { not: null };
    } else if (type === 'REWARDS') {
      whereClause.type = TransactionType.SPEND;
    } else if (type === 'MANUAL') {
      whereClause.type = {
        in: [TransactionType.EARN, TransactionType.PENALTY],
      };
      whereClause.referenceId = null;
    }

    const [transactions, total] = await Promise.all([
      this.prisma.transaction.findMany({
        where: whereClause,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: parsedLimit,
      }),
      this.prisma.transaction.count({
        where: whereClause,
      }),
    ]);

    return {
      data: transactions,
      meta: {
        total,
        page: parsedPage,
        limit: parsedLimit,
        totalPages: Math.ceil(total / parsedLimit),
      },
    };
  }

  /**
   * CHUYỂN SAO (Dành cho Trẻ em)
   * Chuyển sao từ bé này sang bé khác trong cùng gia đình.
   * Áp dụng Pessimistic Locking (SELECT ... FOR UPDATE) để tránh Deadlock và Race Condition.
   */
  async transferStars(
    familyId: string,
    senderId: string,
    receiverId: string,
    amount: number,
  ) {
    if (amount <= 0) throw new BadRequestException('Amount must be positive');
    if (senderId === receiverId) {
      throw new BadRequestException('BAD_REQUEST_CANNOT_TRANSFER_SELF');
    }

    return this.prisma.$transaction(async (tx) => {
      // Sort IDs to prevent deadlock when two users transfer to each other simultaneously
      const sortedIds = [senderId, receiverId].sort();

      // Pessimistic Lock both users
      const lockedUsers = await tx.$queryRaw<
        { id: string; starBalance: number }[]
      >`
        SELECT id, "starBalance" FROM "User" 
        WHERE id IN (${Prisma.join(sortedIds)}) AND "familyId" = ${familyId} 
        FOR UPDATE
      `;

      if (lockedUsers.length !== 2) {
        throw new BadRequestException('BAD_REQUEST_USERS_NOT_IN_FAMILY');
      }

      const sender = lockedUsers.find((u) => u.id === senderId);
      if (!sender || sender.starBalance < amount) {
        throw new BadRequestException('Insufficient star balance');
      }

      // 1. Deduct from sender
      await tx.user.update({
        where: { id: senderId },
        data: { starBalance: { decrement: amount } },
      });

      // 2. Add to receiver
      const receiver = await tx.user.update({
        where: { id: receiverId },
        data: { starBalance: { increment: amount } },
      });

      // 3. Log transactions
      const transferId = randomUUID();
      await tx.transaction.createMany({
        data: [
          {
            familyId,
            userId: senderId,
            type: TransactionType.TRANSFER,
            amount: -amount,
            description: 'Chuyển sao',
            referenceId: receiverId,
          },
          {
            familyId,
            userId: receiverId,
            id: transferId,
            type: TransactionType.TRANSFER,
            amount: amount,
            description: 'Nhận sao',
            referenceId: senderId,
          },
        ],
      });

      await recordAchievement(tx, receiverId, familyId, {
        eventKey: `ledger:${transferId}`,
        balance: receiver.starBalance,
      });
      await recordAchievement(tx, senderId, familyId, {
        eventKey: `transfer-out:${transferId}`,
        balance: sender.starBalance - amount,
      });
      return { success: true };
    });
  }

  /**
   * ĐẶT LẠI SỐ DƯ (Dành cho Phụ huynh)
   * Set số dư về 0 bằng cách tạo một giao dịch PENALTY với số lượng bằng đúng số dư hiện tại.
   */
  async resetBalance(familyId: string, childId: string) {
    return this.prisma.$transaction(async (tx) => {
      const child = await tx.user.findFirst({
        where: { id: childId, familyId, role: 'KID' },
      });
      if (!child) throw new BadRequestException('NOT_FOUND_KID_IN_FAMILY');

      if (child.starBalance > 0) {
        return this.spendStars(
          tx,
          familyId,
          childId,
          child.starBalance,
          'Đặt lại số dư',
          undefined,
          'PENALTY',
        );
      }
      return { user: child, transaction: null };
    });
  }

  /**
   * XÓA SẠCH LỊCH SỬ (Dành cho Phụ huynh)
   * Xóa toàn bộ bản ghi giao dịch của bé.
   */
  async clearHistory(familyId: string, childId: string) {
    await this.prisma.transaction.deleteMany({
      where: { familyId, userId: childId },
    });
    return { success: true };
  }
}
