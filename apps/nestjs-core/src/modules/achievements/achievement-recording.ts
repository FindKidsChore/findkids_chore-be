import { Prisma, AssignedChore } from '@prisma/client';
import { ACHIEVEMENTS } from './achievement.catalog';

export async function achievementTotals(
  tx: Prisma.TransactionClient,
  userId: string,
) {
  const aggregate = await tx.achievementContribution.aggregate({
    where: { userId },
    _sum: {
      completed: true,
      morning: true,
      evening: true,
      earned: true,
      purchases: true,
    },
    _max: { balance: true },
  });
  return {
    completed: aggregate._sum.completed ?? 0,
    morning: aggregate._sum.morning ?? 0,
    evening: aggregate._sum.evening ?? 0,
    earned: aggregate._sum.earned ?? 0,
    purchases: aggregate._sum.purchases ?? 0,
    balance: aggregate._max.balance ?? 0,
  };
}

// Must be called inside the source transaction, after updating/locking the user's wallet.
export async function recordAchievement(
  tx: Prisma.TransactionClient,
  userId: string,
  familyId: string,
  contribution: Omit<Prisma.AchievementContributionCreateManyInput, 'userId'>,
  historical = false,
) {
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
  const inserted = await tx.achievementContribution.createMany({
    data: { ...contribution, userId },
    skipDuplicates: true,
  });
  if (!inserted.count) return;
  const totals = await achievementTotals(tx, userId);
  const now = new Date();
  await tx.achievementNotice.create({
    data: {
      userId,
      familyId,
      pushQueuedAt: now,
    },
  });
  for (const rule of ACHIEVEMENTS) {
    if (totals[rule.metric] < rule.target) continue;
    const unlocked = await tx.achievement.createMany({
      data: {
        userId,
        badgeType: rule.code,
        ruleVersion: 1,
        evidence: {
          eventKey: contribution.eventKey,
          value: totals[rule.metric],
          target: rule.target,
        },
      },
      skipDuplicates: true,
    });
    if (unlocked.count)
      await tx.achievementNotice.create({
        data: {
          userId,
          familyId,
          code: rule.code,
          ...(historical ? { pushQueuedAt: now } : {}),
        },
      });
  }
}

export function choreAchievementEvidence(chore: AssignedChore, at?: Date) {
  const submittedAt = at ?? chore.submittedAt;
  const deadline = at
    ? (chore.retryDueDate ?? chore.dueDate)
    : chore.submittedDeadline;
  const period = at ? chore.timeOfDay : chore.submittedPeriod;
  const onTime = !!submittedAt && !!deadline && submittedAt <= deadline;
  return {
    eventKey: `chore:${chore.id}`,
    completed: 1,
    morning: onTime && period === 'MORNING' ? 1 : 0,
    evening: onTime && period === 'EVENING' ? 1 : 0,
    evidence: {
      choreId: chore.id,
      submittedAt: submittedAt?.toISOString() ?? null,
      deadline: deadline?.toISOString() ?? null,
      period: period ?? null,
    },
  };
}
