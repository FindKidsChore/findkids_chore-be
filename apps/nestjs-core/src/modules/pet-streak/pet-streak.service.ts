import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../shared/prisma/prisma.service';
import {
  calendarDay,
  describePet,
  familyTimeZone,
  petState,
  RESTORE_LIMIT,
} from './pet-streak.rules';
import { lockPetStreak } from './pet-streak-write';

@Injectable()
export class PetStreakService {
  constructor(private readonly prisma: PrismaService) {}

  private async zone(tx: Prisma.TransactionClient, familyId: string) {
    const family = await tx.family.findUnique({
      where: { id: familyId },
      select: { settings: true },
    });
    return familyTimeZone(family?.settings);
  }

  getStatus(kidId: string, familyId: string) {
    return this.prisma.$transaction(
      async (tx) => {
        const zone = await this.zone(tx, familyId);
        const progress = await tx.petStreak.findUnique({
          where: { kidId },
          include: { days: { orderBy: { day: 'asc' }, select: { day: true } } },
        });
        return {
          name: progress?.name ?? null,
          ...describePet(
            progress,
            progress?.days.map(({ day }) => day) ?? [],
            new Date(),
            zone,
          ),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async rename(kidId: string, name: string) {
    await this.prisma.petStreak.upsert({
      where: { kidId },
      create: { kidId, name },
      update: { name },
      select: { kidId: true },
    });
    return { name };
  }

  restore(kidId: string, familyId: string) {
    return this.prisma.$transaction(async (tx) => {
      const progress = await lockPetStreak(tx, kidId);
      const now = new Date();
      if (petState(progress, now) !== 'LOST') {
        throw new ConflictException('PET_NOT_READY_TO_RESTORE');
      }

      const zone = await this.zone(tx, familyId);
      const month = calendarDay(now, zone).slice(0, 7);
      const used = progress.restoreMonth === month ? progress.restoresUsed : 0;
      if (used >= RESTORE_LIMIT) {
        throw new ConflictException('PET_RESTORE_LIMIT_REACHED');
      }

      const updated = await tx.petStreak.update({
        where: { kidId },
        data: {
          lastActivityAt: now,
          lostAt: null,
          restoreMonth: month,
          restoresUsed: used + 1,
        },
        include: { days: { orderBy: { day: 'asc' }, select: { day: true } } },
      });
      return {
        name: updated.name,
        ...describePet(
          updated,
          updated.days.map(({ day }) => day),
          now,
          zone,
        ),
      };
    });
  }
}
