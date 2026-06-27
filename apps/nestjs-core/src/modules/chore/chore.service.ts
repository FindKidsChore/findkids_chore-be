import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  CreateChoreDto,
  SubmitChoreDto,
  ReviewChoreDto,
} from './dto/chore.dto';
import { ChoreStatus, TransactionType, Role } from '@prisma/client';

@Injectable()
export class ChoreService {
  constructor(private prisma: PrismaService) {}

  async createChore(parentId: string, familyId: string, dto: CreateChoreDto) {
    const parent = await this.prisma.user.findFirst({
      where: { id: parentId, familyId, role: Role.PARENT },
    });
    if (!parent) throw new UnauthorizedException('Only parents can create chores');

    const kid = await this.prisma.user.findFirst({
      where: { id: dto.kidId, familyId, role: Role.KID },
    });
    if (!kid) throw new NotFoundException('Kid not found in this family');

    return this.prisma.assignedChore.create({
      data: {
        familyId,
        parentId,
        kidId: dto.kidId,
        title: dto.title,
        starsReward: dto.starsReward,
        dueDate: new Date(dto.dueDate),
        timeOfDay: dto.timeOfDay as any,
        alarmTime: dto.alarmTime,
        requireProof: dto.requireProof,
        aiReview: dto.aiReview,
        status: ChoreStatus.PENDING,
      },
    });
  }

  async getFamilyChores(familyId: string, date?: string) {
    let whereClause: any = { familyId };
    
    if (date) {
      const startOfDay = new Date(date);
      startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date(date);
      endOfDay.setHours(23, 59, 59, 999);
      
      whereClause.dueDate = {
        gte: startOfDay,
        lte: endOfDay,
      };
    }

    return this.prisma.assignedChore.findMany({
      where: whereClause,
      include: {
        kid: { select: { id: true, name: true, avatarUrl: true } },
      },
      orderBy: { dueDate: 'asc' },
    });
  }

  async getKidChores(familyId: string, kidId: string) {
    return this.prisma.assignedChore.findMany({
      where: { familyId, kidId },
      orderBy: { dueDate: 'asc' },
    });
  }

  private async executeApproveChoreTransaction(chore: any) {
    return this.prisma.$transaction(async (tx) => {
      // 1. Cập nhật status
      const updatedChore = await tx.assignedChore.update({
        where: { id: chore.id },
        data: { status: ChoreStatus.APPROVED },
      });

      // 2. Cập nhật số dư sao cho bé
      await tx.user.update({
        where: { id: chore.kidId },
        data: {
          starBalance: { increment: chore.starsReward },
          totalStarsEarned: { increment: chore.starsReward },
        },
      });

      // 3. Ghi log Transaction
      await tx.transaction.create({
        data: {
          familyId: chore.familyId,
          userId: chore.kidId,
          type: TransactionType.EARN,
          amount: chore.starsReward,
          description: `Hoàn thành việc nhà: ${chore.title}`,
          referenceId: chore.id,
        },
      });

      return updatedChore;
    });
  }

  async submitChore(kidId: string, familyId: string, choreId: string, dto: SubmitChoreDto) {
    const chore = await this.prisma.assignedChore.findFirst({
      where: { id: choreId, familyId, kidId },
    });

    if (!chore) throw new NotFoundException('Chore not found');
    if (chore.status !== ChoreStatus.PENDING) {
      throw new BadRequestException('Chore is not in PENDING status');
    }

    if (chore.requireProof) {
      if (!dto.proofImageUrl) {
        throw new BadRequestException('Proof image is required for this chore');
      }
      
      if (chore.aiReview) {
        // TODO: Gắn luồng AI Review (Gọi AI Service) ở đây sau này
        // Tạm thời nếu aiReview bật nhưng chưa có AI thì chuyển chờ phụ huynh duyệt
      }

      return this.prisma.assignedChore.update({
        where: { id: choreId },
        data: {
          status: ChoreStatus.WAITING_APPROVAL,
          proofImageUrl: dto.proofImageUrl,
        },
      });
    }

    // Nếu không yêu cầu ảnh chứng minh -> Tự động duyệt ngay lập tức
    return this.executeApproveChoreTransaction(chore);
  }

  async reviewChore(parentId: string, familyId: string, choreId: string, dto: ReviewChoreDto) {
    const chore = await this.prisma.assignedChore.findFirst({
      where: { id: choreId, familyId, parentId },
    });

    if (!chore) throw new NotFoundException('Chore not found or access denied');
    if (chore.status !== ChoreStatus.WAITING_APPROVAL) {
      throw new BadRequestException('Chore is not WAITING_APPROVAL');
    }

    if (dto.status === 'APPROVED') {
      return this.executeApproveChoreTransaction(chore);
    } else {
      return this.prisma.assignedChore.update({
        where: { id: choreId },
        data: {
          status: ChoreStatus.REJECTED,
          parentFeedback: dto.parentFeedback,
        },
      });
    }
  }

  async deleteChore(parentId: string, familyId: string, choreId: string) {
    const parent = await this.prisma.user.findFirst({
      where: { id: parentId, familyId, role: Role.PARENT },
    });
    if (!parent) throw new UnauthorizedException('Only parents can delete chores');

    const chore = await this.prisma.assignedChore.findFirst({
      where: { id: choreId, familyId },
    });
    if (!chore) throw new NotFoundException('Chore not found');

    await this.prisma.assignedChore.delete({
      where: { id: choreId },
    });

    return { success: true };
  }
}
