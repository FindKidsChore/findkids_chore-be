import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { UpdateKidProfileDto } from './dto/family.dto';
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
}
