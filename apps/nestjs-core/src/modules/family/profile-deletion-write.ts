import { Prisma } from '@prisma/client';

export async function prepareProfileDeletion(
  tx: Prisma.TransactionClient,
  userId: string,
  familyId: string,
  deleteFamily = false,
) {
  const user = await tx.user.findUniqueOrThrow({
    where: { id: userId },
    select: { avatarUrl: true },
  });
  const chores = await tx.assignedChore.findMany({
    where: deleteFamily ? { familyId } : { kidId: userId },
    select: { id: true, imageUrl: true, proofImageUrl: true },
  });
  const choreIds = chores.map((c) => c.id);
  const calls = await tx.callLog.findMany({
    where: deleteFamily
      ? { familyId }
      : {
          familyId,
          OR: [
            { callerId: userId },
            { targetUserIds: { has: userId } },
            { participantUserIds: { has: userId } },
          ],
        },
    select: { callId: true, threadId: true },
  });
  // A kid-specific reward may have been acquired by another member in older data.
  // Keep that item as a family reward so their Inventory does not cascade away.
  if (!deleteFamily)
    await tx.shopItem.updateMany({
      where: {
        targetKidId: userId,
        inventory: { some: { userId: { not: userId } } },
      },
      data: { targetKidId: null },
    });
  await tx.choreReminderDelivery.deleteMany({
    where: { choreId: { in: choreIds } },
  });
  const sourceFilters: Prisma.ChoreOverdueNoticeWhereInput[] = choreIds.map(
    (id) => ({ payload: { path: ['choreId'], equals: id } }),
  );
  await tx.choreOverdueNotice.deleteMany({
    where: deleteFamily
      ? { familyId }
      : {
          OR: [
            { userId },
            { payload: { path: ['kidId'], equals: userId } },
            ...sourceFilters,
          ],
        },
  });
  await tx.profileDeletion.create({
    data: {
      userId,
      familyId,
      deleteFamily,
      manifest: {
        choreIds,
        calls,
        media: [
          user.avatarUrl,
          ...chores.flatMap((c) => [c.imageUrl, c.proofImageUrl]),
        ]
          .filter((url): url is string => !!url)
          .flatMap((raw) => {
            try {
              const url = new URL(raw);
              return [`${url.origin}${url.pathname}`];
            } catch {
              return [];
            }
          }),
      },
    },
  });
}
