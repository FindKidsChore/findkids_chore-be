import { Prisma } from '@prisma/client';
import {
  calendarDay,
  familyTimeZone,
  LOST_AFTER_MS,
  streakLengths,
} from './pet-streak.rules';

export async function getPetSubmissionDay(
  tx: Prisma.TransactionClient,
  familyId: string,
  at: Date,
) {
  const family = await tx.family.findUnique({
    where: { id: familyId },
    select: { settings: true },
  });
  return calendarDay(at, familyTimeZone(family?.settings));
}

// A per-kid row lock serializes submissions, approvals and restores, including
// concurrent first writes. All writers use this same lock inside their transaction.
export async function lockPetStreak(
  tx: Prisma.TransactionClient,
  kidId: string,
) {
  await tx.petStreak.createMany({ data: { kidId }, skipDuplicates: true });
  await tx.$queryRaw`SELECT "kidId" FROM "PetStreak" WHERE "kidId" = ${kidId} FOR UPDATE`;
  return tx.petStreak.findUniqueOrThrow({ where: { kidId } });
}

export async function recordPetTask(
  tx: Prisma.TransactionClient,
  kidId: string,
  submission: { day: string; at?: Date },
  approved: boolean,
) {
  const progress = await lockPetStreak(tx, kidId);
  const { at, day } = submission;
  if (at && (!progress.lastActivityAt || at > progress.lastActivityAt)) {
    // Once Bông has left, later task submissions cannot silently revive it.
    const leftAt = progress.lastActivityAt
      ? progress.lastActivityAt.getTime() + LOST_AFTER_MS
      : Infinity;
    const lostAt =
      progress.lostAt ??
      (progress.bestStreak >= 3 && at.getTime() >= leftAt
        ? new Date(leftAt)
        : null);
    await tx.petStreak.update({
      where: { kidId },
      data: { lastActivityAt: at, lostAt },
    });
  }
  if (!approved) return;
  const inserted = await tx.petStreakDay.createMany({
    data: { kidId, day },
    skipDuplicates: true,
  });
  if (!inserted.count) return;
  const days = await tx.petStreakDay.findMany({
    where: { kidId },
    orderBy: { day: 'asc' },
    select: { day: true },
  });
  // A late approval can join two previously separate streaks.
  const { best } = streakLengths(
    days.map((entry) => entry.day),
    days.at(-1)?.day ?? day,
  );
  if (best > progress.bestStreak) {
    await tx.petStreak.update({ where: { kidId }, data: { bestStreak: best } });
  }
}
