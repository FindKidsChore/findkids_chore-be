'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { mkdtempSync, existsSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { PrismaClient } = require('@prisma/client');
const {
  executeSeed,
  rollbackSeed,
  CAMPAIGN,
  instant,
} = require('./seed-family-demo.cjs');
const { verify, verifyStatistics } = require('./verify-family-demo.cjs');

const url = process.env.FAMILY_DEMO_TEST_DATABASE_URL;
test(
  'PostgreSQL: read-only preview, atomic failure, concurrent retries, statistics and conservative rollback',
  { skip: !url, timeout: 120000 },
  async () => {
    const parsed = new URL(url);
    if (
      !['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname) ||
      parsed.searchParams.get('schema') !== 'family_demo_fixture'
    )
      throw new Error(
        'Use a local, isolated database with schema=family_demo_fixture.',
      );
    const prisma = new PrismaClient({ datasourceUrl: url, log: [] });
    const output = mkdtempSync(join(tmpdir(), 'family-demo-test-'));
    const now = new Date('2026-12-07T06:30:00Z');
    const familyId = randomUUID(),
      otherFamily = randomUUID();
    const parentId = randomUUID(),
      kidId = randomUUID(),
      realTaskId = randomUUID();
    const email = `demo-test-${randomUUID()}@example.test`;
    const options = {
      email,
      familyId,
      backupFile: join(output, 'recovery.json'),
      apply: true,
    };
    try {
      await prisma.family.createMany({
        data: [
          {
            id: familyId,
            name: 'Isolated demo fixture',
            settings: { timeZone: 'Asia/Ho_Chi_Minh' },
          },
          { id: otherFamily, name: 'Unrelated fixture' },
        ],
      });
      await prisma.user.createMany({
        data: [
          {
            id: parentId,
            familyId,
            role: 'PARENT',
            name: 'Fixture parent',
            email,
            deviceTokens: [],
          },
          {
            id: kidId,
            familyId,
            role: 'KID',
            name: 'Existing fixture child',
            starBalance: 10,
            totalStarsEarned: 20,
            deviceTokens: [],
          },
        ],
      });
      await prisma.assignedChore.create({
        data: {
          id: realTaskId,
          familyId,
          parentId,
          kidId,
          title: 'Existing task',
          status: 'APPROVED',
          starsReward: 2,
          dueDate: instant('2026-11-08', 23, 0, 'Asia/Ho_Chi_Minh'),
        },
      });
      // Catalog belongs only to this disposable database, never production.
      for (let i = 1; i <= 25; i++) {
        const id = `chore-template-${String(i).padStart(2, '0')}`;
        await prisma.taskTemplate.upsert({
          where: { id },
          update: {},
          create: {
            id,
            title: `Task ${i}`,
            icon: 'https://example.test/icon.png',
            recommendedStars: 1 + (i % 3),
          },
        });
      }
      const before = await prisma.assignedChore.findUnique({
        where: { id: realTaskId },
      });
      const preview = await executeSeed(prisma, { email }, now);
      assert.equal(preview.state, 'dry-run');
      assert.equal(
        await prisma.user.count({ where: { familyId, role: 'KID' } }),
        1,
      );
      assert.equal(existsSync(options.backupFile), false);
      await assert.rejects(
        executeSeed(prisma, { ...options, familyId: otherFamily }, now),
        /Family does not match/,
      );
      assert.equal(existsSync(options.backupFile), false);

      // A constraint failure after profile insertion must roll back all database writes.
      await prisma.$executeRawUnsafe(
        `CREATE OR REPLACE FUNCTION reject_demo_earn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture rejects earn'; END $$`,
      );
      await prisma.$executeRawUnsafe(
        `CREATE TRIGGER reject_demo_earn BEFORE INSERT ON "Transaction" FOR EACH ROW EXECUTE FUNCTION reject_demo_earn()`,
      );
      await assert.rejects(
        executeSeed(
          prisma,
          { ...options, backupFile: join(output, 'failed.json') },
          now,
        ),
      );
      assert.equal(
        await prisma.user.count({ where: { familyId, role: 'KID' } }),
        1,
      );
      assert.equal(
        await prisma.assignedChore.count({ where: { familyId } }),
        1,
      );
      assert.equal(await prisma.transaction.count({ where: { familyId } }), 0);
      await prisma.$executeRawUnsafe(
        'DROP TRIGGER reject_demo_earn ON "Transaction"',
      );
      await prisma.$executeRawUnsafe('DROP FUNCTION reject_demo_earn()');

      const runs = await Promise.allSettled([
        executeSeed(prisma, options, now),
        executeSeed(
          prisma,
          { ...options, backupFile: join(output, 'retry.json') },
          now,
        ),
      ]);
      assert(
        runs.some(
          (r) => r.status === 'fulfilled' && r.value.state === 'applied',
        ),
      );
      for (const result of runs)
        if (result.status === 'rejected')
          assert(
            result.reason.code === 'P2034' ||
              (result.reason.code === 'P2010' &&
                result.reason.meta?.code === '40001'),
          );
      const backupFile = existsSync(options.backupFile)
        ? options.backupFile
        : join(output, 'retry.json');
      options.backupFile = backupFile;
      assert.equal(
        (await executeSeed(prisma, options, now)).state,
        'already-applied',
      );
      assert.equal(
        await prisma.user.count({ where: { familyId, role: 'KID' } }),
        3,
      );
      const movements = await prisma.transaction.findMany({
        where: { familyId },
      });
      assert.equal(movements.length, 203); // one existing approved task replaces one seeded approval
      assert.equal(
        new Set(movements.map((t) => t.referenceId)).size,
        movements.length,
      );
      const earned = movements
        .filter((t) => t.userId === kidId)
        .reduce((n, t) => n + t.amount, 0);
      const existing = await prisma.user.findUniqueOrThrow({
        where: { id: kidId },
      });
      assert.equal(existing.starBalance, 10 + earned);
      assert.equal(existing.totalStarsEarned, 20 + earned);
      assert.deepEqual(
        await prisma.assignedChore.findUnique({ where: { id: realTaskId } }),
        before,
      );
      assert.equal(
        await prisma.assignedChore.count({ where: { familyId: otherFamily } }),
        0,
      );
      const seeded = await prisma.assignedChore.findMany({
        where: {
          familyId,
          baseChoreId: { not: null },
          dueDate: {
            gte: instant('2026-11-08', 0, 0, 'Asia/Ho_Chi_Minh'),
            lt: instant('2026-12-08', 0, 0, 'Asia/Ho_Chi_Minh'),
          },
        },
      });
      assert.equal(seeded.length, 254);
      assert.equal(seeded.filter((c) => c.status === 'APPROVED').length, 203);
      assert.equal(
        (await verify(prisma, options.backupFile)).state,
        'verified',
      );
      const statistics = await verifyStatistics(prisma, options.backupFile);
      assert.deepEqual(
        statistics.children.map((c) => c.total),
        [90, 90, 75],
      );
      assert.deepEqual(
        statistics.children.map((c) => c.completed),
        [78, 72, 54],
      );
      assert(statistics.children.every((c) => c.weekdaysWithData === 7));

      assert.equal(
        (await rollbackSeed(prisma, { ...options, apply: false })).state,
        'rollback-dry-run',
      );
      assert.equal(
        await prisma.user.count({ where: { familyId, role: 'KID' } }),
        3,
      );
      // Later, unrelated earnings must survive rollback; never restore an old balance.
      await prisma.$transaction([
        prisma.user.update({
          where: { id: kidId },
          data: {
            starBalance: { increment: 7 },
            totalStarsEarned: { increment: 7 },
          },
        }),
        prisma.transaction.create({
          data: {
            familyId,
            userId: kidId,
            type: 'EARN',
            amount: 7,
            description: 'Unrelated fixture earning',
          },
        }),
      ]);
      const changed = seeded[0];
      await prisma.assignedChore.update({
        where: { id: changed.id },
        data: { title: 'User edit', updatedAt: new Date(now.getTime() + 1000) },
      });
      await assert.rejects(rollbackSeed(prisma, options), /tasks have changed/);
      await prisma.assignedChore.update({
        where: { id: changed.id },
        data: { title: changed.title, updatedAt: changed.updatedAt },
      });
      assert.equal((await rollbackSeed(prisma, options)).state, 'removed');
      const after = await prisma.user.findUniqueOrThrow({
        where: { id: kidId },
      });
      assert.equal(after.starBalance, 17);
      assert.equal(after.totalStarsEarned, 27);
      assert.equal(
        await prisma.user.count({ where: { familyId, role: 'KID' } }),
        1,
      );
      assert.equal(
        await prisma.assignedChore.count({ where: { familyId } }),
        1,
      );
      assert.equal(await prisma.transaction.count({ where: { familyId } }), 1);
      assert.equal(
        await prisma.archivedChoreOccurrence.count({ where: { familyId } }),
        0,
      );
      assert.equal(
        await prisma.choreAssignmentBatch.count({
          where: { familyId, requestId: CAMPAIGN },
        }),
        0,
      );
      assert.equal(
        (await rollbackSeed(prisma, options)).state,
        'already-removed',
      );
    } finally {
      await prisma.$executeRawUnsafe(
        'DROP TRIGGER IF EXISTS reject_demo_earn ON "Transaction"',
      );
      await prisma.$executeRawUnsafe(
        'DROP FUNCTION IF EXISTS reject_demo_earn()',
      );
      await prisma.family.deleteMany({
        where: { id: { in: [familyId, otherFamily] } },
      });
      await prisma.$disconnect();
    }
  },
);
