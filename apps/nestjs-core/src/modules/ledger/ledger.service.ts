import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { TransactionType, Prisma } from '@prisma/client';

@Injectable()
export class LedgerService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Internal method to award stars safely.
   * Can be passed an interactive transaction client.
   */
  async awardStars(
    tx: Prisma.TransactionClient | PrismaService,
    familyId: string,
    userId: string,
    amount: number,
    description?: string,
    referenceId?: string,
    type: TransactionType = 'EARN',
  ) {
    if (amount <= 0) throw new BadRequestException('Amount must be positive');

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

    return { user, transaction };
  }

  /**
   * Internal method to spend or penalize stars safely.
   * Can be passed an interactive transaction client.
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
    if (amount <= 0) throw new BadRequestException('Amount must be positive');

    // Need to read first to prevent negative balance
    const user = await tx.user.findUnique({ where: { id: userId, familyId } });
    if (!user) throw new BadRequestException('User not found');
    if (user.starBalance < amount) {
      throw new BadRequestException('Insufficient star balance');
    }

    const updatedUser = await tx.user.update({
      where: { id: userId, familyId },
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

    return { user: updatedUser, transaction };
  }

  /**
   * Manually create a transaction by Parent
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
      if (!child)
        throw new BadRequestException('Child not found in this family');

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
   * Get transaction history with pagination
   */
  async getHistory(
    familyId: string,
    childId: string,
    page: number,
    limit: number,
  ) {
    const skip = (page - 1) * limit;
    const [transactions, total] = await Promise.all([
      this.prisma.transaction.findMany({
        where: { familyId, userId: childId },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.transaction.count({
        where: { familyId, userId: childId },
      }),
    ]);

    return {
      data: transactions,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }
}
