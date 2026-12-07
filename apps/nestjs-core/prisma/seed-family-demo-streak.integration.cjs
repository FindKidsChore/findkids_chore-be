'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { mkdtempSync, readFileSync, existsSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { PrismaClient } = require('@prisma/client');
const { executeSeed } = require('./seed-family-demo.cjs');
const {
  executeStreak,
  rollbackStreak,
  verifyStreak,
} = require('./seed-family-demo-streak.cjs');
const dist = path.resolve(
  __dirname,
  process.env.FAMILY_DEMO_CORE_DIST || '../dist/src',
);
const { recordPetTask } = require(
  path.join(dist, 'modules/pet-streak/pet-streak-write.js'),
);
const { PetStreakService } = require(
  path.join(dist, 'modules/pet-streak/pet-streak.service.js'),
);
const { PetStreakController } = require(
  path.join(dist, 'modules/pet-streak/pet-streak.controller.js'),
);
const url = process.env.FAMILY_DEMO_STREAK_TEST_DATABASE_URL;

test(
  'PostgreSQL: additive streak replay, rollback, concurrency and real controller response',
  { skip: !url, timeout: 120000 },
  async () => {
    const parsed = new URL(url);
    if (
      !['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname) ||
      parsed.searchParams.get('schema') !== 'family_demo_streak_fixture'
    )
      throw new Error(
        'Use a disposable local database and family_demo_streak_fixture schema.',
      );
    const prisma = new PrismaClient({ datasourceUrl: url, log: [] });
    const familyId = randomUUID(),
      parentId = randomUUID(),
      kidId = randomUUID();
    const email = `streak-fixture-${randomUUID()}@example.test`;
    const output = mkdtempSync(path.join(tmpdir(), 'family-streak-'));
    const baseBackup = path.join(output, 'base.json');
    const now = new Date('2026-12-08T05:00:00Z');
    const options = {
      email,
      familyId,
      baseBackup,
      backupFile: path.join(output, 'streak.json'),
      apply: true,
    };
    let base, app;
    try {
      await prisma.family.create({
        data: {
          id: familyId,
          name: 'Isolated streak fixture',
          settings: { timeZone: 'Asia/Ho_Chi_Minh' },
        },
      });
      await prisma.user.createMany({
        data: [
          {
            id: parentId,
            familyId,
            email,
            role: 'PARENT',
            name: 'Fixture parent',
            deviceTokens: [],
          },
          {
            id: kidId,
            familyId,
            role: 'KID',
            name: 'Fixture original child',
            deviceTokens: [],
            starBalance: 10,
            totalStarsEarned: 20,
          },
        ],
      });
      for (let n = 1; n <= 25; n++) {
        const id = `chore-template-${String(n).padStart(2, '0')}`;
        await prisma.taskTemplate.upsert({
          where: { id },
          update: {},
          create: {
            id,
            title: `Task ${n}`,
            icon: 'https://example.test/icon.png',
            recommendedStars: 1 + (n % 3),
          },
        });
      }
      await prisma.petStreak.create({
        data: {
          kidId,
          name: 'Preserved fixture pet',
          bestStreak: 1,
          lastActivityAt: new Date('2026-12-07T16:30:00Z'),
          restoreMonth: '2026-12',
          restoresUsed: 1,
          days: { create: { day: '2026-12-07' } },
        },
      });
      await executeSeed(
        prisma,
        { email, familyId, apply: true, backupFile: baseBackup },
        new Date('2026-12-07T16:44:35Z'),
      );
      base = JSON.parse(readFileSync(baseBackup, 'utf8'));
      const allBefore = await prisma.assignedChore.findMany({
        where: { familyId },
        orderBy: { id: 'asc' },
      });
      const ledgerBefore = await prisma.transaction.findMany({
        where: { familyId },
        orderBy: { id: 'asc' },
      });
      const kidsBefore = await prisma.user.findMany({
        where: { familyId },
        orderBy: { id: 'asc' },
      });
      const petBefore = await prisma.petStreak.findUnique({
        where: { kidId },
        include: { days: true },
      });
      const preview = await executeStreak(
        prisma,
        { ...options, apply: false },
        now,
      );
      assert.deepEqual(
        preview.children.map((c) => [
          c.addedDays,
          c.after.currentStreak,
          c.after.bestStreak,
        ]),
        [
          [29, 30, 30],
          [30, 30, 30],
          [29, 25, 25],
        ],
      );
      assert.equal(preview.children[1].after.state, 'FROZEN');
      assert.equal(preview.children[0].after.state, 'ACTIVE');
      assert.equal(existsSync(options.backupFile), false);
      assert.equal(await prisma.petStreak.count(), 1);
      options.expectedFingerprint = preview.fingerprint;
      await assert.rejects(
        executeStreak(
          prisma,
          { ...options, expectedFingerprint: 'wrong' },
          now,
        ),
        /matching dry-run/,
      );
      await assert.rejects(
        executeStreak(prisma, { ...options, familyId: randomUUID() }, now),
        /match/,
      );
      await prisma.petStreak.update({
        where: { kidId },
        data: { lostAt: new Date('2026-12-05T00:00:00Z') },
      });
      const lost = await executeStreak(
        prisma,
        { ...options, apply: false },
        now,
      );
      await assert.rejects(
        executeStreak(
          prisma,
          { ...options, expectedFingerprint: lost.fingerprint },
          now,
        ),
        /LOST/,
      );
      await prisma.petStreak.update({
        where: { kidId },
        data: { lostAt: null },
      });

      await prisma.$executeRawUnsafe(
        `CREATE FUNCTION reject_streak_day() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture rejects streak day'; END $$`,
      );
      await prisma.$executeRawUnsafe(
        `CREATE TRIGGER reject_streak_day BEFORE INSERT ON "PetStreakDay" FOR EACH ROW EXECUTE FUNCTION reject_streak_day()`,
      );
      await assert.rejects(
        executeStreak(
          prisma,
          { ...options, backupFile: path.join(output, 'failed.json') },
          now,
        ),
      );
      assert.deepEqual(
        await prisma.assignedChore.findMany({
          where: { familyId },
          orderBy: { id: 'asc' },
        }),
        allBefore,
      );
      assert.equal(await prisma.petStreak.count(), 1);
      await prisma.$executeRawUnsafe(
        'DROP TRIGGER reject_streak_day ON "PetStreakDay"',
      );
      await prisma.$executeRawUnsafe('DROP FUNCTION reject_streak_day()');

      const runs = await Promise.allSettled([
        executeStreak(prisma, options, now),
        executeStreak(
          prisma,
          { ...options, backupFile: path.join(output, 'retry.json') },
          now,
        ),
      ]);
      assert(
        runs.some(
          (r) => r.status === 'fulfilled' && r.value.state === 'applied',
        ),
      );
      for (const r of runs)
        if (r.status === 'rejected')
          assert(
            r.reason.code === 'P2034' ||
              (r.reason.code === 'P2010' && r.reason.meta?.code === '40001'),
          );
      if (!existsSync(options.backupFile))
        options.backupFile = path.join(output, 'retry.json');
      const after = await verifyStreak(prisma, options);
      assert.deepEqual(
        after.children.map((c) => [c.currentStreak, c.bestStreak]),
        [
          [30, 30],
          [30, 30],
          [25, 25],
        ],
      );
      assert.equal(
        (await executeStreak(prisma, options, now)).state,
        'already-applied',
      );
      assert.equal(await prisma.petStreakDay.count(), 89);
      assert.deepEqual(
        await prisma.transaction.findMany({
          where: { familyId },
          orderBy: { id: 'asc' },
        }),
        ledgerBefore,
      );
      assert.deepEqual(
        await prisma.user.findMany({
          where: { familyId },
          orderBy: { id: 'asc' },
        }),
        kidsBefore,
      );
      const afterChores = await prisma.assignedChore.findMany({
        where: { familyId },
        orderBy: { id: 'asc' },
      });
      assert.deepEqual(
        afterChores.map(({ petSubmittedDay, ...c }) => c),
        allBefore.map(({ petSubmittedDay, ...c }) => c),
      );
      const oldPet = await prisma.petStreak.findUniqueOrThrow({
        where: { kidId },
      });
      assert.equal(oldPet.name, petBefore.name);
      assert.equal(oldPet.restoresUsed, 1);
      assert.equal(
        oldPet.lastActivityAt.toISOString(),
        petBefore.lastActivityAt.toISOString(),
      );

      // Exercise the real HTTP GET/controller with fixture-only auth, no production JWT.
      const { Test } = require('@nestjs/testing');
      const { JwtAuthGuard } = require(
        path.join(dist, 'modules/auth/strategies/jwt-auth.guard.js'),
      );
      const pets = new PetStreakService(prisma);
      let activeKid = base.profiles[0].id;
      const testing = await Test.createTestingModule({
        controllers: [PetStreakController],
        providers: [{ provide: PetStreakService, useValue: pets }],
      })
        .overrideGuard(JwtAuthGuard)
        .useValue({
          canActivate(context) {
            context.switchToHttp().getRequest().user = {
              id: activeKid,
              familyId,
              role: 'KID',
            };
            return true;
          },
        })
        .compile();
      app = testing.createNestApplication();
      await app.listen(0, '127.0.0.1');
      let response = await fetch(`${await app.getUrl()}/api/v1/pet-streak`);
      assert.equal(response.status, 200);
      assert.equal((await response.json()).currentStreak, 30);
      activeKid = base.profiles[1].id;
      response = await fetch(`${await app.getUrl()}/api/v1/pet-streak`);
      assert.equal(response.status, 200);
      assert.equal((await response.json()).currentStreak, 25);
      await app.close();
      app = null;

      assert.equal(
        (await rollbackStreak(prisma, { ...options, apply: false })).state,
        'rollback-dry-run',
      );
      await prisma.petStreak.update({
        where: { kidId },
        data: { name: 'Changed after seeding' },
      });
      await assert.rejects(rollbackStreak(prisma, options), /Pet activity/);
      await prisma.petStreak.update({
        where: { kidId },
        data: { name: petBefore.name },
      });
      assert.equal((await rollbackStreak(prisma, options)).state, 'removed');
      assert.deepEqual(
        await prisma.petStreak.findUnique({
          where: { kidId },
          include: { days: true },
        }),
        petBefore,
      );
      assert.equal(await prisma.petStreak.count(), 1);
      assert.deepEqual(
        await prisma.assignedChore.findMany({
          where: { familyId },
          orderBy: { id: 'asc' },
        }),
        allBefore,
      );
      assert.equal(
        (await rollbackStreak(prisma, options)).state,
        'already-removed',
      );

      // Fresh campaign apply, then a real day-eight completion must survive and block undo.
      const previewAgain = await executeStreak(
        prisma,
        { ...options, apply: false },
        now,
      );
      options.expectedFingerprint = previewAgain.fingerprint;
      options.backupFile = path.join(output, 'second.json');
      await executeStreak(prisma, options, now);
      const newKid = base.profiles[0].id;
      const task = await prisma.assignedChore.findFirstOrThrow({
        where: {
          familyId,
          kidId: newKid,
          status: 'PENDING',
          dueDate: { gte: new Date('2026-12-07T17:00:00Z') },
        },
      });
      await prisma.$transaction(async (tx) => {
        await tx.assignedChore.update({
          where: { id: task.id },
          data: { status: 'APPROVED', petSubmittedDay: '2026-12-08' },
        });
        await tx.user.update({
          where: { id: newKid },
          data: {
            starBalance: { increment: task.starsReward },
            totalStarsEarned: { increment: task.starsReward },
          },
        });
        await tx.transaction.create({
          data: {
            familyId,
            userId: newKid,
            type: 'EARN',
            amount: task.starsReward,
            referenceId: task.id,
          },
        });
        await recordPetTask(tx, newKid, { day: '2026-12-08', at: now }, true);
      });
      assert.equal(
        (await new PetStreakService(prisma).getStatus(newKid, familyId))
          .currentStreak,
        31,
      );
      await assert.rejects(rollbackStreak(prisma, options), /activity exists/);
    } finally {
      if (app) await app.close();
      await prisma.$executeRawUnsafe(
        'DROP TRIGGER IF EXISTS reject_streak_day ON "PetStreakDay"',
      );
      await prisma.$executeRawUnsafe(
        'DROP FUNCTION IF EXISTS reject_streak_day()',
      );
      await prisma.family.deleteMany({ where: { id: familyId } });
      await prisma.$disconnect();
    }
  },
);
