// Idempotent replay of provable history. Default is read-only; never prints identities.
const path = require("node:path");
require("dotenv").config({ quiet: true });
require("ts-node").register({
  project: path.resolve(__dirname, "../apps/nestjs-core/tsconfig.json"),
  transpileOnly: true,
});
const { PrismaClient } = require("@prisma/client");
const {
  recordAchievement,
  choreAchievementEvidence,
} = require("../apps/nestjs-core/src/modules/achievements/achievement-recording");

async function backfill(prisma, apply = false) {
  const stats = {
    kids: 0,
    approvedChores: 0,
    earnedTransactions: 0,
    legacyPurchasesWithoutProof: 0,
    missingSubmissionSnapshot: 0,
    apply,
  };
  let cursor;
  for (;;) {
    const kids = await prisma.user.findMany({
      where: { role: "KID", familyId: { not: null } },
      select: { id: true, familyId: true },
      orderBy: { id: "asc" },
      take: 50,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    if (!kids.length) break;
    for (const kid of kids) {
      await prisma.$transaction(
        async (tx) => {
          // Same lock order as live wallet operations; late approvals are replay-safe.
          const [wallet] =
            await tx.$queryRaw`SELECT "starBalance" FROM "User" WHERE id = ${kid.id} FOR UPDATE`;
          if (!wallet) return;
          stats.kids++;
          const chores = await tx.assignedChore.findMany({
            where: { kidId: kid.id, status: "APPROVED" },
          });
          const earned = await tx.transaction.findMany({
            where: { userId: kid.id, type: "EARN", amount: { gt: 0 } },
          });
          stats.approvedChores += chores.length;
          stats.earnedTransactions += earned.length;
          stats.legacyPurchasesWithoutProof += await tx.inventory.count({
            where: {
              userId: kid.id,
              NOT: {
                id: {
                  in: (
                    await tx.achievementContribution.findMany({
                      where: { userId: kid.id, purchases: { gt: 0 } },
                      select: { eventKey: true },
                    })
                  ).map((c) => c.eventKey.replace(/^purchase:/, "")),
                },
              },
            },
          });
          for (const chore of chores) {
            if (!chore.submittedDeadline || !chore.submittedPeriod)
              stats.missingSubmissionSnapshot++;
            if (apply)
              await recordAchievement(
                tx,
                kid.id,
                kid.familyId,
                choreAchievementEvidence(chore),
                true,
              );
          }
          for (const entry of earned) {
            if (apply)
              await recordAchievement(
                tx,
                kid.id,
                kid.familyId,
                { eventKey: `ledger:${entry.id}`, earned: entry.amount },
                true,
              );
          }
          // Current wallet is reliable; past maxima cannot be guessed from incomplete ledgers.
          if (apply)
            await recordAchievement(
              tx,
              kid.id,
              kid.familyId,
              { eventKey: "backfill:wallet:v1", balance: wallet.starBalance },
              true,
            );
        },
        { timeout: 120000 },
      );
    }
    cursor = kids[kids.length - 1].id;
  }
  return stats;
}
module.exports = { backfill };
if (require.main === module) {
  const apply = process.argv.includes("--apply");
  const url = new URL(process.env.DATABASE_URL);
  if (
    apply &&
    (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
      process.env.NODE_ENV === "production")
  ) {
    console.error("Apply is restricted to local non-production databases.");
    process.exitCode = 1;
  } else {
    const prisma = new PrismaClient({ log: [] });
    backfill(prisma, apply)
      .then((s) => console.log(JSON.stringify(s)))
      .catch(() => {
        console.error(
          "Achievement replay failed; inspect database availability/migrations.",
        );
        process.exitCode = 1;
      })
      .finally(() => prisma.$disconnect());
  }
}
