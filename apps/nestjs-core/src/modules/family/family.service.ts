import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { UpdateKidProfileDto } from './dto/family.dto';
import { Role } from '@prisma/client';

@Injectable()
export class FamilyService {
  constructor(private readonly prisma: PrismaService) {}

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
