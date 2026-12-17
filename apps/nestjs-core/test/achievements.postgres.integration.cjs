const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const root = path.resolve(__dirname, '../../..');
require('dotenv').config({ path: path.join(root, '.env'), quiet: true });
require('ts-node').register({
  project: path.join(root, 'apps/nestjs-core/tsconfig.json'),
  transpileOnly: true,
});
const { PrismaClient } = require('@prisma/client');
const {
  recordAchievement,
} = require('../src/modules/achievements/achievement-recording');
const {
  AchievementsService,
} = require('../src/modules/achievements/achievements.service');
const { ChoreService } = require('../src/modules/chore/chore.service');
const { LedgerService } = require('../src/modules/ledger/ledger.service');
const { ShopService } = require('../src/modules/shop/shop.service');
const { backfill } = require('../../../scripts/backfill-achievements.cjs');

test(
  'PostgreSQL: migration, concurrent awards, wallet/purchase transactions, replay and family scope',
  { timeout: 120000 },
  async () => {
    const url = new URL(process.env.DATABASE_URL);
    assert.ok(
      ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname),
      'Only a local PostgreSQL fixture is permitted',
    );
    const schema = 'achievements_fixture_' + randomUUID().replaceAll('-', '');
    url.searchParams.set('schema', schema);
    const prisma = new PrismaClient({ datasourceUrl: url.toString(), log: [] });
    const cli = spawnSync(
      process.execPath,
      [
        path.join(root, 'node_modules/prisma/build/index.js'),
        'db',
        'push',
        '--skip-generate',
        '--schema',
        path.join(root, 'apps/nestjs-core/prisma/schema.prisma'),
      ],
      {
        cwd: root,
        env: { ...process.env, DATABASE_URL: url.toString() },
        encoding: 'utf8',
        timeout: 60000,
      },
    );
    try {
      assert.equal(
        cli.status,
        0,
        'Fixture schema must initialize successfully: ' +
          (cli.stderr || '')
            .replaceAll(url.toString(), '[database]')
            .slice(-2200),
      );
      const family = await prisma.family.create({
        data: { name: 'Achievement fixture' },
      });
      const parent = await prisma.user.create({
        data: {
          familyId: family.id,
          name: 'Parent fixture',
          role: 'PARENT',
          deviceTokens: [],
        },
      });
      const kid = await prisma.user.create({
        data: {
          familyId: family.id,
          name: 'Kid fixture',
          role: 'KID',
          deviceTokens: [],
          starBalance: 490,
        },
      });
      // Reconstruct the previous achievement schema only inside the disposable fixture,
      // then execute the exact new migration, including duplicate historical grants.
      for (const sql of [
        'DROP TABLE "AchievementNotice"',
        'DROP TABLE "AchievementContribution"',
        'DROP INDEX "Achievement_userId_badgeType_key"',
        'ALTER TABLE "Achievement" DROP COLUMN "seenAt", DROP COLUMN "ruleVersion", DROP COLUMN "evidence"',
        'ALTER TABLE "AssignedChore" DROP COLUMN "submittedDeadline", DROP COLUMN "submittedPeriod"',
      ])
        await prisma.$executeRawUnsafe(sql);
      await prisma.$executeRaw`INSERT INTO "Achievement" (id, "userId", "badgeType", "unlockedAt") VALUES
      ('legacy-early', ${kid.id}, '7_DAYS_STREAK', '2026-01-01'), ('legacy-late', ${kid.id}, '7_DAYS_STREAK', '2026-02-01')`;
      const migration = fs.readFileSync(
        path.join(
          root,
          'apps/nestjs-core/prisma/migrations/20261216090000_achievements/migration.sql',
        ),
        'utf8',
      );
      for (const sql of migration.split(';').filter((s) => s.trim()))
        await prisma.$executeRawUnsafe(sql);
      assert.equal(
        (
          await prisma.achievement.findFirst({
            where: { badgeType: '7_DAYS_STREAK' },
          })
        ).id,
        'legacy-early',
      );
      assert.equal(await prisma.achievement.count(), 1);
      const scope = [kid.id, family.id];
      const noop = { emitToFamily() {} },
        notifications = { async queuePush() {} };
      const chores = new ChoreService(prisma, {}, noop, notifications, {
        emit() {},
      });
      const ledger = new LedgerService(prisma);
      const shop = new ShopService(prisma, notifications, noop);
      const achievements = new AchievementsService(prisma);
      const due = new Date('2026-12-16T02:00:00Z');
      const submitted = new Date('2026-12-16T01:59:59Z');
      const task = await prisma.assignedChore.create({
        data: {
          familyId: family.id,
          parentId: parent.id,
          kidId: kid.id,
          title: 'Fixture task',
          starsReward: 10,
          dueDate: due,
          timeOfDay: 'MORNING',
        },
      });
      const race = await Promise.allSettled(
        [1, 2].map(() =>
          chores.executeApproveChoreTransaction(task, 'AI', {}, submitted),
        ),
      );
      assert.equal(race.filter((r) => r.status === 'fulfilled').length, 1);
      assert.equal(
        await prisma.transaction.count({
          where: { userId: kid.id, type: 'EARN' },
        }),
        1,
      );
      assert.equal(
        await prisma.achievementContribution.count({
          where: { userId: kid.id, completed: 1 },
        }),
        1,
      );
      let collection = await achievements.collection(...scope);
      assert.equal(collection.total, 7);
      assert.equal(
        collection.items.find((b) => b.code === 'SAVER').unlocked,
        true,
      );
      assert.equal(
        collection.items.find((b) => b.code === 'MORNING_HERO').progress,
        1,
      );
      const first = collection.items.find((b) => b.code === 'FIRST_STEP');
      assert.equal(first.isNew, true);
      assert.deepEqual(
        await achievements.seen(...scope, 'FIRST_STEP'),
        await achievements.seen(...scope, 'FIRST_STEP'),
      );
      await assert.rejects(
        () => achievements.collection(kid.id, randomUUID()),
        /NOT_FOUND_KID/,
      );
      const item = await prisma.shopItem.create({
        data: {
          familyId: family.id,
          name: 'Fixture reward',
          type: 'REAL_REWARD',
          priceStars: 1,
        },
      });
      await Promise.all(
        Array.from({ length: 5 }, () => shop.buyItem(...scope, item.id)),
      );
      assert.equal(
        await prisma.inventory.count({ where: { userId: kid.id } }),
        5,
      );
      assert.equal(
        (await achievements.collection(...scope)).items.find(
          (b) => b.code === 'COLLECTOR',
        ).unlocked,
        true,
      );
      assert.equal(
        (await prisma.user.findUnique({ where: { id: kid.id } })).starBalance,
        495,
      );
      await ledger.awardStars(prisma, family.id, kid.id, 990);
      await ledger.spendStars(prisma, family.id, kid.id, 1480);
      collection = await achievements.collection(...scope);
      assert.equal(
        collection.items.find((b) => b.code === 'MIDAS_TOUCH').unlocked,
        true,
      );
      assert.equal(
        collection.items.find((b) => b.code === 'SAVER').unlocked,
        true,
      );
      const before = await prisma.achievementContribution.count();
      await assert.rejects(
        () =>
          prisma.$transaction(async (tx) => {
            await recordAchievement(tx, ...scope, {
              eventKey: 'rollback',
              completed: 50,
            });
            throw new Error('rollback');
          }),
        /rollback/,
      );
      assert.equal(await prisma.achievementContribution.count(), before);
      assert.equal(
        (await achievements.collection(...scope)).items.find(
          (b) => b.code === 'HARD_WORKER',
        ).unlocked,
        false,
      );
      await Promise.all(
        [49, 1].map((completed, index) =>
          prisma.$transaction((tx) =>
            recordAchievement(tx, ...scope, {
              eventKey: `concurrent-${index}`,
              completed,
            }),
          ),
        ),
      );
      assert.equal(
        await prisma.achievement.count({
          where: { userId: kid.id, badgeType: 'HARD_WORKER' },
        }),
        1,
      );
      const otherKid = await prisma.user.create({
        data: {
          familyId: family.id,
          name: 'Other fixture',
          role: 'KID',
          deviceTokens: [],
          starBalance: 1000,
        },
      });
      await ledger.transferStars(family.id, otherKid.id, kid.id, 500);
      assert.equal(
        (
          await prisma.achievementContribution.aggregate({
            where: { userId: kid.id },
            _sum: { earned: true },
          })
        )._sum.earned,
        1000,
      );
      const pending = await prisma.assignedChore.create({
        data: {
          familyId: family.id,
          parentId: parent.id,
          kidId: kid.id,
          title: 'Late approval fixture',
          starsReward: 1,
          status: 'WAITING_APPROVAL',
          timeOfDay: 'EVENING',
          dueDate: new Date('2026-12-15'),
          submittedAt: submitted,
          submittedDeadline: due,
          submittedPeriod: 'MORNING',
        },
      });
      await chores.executeApproveChoreTransaction(pending);
      assert.equal(
        (await achievements.collection(...scope)).items.find(
          (b) => b.code === 'MORNING_HERO',
        ).progress,
        2,
      );
      await backfill(prisma, true);
      const replayCount = await prisma.achievementContribution.count();
      await backfill(prisma, true);
      assert.equal(await prisma.achievementContribution.count(), replayCount);
      assert.equal(
        await prisma.achievement.count({
          where: { userId: kid.id, badgeType: 'FIRST_STEP' },
        }),
        1,
      );
      assert.ok(
        (await prisma.achievementNotice.count({
          where: { userId: kid.id, code: { not: null } },
        })) >= 4,
      );
    } finally {
      // Only this generated, validated disposable schema may be removed.
      assert.match(schema, /^achievements_fixture_[a-f0-9]{32}$/);
      await prisma.$executeRawUnsafe(
        `DROP SCHEMA IF EXISTS "${schema}" CASCADE`,
      );
      await prisma.$disconnect();
    }
  },
);
