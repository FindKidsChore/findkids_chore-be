import {
  Injectable,
  BadRequestException,
  NotFoundException,
  UnauthorizedException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import {
  UpdateKidProfileDto,
  UpdateFamilyDto,
  CreateFamilyMemberDto,
  FamilyParentProfileDto,
} from './dto/family.dto';
import { AccountStatus, Role, Prisma } from '@prisma/client';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { FamilyMemberAddedEvent } from '../chat/dto/chat.events';
import { prepareProfileDeletion } from './profile-deletion-write';

const parentProfileSelect = {
  id: true,
  familyId: true,
  name: true,
  birthday: true,
  parentAlias: true,
  avatarUrl: true,
  isOwner: true,
  status: true,
  email: true,
} satisfies Prisma.UserSelect;
type ParentProfileRecord = Prisma.UserGetPayload<{
  select: typeof parentProfileSelect;
}>;

@Injectable()
export class FamilyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  private async parentAccount(tx: Prisma.TransactionClient, id: string) {
    const parent = await tx.user.findUnique({
      where: { id, role: Role.PARENT },
      select: parentProfileSelect,
    });
    if (!parent) throw new ForbiddenException();
    return parent;
  }

  private async parentProfileInScope(
    tx: Prisma.TransactionClient,
    actor: ParentProfileRecord,
    targetId: string,
  ) {
    if (actor.id === targetId) return actor;
    if (!actor.familyId)
      throw new NotFoundException('PARENT_PROFILE_NOT_FOUND');
    const target = await tx.user.findUnique({
      where: { id: targetId, familyId: actor.familyId, role: Role.PARENT },
      select: parentProfileSelect,
    });
    if (!target) throw new NotFoundException('PARENT_PROFILE_NOT_FOUND');
    return target;
  }

  private describeParentProfile(
    actor: ParentProfileRecord,
    target: ParentProfileRecord,
  ) {
    const canInvite = actor.isOwner && !target.isOwner && !target.email;
    const canEdit =
      actor.id === target.id ||
      (canInvite && target.status === AccountStatus.PENDING);
    return {
      id: target.id,
      name: target.name,
      birthday: canEdit
        ? (target.birthday?.toISOString().slice(0, 10) ?? null)
        : null,
      parentAlias: target.parentAlias,
      avatarUrl: target.avatarUrl,
      canEdit,
      canInvite,
      canDelete:
        actor.isOwner &&
        !!actor.familyId &&
        (!target.isOwner || actor.id === target.id),
    };
  }

  async getParentProfile(actorId: string, targetId: string) {
    const actor = await this.parentAccount(this.prisma, actorId);
    const target = await this.parentProfileInScope(
      this.prisma,
      actor,
      targetId,
    );
    return this.describeParentProfile(actor, target);
  }

  private parentProfileData(dto: FamilyParentProfileDto) {
    return {
      name: dto.name,
      parentAlias: dto.parentAlias,
      birthday: dto.birthday ? new Date(dto.birthday) : null,
      avatarUrl: dto.avatarUrl,
    };
  }

  async createParentProfile(actorId: string, dto: FamilyParentProfileDto) {
    const { actor, target, familyId } = await this.prisma.$transaction(
      async (tx) => {
        const caller = await this.parentAccount(tx, actorId);
        if (!caller.isOwner || !caller.familyId) throw new ForbiddenException();
        const familyId = caller.familyId;
        await tx.$queryRaw`SELECT "id" FROM "Family" WHERE "id" = ${familyId} FOR UPDATE`;
        const actor = await this.parentAccount(tx, actorId);
        if (!actor.isOwner || actor.familyId !== familyId)
          throw new ForbiddenException();
        const target = await tx.user.create({
          data: { ...this.parentProfileData(dto), familyId, role: Role.PARENT },
          select: parentProfileSelect,
        });
        return { actor, target, familyId };
      },
    );
    this.eventEmitter.emit(
      'family.member.added',
      new FamilyMemberAddedEvent(familyId, target.id),
    );
    return this.describeParentProfile(actor, target);
  }

  async updateParentProfile(
    actorId: string,
    targetId: string,
    dto: FamilyParentProfileDto,
  ) {
    const actor = await this.parentAccount(this.prisma, actorId);
    const target = await this.parentProfileInScope(
      this.prisma,
      actor,
      targetId,
    );
    const { canEdit } = this.describeParentProfile(actor, target);
    if (!canEdit) throw new ForbiddenException();
    const updated = await this.prisma.user.update({
      where: {
        id: target.id,
        role: Role.PARENT,
        familyId: actor.familyId,
        ...(actor.id !== targetId && {
          AND: { status: AccountStatus.PENDING, email: null, isOwner: false },
        }),
      },
      data: this.parentProfileData(dto),
      select: parentProfileSelect,
    });
    return this.describeParentProfile(actor, updated);
  }

  private async lockFamilyForOwner(
    tx: Prisma.TransactionClient,
    actorId: string,
  ) {
    const caller = await this.parentAccount(tx, actorId);
    if (!caller.isOwner || !caller.familyId) throw new ForbiddenException();
    const familyId = caller.familyId;
    await tx.$queryRaw`SELECT "id" FROM "Family" WHERE "id" = ${familyId} FOR UPDATE`;
    const actor = await this.parentAccount(tx, actorId);
    if (!actor.isOwner || actor.familyId !== familyId)
      throw new ForbiddenException();
    return { actor, familyId };
  }

  async deleteParentProfile(actorId: string, targetId: string) {
    return this.prisma.$transaction(async (tx) => {
      const { actor, familyId } = await this.lockFamilyForOwner(tx, actorId);
      const target = await this.parentProfileInScope(tx, actor, targetId);
      // Block new foreign-key references while transferring assigned tasks.
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${target.id} FOR UPDATE`;
      if (actorId !== targetId) {
        if (target.isOwner) throw new ForbiddenException();
        await tx.assignedChore.updateMany({
          where: { familyId, parentId: target.id },
          data: { parentId: actorId },
        });
        await prepareProfileDeletion(tx, targetId, familyId);
        const result = await tx.user.deleteMany({
          where: {
            id: targetId,
            familyId,
            role: Role.PARENT,
            isOwner: false,
          },
        });
        if (!result.count)
          throw new ConflictException('PARENT_PROFILE_CHANGED');
        return { success: true };
      }
      const replacement = await tx.user.findFirst({
        where: {
          familyId,
          role: Role.PARENT,
          id: { not: actorId },
          isVerified: true,
          status: AccountStatus.ACTIVE,
          email: { not: null },
        },
        orderBy: [{ isOwner: 'desc' }, { createdAt: 'asc' }, { id: 'asc' }],
        select: { id: true },
      });
      if (replacement) {
        await tx.assignedChore.updateMany({
          where: { familyId, parentId: actorId },
          data: { parentId: replacement.id },
        });
        await tx.user.update({
          where: { id: replacement.id },
          data: { isOwner: true },
        });
      } else {
        const otherMembers = await tx.user.count({
          where: { familyId, id: { not: actorId } },
        });
        if (otherMembers)
          throw new ConflictException('FAMILY_REQUIRES_ACTIVE_PARENT');
        await prepareProfileDeletion(tx, actorId, familyId, true);
        await tx.family.delete({ where: { id: familyId } });
        return { success: true };
      }
      await prepareProfileDeletion(tx, actorId, familyId);
      await tx.user.delete({
        where: { id: actorId, role: Role.PARENT, familyId },
      });
      return { success: true };
    });
  }

  /**
   * Truy xuất toàn bộ thông tin của Gia đình kèm theo danh sách các thành viên.
   * Chỉ lấy các thông tin an toàn (ẩn mật khẩu, pin).
   * @param familyId ID của gia đình cần lấy thông tin.
   */
  async getFamilyDetails(familyId: string, includeChildBirthday = false) {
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
            allowProofPhotoUpload: true,
            avatarUrl: true,
            birthday: true,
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

    const members = family.users.map(
      ({ parentAlias, birthday, ...member }) => ({
        ...member,
        ...(includeChildBirthday &&
          member.role === Role.KID && {
            birthday: birthday?.toISOString().slice(0, 10) ?? null,
          }),
        displayName:
          member.role === Role.PARENT
            ? (parentAlias ?? member.name)
            : member.name,
      }),
    );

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
    if (!familyId)
      throw new UnauthorizedException('UNAUTHORIZED_ONLY_PARENTS_UPDATE_KID');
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
      where: { id: kidId, familyId, role: Role.KID },
      data: {
        name: dto.fullName,
        avatarUrl: dto.avatarUrl,
        birthday: dto.birthday ? new Date(dto.birthday) : undefined,
        isVoiceOver: dto.isVoiceOver,
        allowProofPhotoUpload: dto.allowProofPhotoUpload,
      },
    });
  }

  /**
   * Phụ huynh xóa hoàn toàn tài khoản của một Trẻ khỏi hệ thống.
   * Quá trình này sẽ trigger "Cascading Delete" trong DB, xóa sạch mọi dữ liệu liên quan.
   * @param parentId ID của phụ huynh (để kiểm tra quyền).
   * @param kidId ID của trẻ cần xóa.
   */
  async deleteKid(parentId: string, kidId: string) {
    return this.prisma.$transaction(async (tx) => {
      const { familyId } = await this.lockFamilyForOwner(tx, parentId);
      const kid = await tx.user.findFirst({
        where: { id: kidId, familyId, role: Role.KID },
        select: { id: true },
      });
      if (!kid) throw new NotFoundException('NOT_FOUND_KID_IN_FAMILY');
      await prepareProfileDeletion(tx, kidId, familyId);
      const { count } = await tx.user.deleteMany({
        where: { id: kidId, familyId, role: Role.KID },
      });
      if (!count) throw new NotFoundException('NOT_FOUND_KID_IN_FAMILY');
      return { success: true };
    });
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
