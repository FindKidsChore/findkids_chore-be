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
const { FamilyService } = require('../src/modules/family/family.service');
const {
  prepareProfileDeletion,
} = require('../src/modules/family/profile-deletion-write');
const {
  ProfileDeletionCleanupService,
} = require('../src/modules/family/profile-deletion-cleanup.service');

test(
  'PostgreSQL: exact migration, scoped deletion, cascade, reward preservation, rollback, concurrent cleanup leases',
  { timeout: 120000 },
  async () => {
    const url = new URL(process.env.DATABASE_URL);
    assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname));
    const schema = 'deletion_fixture_' + randomUUID().replaceAll('-', '');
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
      assert.equal(cli.status, 0, 'Fixture initialization must succeed');
      for (const sql of [
        'ALTER TABLE "AchievementContribution" DROP CONSTRAINT "AchievementContribution_userId_fkey"',
        'ALTER TABLE "AchievementNotice" DROP CONSTRAINT "AchievementNotice_userId_fkey"',
        'ALTER TABLE "AchievementNotice" DROP CONSTRAINT "AchievementNotice_familyId_fkey"',
        'DROP TABLE "ProfileDeletion"',
      ])
        await prisma.$executeRawUnsafe(sql);
      const migration = fs.readFileSync(
        path.join(
          root,
          'apps/nestjs-core/prisma/migrations/20261216120000_profile_deletion/migration.sql',
        ),
        'utf8',
      );
      for (const sql of migration.split(';').filter((s) => s.trim()))
        await prisma.$executeRawUnsafe(sql);
      const family = await prisma.family.create({
        data: { name: 'Deletion fixture' },
      });
      const owner = await prisma.user.create({
        data: {
          familyId: family.id,
          name: 'Owner fixture',
          role: 'PARENT',
          status: 'ACTIVE',
          isOwner: true,
          deviceTokens: [],
        },
      });
      const other = await prisma.user.create({
        data: {
          familyId: family.id,
          name: 'Other fixture',
          role: 'KID',
          status: 'ACTIVE',
          deviceTokens: [],
          starBalance: 123,
        },
      });
      const kid = await prisma.user.create({
        data: {
          familyId: family.id,
          name: 'Removed fixture',
          role: 'KID',
          status: 'ACTIVE',
          deviceTokens: [],
        },
      });
      const service = new FamilyService(prisma, { emit() {} });
      const chore = await prisma.assignedChore.create({
        data: {
          kidId: kid.id,
          parentId: owner.id,
          familyId: family.id,
          title: 'Fixture task',
          starsReward: 2,
          dueDate: new Date(),
        },
      });
      await prisma.achievement.create({
        data: { userId: kid.id, badgeType: 'FIRST_STEP' },
      });
      await prisma.achievementContribution.create({
        data: { userId: kid.id, eventKey: 'fixture', completed: 1 },
      });
      await prisma.achievementNotice.create({
        data: { userId: kid.id, familyId: family.id, code: 'FIRST_STEP' },
      });
      await prisma.choreReminderDelivery.create({
        data: {
          choreId: chore.id,
          version: 1,
          sequence: 1,
          acceptedAt: new Date(),
        },
      });
      await prisma.choreOverdueNotice.create({
        data: {
          id: randomUUID(),
          familyId: family.id,
          userId: owner.id,
          payload: { choreId: chore.id, kidId: kid.id },
        },
      });
      const item = await prisma.shopItem.create({
        data: {
          familyId: family.id,
          targetKidId: kid.id,
          name: 'Shared historical item',
          type: 'REAL_REWARD',
          priceStars: 1,
        },
      });
      const inventory = await prisma.inventory.create({
        data: { userId: other.id, itemId: item.id },
      });
      await assert.rejects(() => service.deleteKid(other.id, kid.id));
      await assert.rejects(
        () =>
          prisma.$transaction(async (tx) => {
            await prepareProfileDeletion(tx, kid.id, family.id);
            throw new Error('fixture rollback');
          }),
        /fixture rollback/,
      );
      assert.equal(await prisma.profileDeletion.count(), 0);
      assert.equal(await prisma.choreReminderDelivery.count(), 1);
      assert.equal(await prisma.achievement.count(), 1);
      const deleted = await Promise.allSettled(
        [1, 2].map(() => service.deleteKid(owner.id, kid.id)),
      );
      assert.equal(deleted.filter((r) => r.status === 'fulfilled').length, 1);
      assert.equal(
        await prisma.profileDeletion.count({ where: { userId: kid.id } }),
        1,
      );
      for (const model of [
        'achievement',
        'achievementContribution',
        'achievementNotice',
        'choreOverdueNotice',
        'choreReminderDelivery',
      ])
        assert.equal(await prisma[model].count(), 0);
      assert.equal(
        await prisma.assignedChore.count({ where: { id: chore.id } }),
        0,
      );
      assert.ok(
        await prisma.inventory.findUnique({ where: { id: inventory.id } }),
      );
      assert.equal(
        (await prisma.shopItem.findUnique({ where: { id: item.id } }))
          .targetKidId,
        null,
      );
      assert.equal(
        (await prisma.user.findUnique({ where: { id: other.id } })).starBalance,
        123,
      );
      await assert.rejects(
        () =>
          prisma.achievementContribution.create({
            data: { userId: kid.id, eventKey: 'late' },
          }),
        (e) => e.code === 'P2003',
      );
      // Only one replica leases a pending cleanup. External services are not used here.
      await prisma.profileDeletion.updateMany({
        data: {
          steps: {
            realtime: 'COMPLETED',
            sessions: 'COMPLETED',
            calls: 'COMPLETED',
            chat: 'COMPLETED',
            media: 'COMPLETED',
          },
        },
      });
      let claimed = 0;
      const processors = [1, 2].map(() => {
        const worker = new ProfileDeletionCleanupService(
          prisma,
          {},
          {},
          {},
          {},
        );
        const process = worker.process.bind(worker);
        worker.process = async (row) => {
          claimed++;
          await process(row);
        };
        return worker;
      });
      await Promise.all(processors.map((w) => w.flush()));
      assert.equal(claimed, 1);
      assert.equal(
        (await prisma.profileDeletion.findUnique({ where: { userId: kid.id } }))
          .status,
        'COMPLETED',
      );
      const parent = await prisma.user.create({
        data: {
          familyId: family.id,
          name: 'Member fixture',
          role: 'PARENT',
          deviceTokens: [],
        },
      });
      const kept = await prisma.assignedChore.create({
        data: {
          kidId: other.id,
          parentId: parent.id,
          familyId: family.id,
          title: 'Keep fixture',
          starsReward: 2,
          dueDate: new Date(),
        },
      });
      await service.deleteParentProfile(owner.id, parent.id);
      assert.equal(
        (await prisma.assignedChore.findUnique({ where: { id: kept.id } }))
          .parentId,
        owner.id,
      );
      await assert.rejects(
        () => service.deleteParentProfile(owner.id, owner.id),
        /FAMILY_REQUIRES_ACTIVE_PARENT/,
      );
      const replacement = await prisma.user.create({
        data: {
          familyId: family.id,
          name: 'Replacement fixture',
          role: 'PARENT',
          status: 'ACTIVE',
          isVerified: true,
          email: `fixture-${randomUUID()}@example.test`,
          deviceTokens: [],
        },
      });
      await service.deleteParentProfile(owner.id, owner.id);
      assert.equal(
        (await prisma.user.findUnique({ where: { id: replacement.id } }))
          .isOwner,
        true,
      );
      assert.equal(
        (await prisma.assignedChore.findUnique({ where: { id: kept.id } }))
          .parentId,
        replacement.id,
      );
    } finally {
      assert.match(schema, /^deletion_fixture_[a-f0-9]{32}$/);
      await prisma.$executeRawUnsafe(
        `DROP SCHEMA IF EXISTS "${schema}" CASCADE`,
      );
      await prisma.$disconnect();
    }
  },
);
