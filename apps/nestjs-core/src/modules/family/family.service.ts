import {
  Injectable,
  BadRequestException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import {
  UpdateKidProfileDto,
  UpdateFamilyDto,
  CreateFamilyMemberDto,
} from './dto/family.dto';
import { Role, Prisma } from '@prisma/client';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { FamilyMemberAddedEvent } from '../chat/dto/chat.events';

@Injectable()
export class FamilyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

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
            parentAlias: true,
            role: true,
            status: true,
            isVoiceOver: true,
            avatarUrl: true,
            level: true,
            starBalance: true,
            totalStarsEarned: true,
            isOwner: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!family) throw new NotFoundException('NOT_FOUND_FAMILY');

    const members = family.users.map(({ parentAlias, ...member }) => ({
      ...member,
      displayName:
        member.role === Role.PARENT
          ? (parentAlias ?? member.name)
          : member.name,
    }));

    return {
      ...family,
      users: members,
      members,
    };
  }

  /**
   * Phụ huynh tạo mới một thành viên (Profile) trong gia đình.
   * Dùng để khởi tạo trước tài khoản (Kid/Parent) trước khi cấp mã mời.
   */
  async addFamilyMember(
    parentId: string,
    familyId: string,
    dto: CreateFamilyMemberDto,
  ) {
    const parent = await this.prisma.user.findFirst({
      where: { id: parentId, familyId, role: Role.PARENT },
    });
    if (!parent)
      throw new UnauthorizedException(
        'UNAUTHORIZED_ONLY_PARENTS_CAN_CREATE_MEMBER',
      );

    if (dto.parentAlias && dto.role !== Role.KID) {
      throw new BadRequestException('PARENT_ALIAS_REQUIRES_KID_PROFILE');
    }

    const member = {
      data: {
        name: dto.name,
        role: dto.role,
        birthday: new Date(dto.birthday),
        avatarUrl: dto.avatarUrl ?? null,
        familyId,
      },
      select: {
        id: true,
        name: true,
        role: true,
        avatarUrl: true,
        starBalance: true,
      },
    } satisfies Prisma.UserCreateArgs;
    const newMember = dto.parentAlias
      ? (
          await this.prisma.$transaction([
            this.prisma.user.update({
              where: { id: parentId, familyId, role: Role.PARENT },
              data: { parentAlias: dto.parentAlias },
              select: { id: true },
            }),
            this.prisma.user.create(member),
          ])
        )[1]
      : await this.prisma.user.create(member);

    // Bắn sự kiện thêm Member để tự động cho vào Chat Group
    this.eventEmitter.emit(
      'family.member.added',
      new FamilyMemberAddedEvent(familyId, newMember.id),
    );

    return newMember;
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
      throw new UnauthorizedException('UNAUTHORIZED_ONLY_PARENTS_UPDATE_KID');

    const kid = await this.prisma.user.findFirst({
      where: { id: kidId, familyId, role: Role.KID },
    });
    if (!kid) throw new NotFoundException('NOT_FOUND_KID_IN_FAMILY');

    return this.prisma.user.update({
      where: { id: kidId },
      data: {
        name: dto.fullName !== undefined ? dto.fullName : undefined,
        avatarUrl: dto.avatarUrl !== undefined ? dto.avatarUrl : undefined,
        isVoiceOver:
          (dto as any).isVoiceOver !== undefined
            ? (dto as any).isVoiceOver
            : undefined,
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
      throw new UnauthorizedException('UNAUTHORIZED_ONLY_PARENTS_DELETE_KID');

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
  async updateFamilyDetails(
    parentId: string,
    familyId: string,
    dto: UpdateFamilyDto,
  ) {
    const parent = await this.prisma.user.findFirst({
      where: { id: parentId, familyId, role: Role.PARENT },
    });
    if (!parent)
      throw new UnauthorizedException(
        'UNAUTHORIZED_ONLY_PARENTS_UPDATE_FAMILY',
      );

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
    if (!parent) throw new UnauthorizedException('UNAUTHORIZED_NOT_A_PARENT');

    const otherParent = await this.prisma.user.findFirst({
      where: { familyId, role: Role.PARENT, id: { not: parentId } },
      orderBy: { createdAt: 'asc' }, // Ưu tiên Parent 1 (người tạo trước)
    });

    return this.prisma.$transaction(async (tx) => {
      if (!otherParent) {
        // Nếu không còn phụ huynh nào, xóa gia đình
        await tx.family.delete({
          where: { id: familyId },
        });
        await tx.user.update({
          where: { id: parentId },
          data: { familyId: null },
        });
        return {
          success: true,
          message: 'Gia đình đã bị xóa do không còn phụ huynh nào.',
        };
      }

      // 1. Xóa các Chore PENDING, REJECTED do parent này tạo
      await tx.assignedChore.deleteMany({
        where: {
          parentId,
          familyId,
          status: { in: ['PENDING', 'REJECTED'] },
        },
      });

      // 2. Chuyển quyền xử lý các Chore WAITING_APPROVAL sang cho Parent khác
      await tx.assignedChore.updateMany({
        where: {
          parentId,
          familyId,
          status: 'WAITING_APPROVAL',
        },
        data: {
          parentId: otherParent.id,
        },
      });

      // 3. Đổi chủ chore APPROVED để giữ lịch sử
      await tx.assignedChore.updateMany({
        where: {
          parentId,
          familyId,
          status: 'APPROVED',
        },
        data: {
          parentId: otherParent.id,
        },
      });

      // Tương tự với các baseChoreId/template (nếu có):
      await tx.assignedChore.updateMany({
        where: {
          parentId,
          familyId,
          repeatSchedule: { not: Prisma.DbNull },
        },
        data: {
          parentId: otherParent.id,
        },
      });

      // Cập nhật tài khoản của Parent này thành không có gia đình
      await tx.user.update({
        where: { id: parentId },
        data: { familyId: null },
      });

      return {
        success: true,
        message: 'You have left the family successfully.',
      };
    });
  }
}
