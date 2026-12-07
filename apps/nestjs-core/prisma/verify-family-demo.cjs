'use strict';
const fs = require('node:fs');
const { PrismaClient, Prisma } = require('@prisma/client');
const {
  CAMPAIGN,
  FROM,
  TO,
  instant,
  endOfDay,
} = require('./seed-family-demo.cjs');

async function verify(prisma, backupFile) {
  const b = JSON.parse(fs.readFileSync(backupFile, 'utf8'));
  if (b.campaign !== CAMPAIGN) throw new Error('Wrong recovery manifest.');
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SET TRANSACTION READ ONLY`;
      const marker = await tx.choreAssignmentBatch.findUnique({
        where: {
          familyId_parentId_requestId: {
            familyId: b.familyId,
            parentId: b.parentId,
            requestId: CAMPAIGN,
          },
        },
      });
      if (marker?.payloadHash !== b.fingerprint)
        throw new Error('Seed marker missing or mismatched.');
      const chores = await tx.assignedChore.findMany({
        where: { familyId: b.familyId, id: { in: b.chores.map((c) => c.id) } },
      });
      if (chores.length !== b.chores.length)
        throw new Error('Some demo tasks are missing.');
      const ledger = await tx.transaction.findMany({
        where: {
          familyId: b.familyId,
          referenceId: { in: chores.map((c) => c.id) },
        },
      });
      const historical = chores.filter((c) => c.status === 'APPROVED');
      if (
        ledger.length !== historical.length ||
        historical.some((c) => {
          const entries = ledger.filter((t) => t.referenceId === c.id);
          return (
            entries.length !== 1 ||
            entries[0].type !== 'EARN' ||
            entries[0].amount !== c.starsReward ||
            entries[0].userId !== c.kidId
          );
        })
      )
        throw new Error('Approved chores and Ledger do not reconcile.');
      const kids = await tx.user.findMany({
        where: {
          familyId: b.familyId,
          id: { in: [b.existingKidId, ...b.profiles.map((p) => p.id)] },
        },
        select: { id: true, starBalance: true, totalStarsEarned: true },
      });
      if (kids.length !== 3) throw new Error('Expected three demo children.');
      const children = kids.map((kid) => {
        const earned = ledger
          .filter((t) => t.userId === kid.id)
          .reduce((n, t) => n + t.amount, 0);
        const initial =
          kid.id === b.existingKidId
            ? b.existingCounters
            : { starBalance: 0, totalStarsEarned: 0 };
        const rows = chores.filter(
          (c) =>
            c.kidId === kid.id &&
            c.baseChoreId &&
            c.dueDate <= endOfDay(TO, 'Asia/Ho_Chi_Minh'),
        );
        return {
          profile:
            kid.id === b.existingKidId
              ? 'existing'
              : kid.id === b.profiles[0].id
                ? 'minh-anh'
                : 'bao-an',
          historicalAdded: rows.length,
          approvedAdded: rows.filter((c) => c.status === 'APPROVED').length,
          starsAdded: earned,
          balance: kid.starBalance,
          totalStarsEarned: kid.totalStarsEarned,
          balancesMatch:
            kid.starBalance === initial.starBalance + earned &&
            kid.totalStarsEarned === initial.totalStarsEarned + earned,
        };
      });
      if (children.some((c) => !c.balancesMatch))
        throw new Error(
          'Balances differ from the seed snapshot. Review concurrent activity.',
        );
      return {
        state: 'verified',
        campaign: CAMPAIGN,
        ledgerMatches: true,
        children,
      };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
}

async function verifyStatistics(prisma, backupFile) {
  const b = JSON.parse(fs.readFileSync(backupFile, 'utf8'));
  const dist = process.env.FAMILY_DEMO_CORE_DIST || '../dist/src';
  const { resolve } = require('node:path');
  const { ChildStatisticsService } = require(
    resolve(__dirname, dist, 'modules/analytics/child-statistics.service.js'),
  );
  const { AnalyticsService } = require(
    resolve(__dirname, dist, 'modules/analytics/analytics.service.js'),
  );
  const childService = new ChildStatisticsService(prisma);
  const analytics = new AnalyticsService(prisma, {});
  const summaries = [];
  for (const kidId of [b.existingKidId, ...b.profiles.map((p) => p.id)]) {
    const summary = await childService.getSummary(b.familyId, kidId, {
      from: FROM,
      to: TO,
    });
    const counts = await prisma.assignedChore.groupBy({
      by: ['status'],
      where: {
        familyId: b.familyId,
        kidId,
        baseChoreId: { not: null },
        dueDate: {
          gte: instant(FROM, 0, 0, summary.timeZone),
          lte: endOfDay(TO, summary.timeZone),
        },
      },
      _count: true,
    });
    const seededCount = counts.reduce((n, c) => n + c._count, 0);
    if (
      summary.summary.total < seededCount ||
      summary.summary.completed <
        counts
          .filter((c) => c.status === 'APPROVED')
          .reduce((n, c) => n + c._count, 0)
    )
      throw new Error('Child statistics omit seeded occurrences.');
    summaries.push({
      profile:
        kidId === b.existingKidId
          ? 'existing'
          : kidId === b.profiles[0].id
            ? 'minh-anh'
            : 'bao-an',
      ...summary.summary,
      tasks: summary.tasks.length,
      starsEarned: summary.stars.earned,
      weekdaysWithData: summary.weekdays.filter((d) => d.total).length,
    });
  }
  const productivity = await analytics.getProductivity(b.familyId, 'MONTH');
  const cashflow = await analytics.getCashflow(b.familyId, 'MONTH');
  return {
    state: 'statistics-verified',
    children: summaries,
    monthlyChildren: productivity.childrenStats.map((c, i) => ({
      profile: i + 1,
      completionRate: c.completionRate,
      completed: c.tasksCompleted,
      trend: c.trendDirection,
    })),
    monthlyEarned: cashflow.totalStarsEarned,
  };
}

if (require.main === module) {
  const prisma = new PrismaClient({ log: [] });
  (async () => {
    console.log(JSON.stringify(await verify(prisma, process.argv[2])));
    console.log(
      JSON.stringify(await verifyStatistics(prisma, process.argv[2])),
    );
  })()
    .catch(() => {
      console.error(
        'Verification failed. No credentials or user records logged.',
      );
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
module.exports = { verify, verifyStatistics };
