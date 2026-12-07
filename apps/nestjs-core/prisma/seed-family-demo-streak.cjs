'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { PrismaClient, Prisma } = require('@prisma/client');
const { CAMPAIGN: BASE_CAMPAIGN, FROM, TO } = require('./seed-family-demo.cjs');
const dist = path.resolve(
  __dirname,
  process.env.FAMILY_DEMO_CORE_DIST || '../dist/src',
);
const rules = require(
  path.join(dist, 'modules/pet-streak/pet-streak.rules.js'),
);
const { recordPetTask } = require(
  path.join(dist, 'modules/pet-streak/pet-streak-write.js'),
);
const { PetStreakService } = require(
  path.join(dist, 'modules/pet-streak/pet-streak.service.js'),
);
const { ChildStatisticsService } = require(
  path.join(dist, 'modules/analytics/child-statistics.service.js'),
);
const CAMPAIGN = 'family-demo-streak-20261208-v1';
const LABELS = ['existing', 'minh-anh', 'bao-an'];
const hash = (value) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
const plain = (value) => JSON.parse(JSON.stringify(value));
const fail = (message) => {
  throw new Error(message);
};
const markerKey = (scope) => ({
  familyId_parentId_requestId: {
    familyId: scope.familyId,
    parentId: scope.parentId,
    requestId: CAMPAIGN,
  },
});

function snapshotPet(row) {
  if (!row) return null;
  const { days, ...progress } = row;
  return plain({ ...progress, days: days.map((d) => d.day).sort() });
}

// Mirrors recordPetTask's historical replay; the integration test compares it
// against the real writer. It does not move the activity clock to seed time.
function projectPet(kidId, previous, events) {
  const p = previous
    ? plain(previous)
    : {
        kidId,
        name: null,
        bestStreak: 0,
        lastActivityAt: null,
        lostAt: null,
        restoreMonth: null,
        restoresUsed: 0,
        days: [],
      };
  const days = new Set(p.days);
  for (const event of [...events].sort(
    (a, b) => new Date(a.at) - new Date(b.at) || a.id.localeCompare(b.id),
  )) {
    const at = new Date(event.at);
    if (!p.lastActivityAt || at > new Date(p.lastActivityAt)) {
      const leftAt = p.lastActivityAt
        ? new Date(p.lastActivityAt).getTime() + rules.LOST_AFTER_MS
        : Infinity;
      if (!p.lostAt && p.bestStreak >= 3 && at.getTime() >= leftAt)
        p.lostAt = new Date(leftAt).toISOString();
      p.lastActivityAt = at.toISOString();
    }
    if (!days.has(event.day)) {
      days.add(event.day);
      const sorted = [...days].sort();
      p.bestStreak = Math.max(
        p.bestStreak,
        rules.streakLengths(sorted, sorted.at(-1)).best,
      );
    }
  }
  p.days = [...days].sort();
  return p;
}

function describe(snapshot, now, zone) {
  return rules.describePet(
    snapshot && {
      ...snapshot,
      lastActivityAt: snapshot.lastActivityAt
        ? new Date(snapshot.lastActivityAt)
        : null,
      lostAt: snapshot.lostAt ? new Date(snapshot.lostAt) : null,
    },
    snapshot?.days || [],
    now,
    zone,
  );
}

async function invariants(tx, familyId, kidIds) {
  const [kids, chores, ledger] = await Promise.all([
    tx.user.findMany({
      where: { familyId, id: { in: kidIds } },
      orderBy: { id: 'asc' },
      select: {
        id: true,
        starBalance: true,
        totalStarsEarned: true,
        updatedAt: true,
      },
    }),
    tx.assignedChore.findMany({
      where: { familyId, kidId: { in: kidIds } },
      orderBy: { id: 'asc' },
      select: {
        id: true,
        kidId: true,
        parentId: true,
        status: true,
        starsReward: true,
        dueDate: true,
        createdAt: true,
        updatedAt: true,
        baseChoreId: true,
        repeatSchedule: true,
      },
    }),
    tx.transaction.findMany({
      where: { familyId, userId: { in: kidIds } },
      orderBy: { id: 'asc' },
      select: {
        id: true,
        userId: true,
        type: true,
        amount: true,
        referenceId: true,
        createdAt: true,
      },
    }),
  ]);
  return {
    digest: hash({ kids, chores, ledger }),
    counts: { kids: kids.length, chores: chores.length, ledger: ledger.length },
    balances: kids.map((k) => ({
      kidId: k.id,
      balance: k.starBalance,
      totalStarsEarned: k.totalStarsEarned,
    })),
  };
}

async function scopeFor(tx, options, base, lock = false) {
  if (base.campaign !== BASE_CAMPAIGN || base.familyId !== options.familyId)
    fail('Base recovery manifest does not match the requested family.');
  const parent = await tx.user.findUnique({
    where: { email: options.email },
    select: { id: true, role: true, familyId: true },
  });
  if (
    !parent ||
    parent.role !== 'PARENT' ||
    parent.id !== base.parentId ||
    parent.familyId !== base.familyId
  )
    fail('Parent and family scope do not match the completed demo seed.');
  const kidIds = [base.existingKidId, ...base.profiles.map((p) => p.id)];
  if (kidIds.length !== 3 || new Set(kidIds).size !== 3)
    fail('Expected exactly three distinct demo children.');
  if (lock) {
    await tx.$queryRaw`SELECT "id" FROM "Family" WHERE "id" = ${base.familyId} FOR UPDATE`;
    await tx.$queryRaw`SELECT "id" FROM "AssignedChore" WHERE "familyId" = ${base.familyId} AND "kidId" IN (${Prisma.join(kidIds)}) ORDER BY "id" FOR UPDATE`;
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "familyId" = ${base.familyId} AND "id" IN (${Prisma.join(kidIds)}) ORDER BY "id" FOR UPDATE`;
    await tx.$queryRaw`SELECT "kidId" FROM "PetStreak" WHERE "kidId" IN (${Prisma.join(kidIds)}) ORDER BY "kidId" FOR UPDATE`;
  }
  const kids = await tx.user.count({
    where: { id: { in: kidIds }, familyId: base.familyId, role: 'KID' },
  });
  if (kids !== 3) fail('A demo child is missing or changed family/role.');
  const family = await tx.family.findUniqueOrThrow({
    where: { id: base.familyId },
    select: { settings: true },
  });
  const baseMarker = await tx.choreAssignmentBatch.findUnique({
    where: {
      familyId_parentId_requestId: {
        familyId: base.familyId,
        parentId: base.parentId,
        requestId: BASE_CAMPAIGN,
      },
    },
  });
  if (baseMarker?.payloadHash !== base.fingerprint)
    fail('The original demo seed marker is missing or changed.');
  return {
    familyId: base.familyId,
    parentId: base.parentId,
    kidIds,
    zone: rules.familyTimeZone(family.settings),
  };
}

async function buildPlan(tx, scope, base, now) {
  const ledger = await tx.transaction.findMany({
    where: {
      familyId: scope.familyId,
      id: { in: base.transactions.map((t) => t.id) },
    },
    select: {
      id: true,
      userId: true,
      referenceId: true,
      amount: true,
      type: true,
      createdAt: true,
    },
  });
  const chores = await tx.assignedChore.findMany({
    where: {
      familyId: scope.familyId,
      id: { in: base.transactions.map((t) => t.referenceId) },
    },
    select: {
      id: true,
      kidId: true,
      status: true,
      starsReward: true,
      petSubmittedDay: true,
      updatedAt: true,
    },
  });
  if (
    ledger.length !== base.transactions.length ||
    chores.length !== ledger.length
  )
    fail('Some original demo approvals or Ledger entries are missing.');
  const byChore = new Map(chores.map((c) => [c.id, c]));
  const byLedger = new Map(ledger.map((t) => [t.id, t]));
  const events = [],
    patches = [];
  for (const original of base.transactions) {
    const entry = byLedger.get(original.id),
      chore = byChore.get(original.referenceId);
    if (
      !entry ||
      !chore ||
      chore.status !== 'APPROVED' ||
      entry.type !== 'EARN' ||
      entry.referenceId !== chore.id ||
      entry.userId !== original.userId ||
      chore.kidId !== original.userId ||
      entry.amount !== original.amount ||
      chore.starsReward !== entry.amount ||
      !scope.kidIds.includes(chore.kidId)
    )
      fail(
        'A demo approval no longer reconciles with its original Ledger entry.',
      );
    const day = rules.calendarDay(entry.createdAt, scope.zone);
    if (day < FROM || day > TO || entry.createdAt > now)
      fail('Invalid historical demo completion time.');
    if (chore.petSubmittedDay && chore.petSubmittedDay !== day)
      fail(
        'An existing submission day conflicts with the demo completion history.',
      );
    events.push({
      id: chore.id,
      kidId: chore.kidId,
      day,
      at: entry.createdAt.toISOString(),
    });
    if (!chore.petSubmittedDay)
      patches.push({
        id: chore.id,
        kidId: chore.kidId,
        before: null,
        after: day,
        updatedAt: chore.updatedAt.toISOString(),
      });
  }
  const children = [];
  for (const [index, kidId] of scope.kidIds.entries()) {
    const before = snapshotPet(
      await tx.petStreak.findUnique({
        where: { kidId },
        include: { days: { select: { day: true } } },
      }),
    );
    const kidEvents = events.filter((e) => e.kidId === kidId);
    const after = projectPet(kidId, before, kidEvents);
    children.push({
      kidId,
      label: LABELS[index],
      before,
      after,
      addedDays: after.days.filter((d) => !before?.days.includes(d)),
      beforeStatus: describe(before, now, scope.zone),
      afterStatus: describe(after, now, scope.zone),
    });
  }
  const guards = await invariants(tx, scope.familyId, scope.kidIds);
  const fingerprint = hash({
    campaign: CAMPAIGN,
    baseFingerprint: base.fingerprint,
    scope,
    events,
    patches,
    before: children.map((c) => c.before),
    invariants: guards.digest,
  });
  return {
    campaign: CAMPAIGN,
    ...scope,
    fingerprint,
    baseFingerprint: base.fingerprint,
    at: now.toISOString(),
    events,
    patches,
    children,
    invariants: guards,
  };
}

function report(plan, state) {
  return {
    state,
    campaign: CAMPAIGN,
    fingerprint: plan.fingerprint,
    familyId: plan.familyId,
    timeZone: plan.zone,
    metadataToFill: plan.patches.length,
    invariants: plan.invariants.counts,
    children: plan.children.map((c) => ({
      profile: c.label,
      existingDays: c.before?.days.length || 0,
      addedDays: c.addedDays.length,
      hasName: c.before?.name != null,
      before: c.beforeStatus,
      after: c.afterStatus,
      lastActivityAt: c.after.lastActivityAt,
      restoresUsed: c.after.restoresUsed,
    })),
  };
}

function saveBackup(file, plan) {
  fs.mkdirSync(path.dirname(path.resolve(file)), {
    recursive: true,
    mode: 0o700,
  });
  const backup = plain(plan);
  fs.writeFileSync(file, JSON.stringify(backup, null, 2) + '\n', {
    flag: 'wx',
    mode: 0o600,
  });
  return backup;
}

async function executeStreak(prisma, options, now = new Date()) {
  const base = JSON.parse(fs.readFileSync(options.baseBackup, 'utf8'));
  return prisma.$transaction(
    async (tx) => {
      if (!options.apply) await tx.$executeRaw`SET TRANSACTION READ ONLY`;
      const scope = await scopeFor(tx, options, base, options.apply);
      const marker = await tx.choreAssignmentBatch.findUnique({
        where: markerKey(scope),
      });
      if (marker)
        return {
          state: 'already-applied',
          campaign: CAMPAIGN,
          familyId: scope.familyId,
        };
      const plan = await buildPlan(tx, scope, base, now);
      if (!options.apply) return report(plan, 'dry-run');
      if (
        !options.backupFile ||
        !options.expectedFingerprint ||
        options.expectedFingerprint !== plan.fingerprint
      )
        fail(
          'Apply requires an unused backup file and the matching dry-run --expected-fingerprint.',
        );
      if (
        plan.children.some(
          (c) =>
            c.beforeStatus.state === 'LOST' || c.afterStatus.state === 'LOST',
        )
      )
        fail(
          'A pet is LOST. Review the restore scenario before applying this seed.',
        );
      saveBackup(options.backupFile, plan);
      for (const patch of plan.patches) {
        const changed = await tx.assignedChore.updateMany({
          where: {
            id: patch.id,
            familyId: scope.familyId,
            kidId: patch.kidId,
            status: 'APPROVED',
            petSubmittedDay: null,
            updatedAt: new Date(patch.updatedAt),
          },
          data: {
            petSubmittedDay: patch.after,
            updatedAt: new Date(patch.updatedAt),
          },
        });
        if (changed.count !== 1) fail('A demo task changed during backfill.');
      }
      for (const event of [...plan.events].sort(
        (a, b) => new Date(a.at) - new Date(b.at) || a.id.localeCompare(b.id),
      ))
        await recordPetTask(
          tx,
          event.kidId,
          { day: event.day, at: new Date(event.at) },
          true,
        );
      for (const child of plan.children) {
        const actual = snapshotPet(
          await tx.petStreak.findUnique({
            where: { kidId: child.kidId },
            include: { days: { select: { day: true } } },
          }),
        );
        if (hash(actual) !== hash(child.after))
          fail('Domain replay differs from the dry-run projection.');
      }
      if (
        (await invariants(tx, scope.familyId, scope.kidIds)).digest !==
        plan.invariants.digest
      )
        fail('Balances, Ledger or task history changed during streak seeding.');
      await tx.choreAssignmentBatch.create({
        data: {
          familyId: scope.familyId,
          parentId: scope.parentId,
          requestId: CAMPAIGN,
          payloadHash: plan.fingerprint,
          assignedCount: 3,
        },
      });
      return report(plan, 'applied');
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      timeout: 60000,
      maxWait: 10000,
    },
  );
}

async function checkApplied(tx, options, backup) {
  const base = JSON.parse(fs.readFileSync(options.baseBackup, 'utf8'));
  const scope = await scopeFor(tx, options, base, !!options.apply);
  if (
    backup.campaign !== CAMPAIGN ||
    backup.familyId !== scope.familyId ||
    backup.parentId !== scope.parentId
  )
    fail('Streak recovery manifest does not match this family.');
  const marker = await tx.choreAssignmentBatch.findUnique({
    where: markerKey(scope),
  });
  if (!marker) return { scope, removed: true };
  if (marker.payloadHash !== backup.fingerprint)
    fail('Streak seed marker does not match its recovery manifest.');
  if (
    (await invariants(tx, scope.familyId, scope.kidIds)).digest !==
    backup.invariants.digest
  )
    fail(
      'New task or Ledger activity exists. Automatic rollback/strict verification is refused.',
    );
  for (const child of backup.children) {
    const actual = snapshotPet(
      await tx.petStreak.findUnique({
        where: { kidId: child.kidId },
        include: { days: { select: { day: true } } },
      }),
    );
    if (hash(actual) !== hash(child.after))
      fail(
        'Pet activity, name or restore data changed. Automatic rollback/strict verification is refused.',
      );
  }
  const patched = await tx.assignedChore.findMany({
    where: {
      familyId: scope.familyId,
      id: { in: backup.patches.map((p) => p.id) },
    },
    select: { id: true, petSubmittedDay: true, updatedAt: true },
  });
  const byId = new Map(patched.map((p) => [p.id, p]));
  if (
    patched.length !== backup.patches.length ||
    backup.patches.some((p) => {
      const row = byId.get(p.id);
      return (
        !row ||
        row.petSubmittedDay !== p.after ||
        row.updatedAt.toISOString() !== p.updatedAt
      );
    })
  )
    fail(
      'Seeded submission metadata changed. Automatic rollback/strict verification is refused.',
    );
  return { scope, removed: false };
}

async function rollbackStreak(prisma, options) {
  const backup = JSON.parse(fs.readFileSync(options.backupFile, 'utf8'));
  return prisma.$transaction(
    async (tx) => {
      if (!options.apply) await tx.$executeRaw`SET TRANSACTION READ ONLY`;
      const { scope, removed } = await checkApplied(tx, options, backup);
      if (removed) return { state: 'already-removed', campaign: CAMPAIGN };
      if (!options.apply)
        return {
          state: 'rollback-dry-run',
          campaign: CAMPAIGN,
          daysToRemove: backup.children.reduce(
            (n, c) => n + c.addedDays.length,
            0,
          ),
          metadataToRestore: backup.patches.length,
        };
      for (const patch of backup.patches)
        await tx.assignedChore.update({
          where: { id: patch.id, familyId: scope.familyId },
          data: {
            petSubmittedDay: patch.before,
            updatedAt: new Date(patch.updatedAt),
          },
        });
      for (const child of backup.children) {
        if (!child.before)
          await tx.petStreak.delete({ where: { kidId: child.kidId } });
        else {
          await tx.petStreakDay.deleteMany({
            where: { kidId: child.kidId, day: { in: child.addedDays } },
          });
          const { days, kidId, ...progress } = child.before;
          await tx.petStreak.update({
            where: { kidId },
            data: {
              ...progress,
              lastActivityAt: progress.lastActivityAt
                ? new Date(progress.lastActivityAt)
                : null,
              lostAt: progress.lostAt ? new Date(progress.lostAt) : null,
            },
          });
        }
      }
      await tx.choreAssignmentBatch.delete({ where: markerKey(scope) });
      return { state: 'removed', campaign: CAMPAIGN };
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      timeout: 60000,
      maxWait: 10000,
    },
  );
}

async function verifyStreak(prisma, options) {
  const backup = JSON.parse(fs.readFileSync(options.backupFile, 'utf8'));
  await prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SET TRANSACTION READ ONLY`;
      if (
        (await checkApplied(tx, { ...options, apply: false }, backup)).removed
      )
        fail('Streak seed has not been applied.');
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
  const pets = new PetStreakService(prisma),
    stats = new ChildStatisticsService(prisma);
  const children = [];
  for (const child of backup.children) {
    const pet = await pets.getStatus(child.kidId, backup.familyId);
    const summary = await stats.getSummary(backup.familyId, child.kidId, {
      from: FROM,
      to: TO,
    });
    const { name, ...status } = pet;
    children.push({
      profile: child.label,
      ...status,
      hasName: name != null,
      statistics: { ...summary.summary, earned: summary.stars.earned },
    });
  }
  return {
    state: 'verified',
    campaign: CAMPAIGN,
    unchanged: ['balances', 'Ledger', 'chore statuses', 'chore timestamps'],
    children,
  };
}

function parseArgs(args) {
  const options = { apply: false };
  const keys = {
    '--email': 'email',
    '--family-id': 'familyId',
    '--base-backup': 'baseBackup',
    '--backup-file': 'backupFile',
    '--expected-fingerprint': 'expectedFingerprint',
  };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (['--apply', '--rollback', '--verify'].includes(arg))
      options[arg.slice(2)] = true;
    else if (arg === '--dry-run') continue;
    else if (keys[arg] && args[i + 1] && !args[i + 1].startsWith('--'))
      options[keys[arg]] = args[++i];
    else fail('Unknown or incomplete streak seed argument.');
  }
  if (!options.email || !options.familyId || !options.baseBackup)
    fail('--email, --family-id and --base-backup are required.');
  options.email = options.email.trim().toLowerCase();
  if (
    (options.apply || options.rollback || options.verify) &&
    !options.backupFile
  )
    fail('--backup-file is required.');
  if (options.verify && (options.apply || options.rollback))
    fail('--verify is read-only and cannot be combined with apply/rollback.');
  return options;
}

if (require.main === module) {
  let prisma;
  (async () => {
    const options = parseArgs(process.argv.slice(2));
    prisma = new PrismaClient({ log: [] });
    const result = options.verify
      ? await verifyStreak(prisma, options)
      : options.rollback
        ? await rollbackStreak(prisma, options)
        : await executeStreak(prisma, options);
    console.log(JSON.stringify(result, null, 2));
  })()
    .catch((error) => {
      console.error(
        error.constructor === Error && !error.code
          ? error.message
          : `Streak operation failed${/^P\d{4}$/.test(error.code || '') ? ` (${error.code})` : ''}. No credentials or user records logged.`,
      );
      process.exitCode = 1;
    })
    .finally(async () => {
      if (prisma) await prisma.$disconnect();
    });
}
module.exports = {
  CAMPAIGN,
  projectPet,
  snapshotPet,
  executeStreak,
  rollbackStreak,
  verifyStreak,
  parseArgs,
};
