import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { UpdateKidProfileDto, UpdateFamilyDto } from './dto/family.dto';
import { Role } from '@prisma/client';

@Injectable()
export class FamilyService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Truy xuất toàn bộ thông tin của Gia đình kèm theo danh sách các thành viên.
   * Chỉ lấy các thông tin an toàn (ẩn mật khẩu, pin).
   * @param familyId ID của gia đình cần lấy thông tin.
   */
  async getFamilyDetails(familyId: string) {
    const family = await this.prisma.family.findUnique({
      where: { id: familyId },
      include: {
        users: {
          select: {
            id: true,
            name: true,
            role: true,
            avatarUrl: true,
            level: true,
            starBalance: true,
            totalStarsEarned: true,
          },
        },
      },
    });

    if (!family) throw new NotFoundException('Family not found');
    return family;
  }

  /**
   * Phụ huynh cập nhật hồ sơ của Trẻ (Tên, Ảnh đại diện).
   * @param parentId ID của phụ huynh (để kiểm tra quyền).
   * @param familyId ID của gia đình.
   * @param kidId ID của trẻ cần cập nhật.
   * @param dto Dữ liệu cập nhật.
   */
  async updateKidProfile(
    parentId: string,
    familyId: string,
    kidId: string,
    dto: UpdateKidProfileDto,
  ) {
    // Check authorization (only parent of the same family)
    const parent = await this.prisma.user.findFirst({
      where: { id: parentId, familyId, role: Role.PARENT },
    });
    if (!parent)
      throw new UnauthorizedException('Only parents can update kid profiles');

    const kid = await this.prisma.user.findFirst({
      where: { id: kidId, familyId, role: Role.KID },
    });
    if (!kid) throw new NotFoundException('Kid not found in this family');

    return this.prisma.user.update({
      where: { id: kidId },
      data: {
        name: dto.fullName !== undefined ? dto.fullName : undefined,
        avatarUrl: dto.avatarUrl !== undefined ? dto.avatarUrl : undefined,
      },
    });
  }

  /**
   * Phụ huynh xóa hoàn toàn tài khoản của một Trẻ khỏi hệ thống.
   * Quá trình này sẽ trigger "Cascading Delete" trong DB, xóa sạch mọi dữ liệu liên quan.
   * @param parentId ID của phụ huynh (để kiểm tra quyền).
   * @param familyId ID của gia đình.
   * @param kidId ID của trẻ cần xóa.
   */
  async deleteKid(parentId: string, familyId: string, kidId: string) {
    // Check authorization
    const parent = await this.prisma.user.findFirst({
      where: { id: parentId, familyId, role: Role.PARENT },
    });
    if (!parent)
      throw new UnauthorizedException('Only parents can delete kid profiles');

    const kid = await this.prisma.user.findFirst({
      where: { id: kidId, familyId, role: Role.KID },
    });
    if (!kid) throw new NotFoundException('Kid not found in this family');

    // Hard delete (cascade deletes chores/transactions because of onDelete: Cascade in prisma)
    await this.prisma.user.delete({ where: { id: kidId } });
    return { success: true };
  }

  /**
   * Phụ huynh cập nhật cài đặt Family (đổi tên...)
   */
  async updateFamilyDetails(parentId: string, familyId: string, dto: UpdateFamilyDto) {
    const parent = await this.prisma.user.findFirst({
      where: { id: parentId, familyId, role: Role.PARENT },
    });
    if (!parent) throw new UnauthorizedException('Only parents can update family details');

    return this.prisma.family.update({
      where: { id: familyId },
      data: {
        name: dto.name,
      },
    });
  }

  /**
   * Phụ huynh tự chủ động rời khỏi Family
   */
  async leaveFamily(parentId: string, familyId: string) {
    const parent = await this.prisma.user.findFirst({
      where: { id: parentId, familyId, role: Role.PARENT },
    });
    if (!parent) throw new UnauthorizedException('User is not a parent of this family');

    // Tìm Parent còn lại để bàn giao quyền
    const otherParent = await this.prisma.user.findFirst({
      where: { familyId, role: Role.PARENT, id: { not: parentId } },
      orderBy: { createdAt: 'asc' }, // Ưu tiên Parent 1 (người tạo trước)
    });

    if (!otherParent) {
      throw new UnauthorizedException('You are the only parent left. You cannot leave the family without deleting it.');
    }

    return this.prisma.$transaction(async (tx) => {
      // 1. Xóa các Chore PENDING, REJECTED, OVERDUE do parent này tạo
      await tx.assignedChore.deleteMany({
        where: {
          parentId,
          familyId,
          status: { in: ['PENDING', 'REJECTED', 'OVERDUE'] }
        }
      });

      // 2. Chuyển quyền xử lý các Chore PENDING_APPROVAL sang cho Parent khác
      await tx.assignedChore.updateMany({
        where: {
          parentId,
          familyId,
          status: 'PENDING_APPROVAL'
        },
        data: {
          parentId: otherParent.id
        }
      });

      // (Các chore COMPLETED tự động giữ nguyên do liên kết parentId vẫn hợp lệ nếu dùng SetNull hoặc không có action xóa DB?
      // Wait, Schema says: parent User @relation("ParentChores", fields: [parentId], references: [id], onDelete: Cascade)
      // Nếu ta xóa User (parent này), CASCADE sẽ xóa sạch mọi Chore do parent này giao! Bao gồm cả COMPLETED.
      // Điều này sẽ làm mất lịch sử làm việc của trẻ. Để giữ lịch sử, ta phải đổi parentId của các chore COMPLETED sang otherParent luôn, hoặc SetNull.
      // Vì schema yêu cầu parentId không được null, ta sẽ gán cho otherParent.
      await tx.assignedChore.updateMany({
        where: {
          parentId,
          familyId,
          status: 'COMPLETED'
        },
        data: {
          parentId: otherParent.id
        }
      });

      // Tương tự với các baseChoreId/template (nếu có):
      await tx.assignedChore.updateMany({
        where: {
          parentId,
          familyId,
          repeatSchedule: { not: null }
        },
        data: {
          parentId: otherParent.id
        }
      });

      // Cuối cùng, xóa tài khoản của Parent này (sẽ kích hoạt trigger xóa/cascading các thứ còn lại)
      await tx.user.delete({
        where: { id: parentId }
      });

      return { success: true, message: 'You have left the family successfully.' };
    });
  }
}
