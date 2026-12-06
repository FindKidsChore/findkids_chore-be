import type { PrismaClient } from '@prisma/client';
import { choreTemplateCatalog } from './chore-template-catalog';
import { rewardTemplateCatalog } from './reward-template-catalog';

/** Insert missing catalog IDs without changing existing template data. */
export async function ensureTemplateCatalogs(
  prisma: Pick<PrismaClient, '$transaction'>,
) {
  return prisma.$transaction(async (tx) => {
    const [chores, rewards] = await Promise.all([
      tx.taskTemplate.findMany({
        where: { id: { in: choreTemplateCatalog.map((item) => item.id) } },
        select: { id: true },
      }),
      tx.rewardTemplate.findMany({
        where: { id: { in: rewardTemplateCatalog.map((item) => item.id) } },
        select: { id: true },
      }),
    ]);
    const choreIds = new Set(chores.map((item) => item.id));
    const rewardIds = new Set(rewards.map((item) => item.id));
    const missingChores = choreTemplateCatalog
      .filter((item) => !choreIds.has(item.id))
      .map((item) => ({ ...item, aiChoreType: item.aiChoreType ?? null }));
    const missingRewards = rewardTemplateCatalog.filter(
      (item) => !rewardIds.has(item.id),
    );

    // PostgreSQL's unique IDs arbitrate concurrent application startups.
    const insertedChores = missingChores.length
      ? await tx.taskTemplate.createMany({
          data: missingChores,
          skipDuplicates: true,
        })
      : { count: 0 };
    const insertedRewards = missingRewards.length
      ? await tx.rewardTemplate.createMany({
          data: missingRewards,
          skipDuplicates: true,
        })
      : { count: 0 };

    return {
      choreTemplates: insertedChores.count,
      rewardTemplates: insertedRewards.count,
    };
  });
}
