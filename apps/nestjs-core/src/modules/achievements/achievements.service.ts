import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { ACHIEVEMENTS, achievementImageUrl } from './achievement.catalog';
import { achievementTotals } from './achievement-recording';
import {
  AchievementCollectionDto,
  AchievementSeenDto,
} from './achievements.dto';

@Injectable()
export class AchievementsService {
  constructor(private readonly prisma: PrismaService) {}

  async collection(
    userId: string,
    familyId: string,
  ): Promise<AchievementCollectionDto> {
    return this.prisma.$transaction(
      async (tx) => {
        const user = await tx.user.findFirst({
          where: { id: userId, familyId, role: 'KID' },
        });
        if (!user) throw new NotFoundException('NOT_FOUND_KID_IN_FAMILY');
        const totals = await achievementTotals(tx, userId);
        const awards = await tx.achievement.findMany({ where: { userId } });
        const items = ACHIEVEMENTS.map((rule) => {
          const award = awards.find((a) => a.badgeType === rule.code);
          const value =
            rule.metric === 'balance' ? user.starBalance : totals[rule.metric];
          return {
            code: rule.code,
            name: rule.name,
            description: rule.description,
            group: rule.group,
            assetKey: rule.assetKey,
            imageUrl: achievementImageUrl(rule.assetKey),
            target: rule.target,
            progress: award
              ? rule.target
              : Math.min(rule.target, Math.max(0, value)),
            unlocked: !!award,
            isNew: !!award && !award.seenAt,
            unlockedAt: award?.unlockedAt.toISOString() ?? null,
          };
        });
        return {
          total: items.length,
          unlockedCount: items.filter((i) => i.unlocked).length,
          items,
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  async seen(
    userId: string,
    familyId: string,
    code: string,
  ): Promise<AchievementSeenDto> {
    if (!ACHIEVEMENTS.some((r) => r.code === code))
      throw new NotFoundException('NOT_FOUND_ACHIEVEMENT');
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findFirst({
        where: { id: userId, familyId, role: 'KID' },
      });
      if (!user) throw new NotFoundException('NOT_FOUND_KID_IN_FAMILY');
      await tx.achievement.updateMany({
        where: { userId, badgeType: code, seenAt: null },
        data: { seenAt: new Date() },
      });
      const award = await tx.achievement.findUnique({
        where: { userId_badgeType: { userId, badgeType: code } },
      });
      if (!award?.seenAt) throw new NotFoundException('NOT_FOUND_ACHIEVEMENT');
      return { code, seenAt: award.seenAt.toISOString() };
    });
  }
}
