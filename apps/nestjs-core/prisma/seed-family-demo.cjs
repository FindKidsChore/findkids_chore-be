#!/usr/bin/env node
'use strict';

// A one-off, additive fixture for the 8 December 2026 demonstration.
// No application bootstrap: importing this file never sends pushes or messages.
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { PrismaClient, Prisma } = require('@prisma/client');

const CAMPAIGN = 'family-demo-20261208-v1';
const FROM = '2026-11-08';
const TO = '2026-12-07';
const DEMO_DAY = '2026-12-08';
// Schedule definitions precede both months compared by the December dashboard.
// Every date without an explicitly seeded occurrence is excluded.
const SCHEDULE_DAY = '2026-10-31';
const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const POOLS = {
  older: [1, 2, 4, 6, 7, 8, 11, 17, 24],
  younger: [1, 2, 5, 7, 13, 14, 15, 21, 24],
};

function fail(message) {
  throw new Error(message);
}
function hash(value) {
  return createHash('sha256').update(value).digest('hex');
}
function idFor(familyId, key) {
  const h = hash(`${CAMPAIGN}:${familyId}:${key}`);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
function dates(from, to) {
  const result = [];
  for (let at = Date.parse(from); at <= Date.parse(to); at += 86400000)
    result.push(new Date(at).toISOString().slice(0, 10));
  return result;
}
function zoneFor(settings) {
  const zone = settings?.timeZone || 'Asia/Ho_Chi_Minh';
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
  } catch {
    fail('Family time zone is invalid. Review it before seeding.');
  }
  return zone;
}
function dayAt(at, timeZone) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone }).format(at);
}
function instant(day, hour, minute, timeZone) {
  const desired = Date.parse(
    `${day}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00Z`,
  );
  let value = desired;
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  for (let i = 0; i < 3; i++) {
    const parts = Object.fromEntries(
      formatter.formatToParts(new Date(value)).map((p) => [p.type, p.value]),
    );
    const actual = Date.parse(
      `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}Z`,
    );
    value += desired - actual;
  }
  return new Date(value);
}
function endOfDay(day, zone) {
  const next = new Date(Date.parse(day) + 86400000).toISOString().slice(0, 10);
  return new Date(instant(next, 0, 0, zone).getTime() - 1);
}
function isOccurrence(row) {
  return (
    !!row.baseChoreId ||
    row.repeatSchedule == null ||
    (Array.isArray(row.repeatSchedule) && !row.repeatSchedule.length)
  );
}
function templateId(n) {
  return `chore-template-${String(n).padStart(2, '0')}`;
}

function buildPlan(scope, now = new Date()) {
  const {
    familyId,
    parentId,
    existingKid,
    templates,
    existingChores,
    timeZone,
  } = scope;
  if (now < instant(TO, 0, 5, timeZone))
    fail('Run on or after 7 December 2026, 00:05 in the family time zone.');
  const catalog = new Map(templates.map((t) => [t.id, t]));
  for (const n of new Set([...POOLS.older, ...POOLS.younger])) {
    const t = catalog.get(templateId(n));
    if (
      !t ||
      !Number.isSafeInteger(t.recommendedStars) ||
      t.recommendedStars < 0
    )
      fail(`Missing or invalid task template: ${templateId(n)}.`);
  }
  const children = [
    {
      key: 'existing',
      id: existingKid.id,
      pool: 'older',
      target: 78,
      isNew: false,
    },
    {
      key: 'minh-anh',
      id: idFor(familyId, 'kid:minh-anh'),
      pool: 'older',
      target: 72,
      name: 'Minh Anh',
      birthday: '2017-05-18',
      isNew: true,
    },
    {
      key: 'bao-an',
      id: idFor(familyId, 'kid:bao-an'),
      pool: 'younger',
      target: 54,
      name: 'Bảo An',
      birthday: '2020-09-12',
      isNew: true,
    },
  ];
  const chores = [],
    transactions = [],
    profiles = [],
    summaries = [];
  for (const kid of children) {
    const prior = existingChores.filter(
      (c) => c.kidId === kid.id && isOccurrence(c),
    );
    const history = prior.filter((c) => {
      const day = dayAt(c.dueDate, timeZone);
      return day >= FROM && day <= TO;
    });
    const slots = [];
    for (const [index, day] of dates(FROM, DEMO_DAY).entries()) {
      const onDay = prior.filter((c) => dayAt(c.dueDate, timeZone) === day);
      const count =
        day === DEMO_DAY ? 3 : kid.pool === 'younger' ? 2 + (index % 2) : 3;
      const pool = POOLS[kid.pool]
        .map(templateId)
        .map((key) => catalog.get(key));
      const used = new Set(
        onDay.flatMap((c) => [c.catalogTemplateId, c.title]),
      );
      for (let slot = onDay.length; slot < count; slot++) {
        const rotated = pool
          .slice((index + slot * 3) % pool.length)
          .concat(pool.slice(0, (index + slot * 3) % pool.length));
        const template = rotated.find(
          (t) => !used.has(t.id) && !used.has(t.title),
        );
        if (!template) break;
        used.add(template.id);
        used.add(template.title);
        slots.push({ day, slot, template, status: 'APPROVED' });
      }
    }
    const historical = slots.filter((s) => s.day <= TO);
    const approvedBefore = history.filter(
      (c) => c.status === 'APPROVED',
    ).length;
    const target = Math.max(
      0,
      Math.min(historical.length, kid.target - approvedBefore),
    );
    const todaySlots = historical.filter((s) => s.day === TO);
    // Keep one approved occurrence on Monday 7 December and leave work for the demo.
    const forceApproved = target > 0 ? todaySlots[0] : undefined;
    const forcePending = todaySlots.filter((s) => s !== forceApproved);
    const pendingCount = historical.length - target;
    const pending = new Set(forcePending.slice(0, pendingCount));
    const candidates = historical.filter(
      (s) => s !== forceApproved && !pending.has(s),
    );
    candidates.sort((a, b) => {
      const score = (s) =>
        parseInt(hash(`${kid.key}:${s.day}:${s.template.id}`).slice(0, 6), 16) /
          0xffffff +
        (Date.parse(s.day) - Date.parse(FROM)) / 86400000 / 100;
      return score(a) - score(b);
    });
    for (const s of candidates.slice(0, pendingCount - pending.size))
      pending.add(s);
    for (const s of slots)
      if (s.day === DEMO_DAY || pending.has(s)) s.status = 'PENDING';

    const byTemplate = new Map();
    for (const s of slots) {
      const list = byTemplate.get(s.template.id) || [];
      list.push(s.day);
      byTemplate.set(s.template.id, list);
    }
    const common = {
      familyId,
      parentId,
      kidId: kid.id,
      requireProof: false,
      aiReview: false,
      alarmTime: null,
      description: `Dữ liệu demo ${CAMPAIGN}`,
    };
    for (const [catalogTemplateId, selectedDays] of byTemplate) {
      const t = catalog.get(catalogTemplateId);
      chores.push({
        ...common,
        id: idFor(familyId, `${kid.key}:series:${t.id}`),
        catalogTemplateId: t.id,
        title: t.title,
        imageUrl: t.icon,
        aiChoreType: t.aiChoreType,
        starsReward: t.recommendedStars,
        status: 'PENDING',
        repeatSchedule: DAYS,
        dueDate: endOfDay(SCHEDULE_DAY, timeZone),
        endDate: endOfDay(DEMO_DAY, timeZone),
        excludedDates: dates(SCHEDULE_DAY, DEMO_DAY).filter(
          (d) => !selectedDays.includes(d),
        ),
        createdAt: instant(SCHEDULE_DAY, 8, 0, timeZone),
        updatedAt: now,
      });
    }
    for (const s of slots) {
      const t = s.template;
      const id = idFor(familyId, `${kid.key}:${s.day}:${t.id}`);
      const approved = s.status === 'APPROVED';
      const plannedAt = instant(s.day, [8, 16, 20][s.slot % 3], 15, timeZone);
      const completedAt = new Date(
        Math.min(plannedAt.getTime(), now.getTime() - 1000),
      );
      const createdAt =
        s.day === DEMO_DAY ? now : instant(s.day, 0, 0, timeZone);
      chores.push({
        ...common,
        id,
        catalogTemplateId: t.id,
        title: t.title,
        imageUrl: t.icon,
        aiChoreType: t.aiChoreType,
        starsReward: t.recommendedStars,
        status: s.status,
        timeOfDay: ['MORNING', 'AFTERNOON', 'EVENING'][s.slot % 3],
        repeatSchedule: Prisma.DbNull,
        baseChoreId: idFor(familyId, `${kid.key}:series:${t.id}`),
        dueDate: endOfDay(s.day, timeZone),
        reviewSource: approved ? 'PARENT' : null,
        createdAt,
        updatedAt: approved ? completedAt : createdAt,
      });
      if (approved)
        transactions.push({
          id: idFor(familyId, `earn:${id}`),
          familyId,
          userId: kid.id,
          type: 'EARN',
          amount: t.recommendedStars,
          referenceId: id,
          description: `Hoàn thành việc nhà: ${t.title}`,
          createdAt: completedAt,
        });
    }
    const earned = transactions
      .filter((t) => t.userId === kid.id)
      .reduce((n, t) => n + t.amount, 0);
    if (kid.isNew)
      profiles.push({
        id: kid.id,
        familyId,
        role: 'KID',
        status: 'PENDING',
        name: kid.name,
        birthday: new Date(`${kid.birthday}T00:00:00Z`),
        deviceTokens: [],
        starBalance: earned,
        totalStarsEarned: earned,
        createdAt: instant(SCHEDULE_DAY, 8, 0, timeZone),
        updatedAt: now,
      });
    summaries.push({
      profile: kid.key,
      newProfile: kid.isNew,
      existingHistorical: history.length,
      addedHistorical: historical.length,
      addedApproved: historical.filter((s) => s.status === 'APPROVED').length,
      addedDemoDay: slots.filter((s) => s.day === DEMO_DAY).length,
      addedStars: earned,
    });
  }
  const fingerprint = hash(
    JSON.stringify({
      campaign: CAMPAIGN,
      familyId,
      parentId,
      existingKidId: existingKid.id,
      timeZone,
      templates: templates
        .map((t) => [t.id, t.title, t.icon, t.recommendedStars, t.aiChoreType])
        .sort(),
    }),
  );
  return {
    campaign: CAMPAIGN,
    familyId,
    parentId,
    timeZone,
    from: FROM,
    to: TO,
    fingerprint,
    profiles,
    chores,
    transactions,
    summaries,
    existingKidId: existingKid.id,
    existingCounters: {
      starBalance: existingKid.starBalance,
      totalStarsEarned: existingKid.totalStarsEarned,
    },
    createdAt: now.toISOString(),
  };
}

async function readScope(tx, email, expectedFamilyId, lock = false) {
  const parent = await tx.user.findUnique({
    where: { email },
    select: { id: true, role: true, familyId: true },
  });
  if (!parent || parent.role !== 'PARENT' || !parent.familyId)
    fail('Parent account or family not found.');
  const familyId = parent.familyId;
  if (expectedFamilyId && familyId !== expectedFamilyId)
    fail('Family does not match --family-id.');
  if (lock) {
    await tx.$queryRaw`SELECT "id" FROM "Family" WHERE "id" = ${familyId} FOR UPDATE`;
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "familyId" = ${familyId} ORDER BY "id" FOR UPDATE`;
    const current = await tx.user.findUnique({
      where: { id: parent.id },
      select: { familyId: true, role: true },
    });
    if (current?.familyId !== familyId || current.role !== 'PARENT')
      fail('Parent scope changed.');
  }
  const family = await tx.family.findUniqueOrThrow({
    where: { id: familyId },
    select: { settings: true },
  });
  const marker = await tx.choreAssignmentBatch.findUnique({
    where: {
      familyId_parentId_requestId: {
        familyId,
        parentId: parent.id,
        requestId: CAMPAIGN,
      },
    },
  });
  const generatedKids = ['minh-anh', 'bao-an'].map((k) =>
    idFor(familyId, `kid:${k}`),
  );
  const kids = await tx.user.findMany({
    where: { familyId, role: 'KID' },
    select: { id: true, starBalance: true, totalStarsEarned: true },
  });
  const originalKids = kids.filter((k) => !generatedKids.includes(k.id));
  if (originalKids.length !== 1)
    fail(
      'Expected exactly one existing child. Review the family before seeding.',
    );
  if (!marker && kids.some((k) => generatedKids.includes(k.id)))
    fail('Demo profile IDs already exist without a completed seed marker.');
  const templates = await tx.taskTemplate.findMany({
    where: {
      id: {
        in: [...new Set([...POOLS.older, ...POOLS.younger])].map(templateId),
      },
    },
    select: {
      id: true,
      title: true,
      icon: true,
      recommendedStars: true,
      aiChoreType: true,
    },
  });
  const existingChores = await tx.assignedChore.findMany({
    where: {
      familyId,
      kidId: originalKids[0].id,
      dueDate: {
        gte: instant(FROM, 0, 0, zoneFor(family.settings)),
        lte: endOfDay(DEMO_DAY, zoneFor(family.settings)),
      },
    },
    select: {
      kidId: true,
      title: true,
      catalogTemplateId: true,
      status: true,
      dueDate: true,
      baseChoreId: true,
      repeatSchedule: true,
    },
  });
  return {
    familyId,
    parentId: parent.id,
    existingKid: originalKids[0],
    templates,
    existingChores,
    timeZone: zoneFor(family.settings),
    marker,
  };
}

function publicSummary(plan, state) {
  return {
    state,
    campaign: CAMPAIGN,
    familyId: plan.familyId,
    timeZone: plan.timeZone,
    history: `${FROM}..${TO}`,
    demoDay: DEMO_DAY,
    children: plan.summaries,
    scheduleDefinitions: plan.chores.filter((c) => !c.baseChoreId).length,
    historicalOccurrences: plan.summaries.reduce(
      (n, s) => n + s.addedHistorical,
      0,
    ),
    ledgerEntries: plan.transactions.length,
  };
}

function saveBackup(file, plan) {
  const owned = plan.chores.map((c) => ({
    id: c.id,
    status: c.status,
    updatedAt: c.updatedAt.toISOString(),
  }));
  const data = {
    campaign: CAMPAIGN,
    familyId: plan.familyId,
    parentId: plan.parentId,
    fingerprint: plan.fingerprint,
    createdAt: plan.createdAt,
    existingKidId: plan.existingKidId,
    profiles: plan.profiles.map((p) => ({
      id: p.id,
      updatedAt: p.updatedAt.toISOString(),
    })),
    chores: owned,
    roots: plan.chores.filter((c) => !c.baseChoreId).map((c) => c.id),
    transactions: plan.transactions.map((t) => ({
      id: t.id,
      userId: t.userId,
      amount: t.amount,
      referenceId: t.referenceId,
    })),
    existingCounters: plan.existingCounters,
    summaries: plan.summaries,
  };
  fs.mkdirSync(path.dirname(path.resolve(file)), {
    recursive: true,
    mode: 0o700,
  });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n', {
    flag: 'wx',
    mode: 0o600,
  });
  return data;
}

async function executeSeed(prisma, options, now = new Date()) {
  return prisma.$transaction(
    async (tx) => {
      if (!options.apply) await tx.$executeRaw`SET TRANSACTION READ ONLY`;
      const scope = await readScope(
        tx,
        options.email,
        options.familyId,
        options.apply,
      );
      if (scope.marker)
        return {
          state: 'already-applied',
          campaign: CAMPAIGN,
          familyId: scope.familyId,
        };
      const plan = buildPlan(scope, now);
      if (!options.apply) return publicSummary(plan, 'dry-run');
      if (!options.backupFile || !options.familyId)
        fail('Apply requires --family-id and --backup-file.');
      // No writes precede the recovery manifest. The full DB backup is an operational prerequisite.
      saveBackup(options.backupFile, plan);
      await tx.user.createMany({ data: plan.profiles });
      await tx.assignedChore.createMany({ data: plan.chores });
      await tx.transaction.createMany({ data: plan.transactions });
      const delta = plan.transactions
        .filter((t) => t.userId === plan.existingKidId)
        .reduce((n, t) => n + t.amount, 0);
      if (delta)
        await tx.user.update({
          where: { id: plan.existingKidId, familyId: plan.familyId },
          data: {
            starBalance: { increment: delta },
            totalStarsEarned: { increment: delta },
          },
        });
      await tx.choreAssignmentBatch.create({
        data: {
          familyId: plan.familyId,
          parentId: plan.parentId,
          requestId: CAMPAIGN,
          payloadHash: plan.fingerprint,
          assignedCount: 3,
        },
      });
      return publicSummary(plan, 'applied');
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      timeout: 60000,
      maxWait: 10000,
    },
  );
}

async function rollbackSeed(prisma, options) {
  if (!options.backupFile || !options.familyId)
    fail('Rollback requires --family-id and --backup-file.');
  const backup = JSON.parse(fs.readFileSync(options.backupFile, 'utf8'));
  if (backup.campaign !== CAMPAIGN || backup.familyId !== options.familyId)
    fail('Recovery manifest does not match this campaign and family.');
  return prisma.$transaction(
    async (tx) => {
      if (!options.apply) await tx.$executeRaw`SET TRANSACTION READ ONLY`;
      const scope = await readScope(
        tx,
        options.email,
        options.familyId,
        options.apply,
      );
      if (!scope.marker)
        return { state: 'already-removed', campaign: CAMPAIGN };
      if (
        scope.marker.payloadHash !== backup.fingerprint ||
        scope.parentId !== backup.parentId ||
        scope.existingKid.id !== backup.existingKidId
      )
        fail('Recovery manifest does not match the completed seed.');
      const ids = backup.chores.map((c) => c.id);
      const owned = await tx.assignedChore.findMany({
        where: { familyId: scope.familyId, id: { in: ids } },
        select: { id: true, status: true, updatedAt: true },
      });
      const byId = new Map(owned.map((c) => [c.id, c]));
      if (
        owned.length !== ids.length ||
        backup.chores.some((c) => {
          const row = byId.get(c.id);
          return (
            !row ||
            row.status !== c.status ||
            row.updatedAt.toISOString() !== c.updatedAt
          );
        })
      )
        fail(
          'Demo tasks have changed since seeding. Automatic rollback is refused; reconcile manually.',
        );
      if (
        await tx.assignedChore.count({
          where: {
            familyId: scope.familyId,
            baseChoreId: { in: backup.roots },
            id: { notIn: ids },
          },
        })
      )
        fail(
          'Additional occurrences use the demo schedules. Reconcile manually.',
        );
      const ledger = await tx.transaction.findMany({
        where: {
          familyId: scope.familyId,
          id: { in: backup.transactions.map((t) => t.id) },
        },
        select: { id: true, userId: true, amount: true, referenceId: true },
      });
      const ledgerMap = new Map(ledger.map((t) => [t.id, t]));
      if (
        ledger.length !== backup.transactions.length ||
        backup.transactions.some((t) => {
          const row = ledgerMap.get(t.id);
          return (
            !row ||
            row.userId !== t.userId ||
            row.amount !== t.amount ||
            row.referenceId !== t.referenceId
          );
        })
      )
        fail('Demo Ledger has changed. Automatic rollback is refused.');
      const newIds = backup.profiles.map((p) => p.id);
      for (const profile of backup.profiles) {
        const kid = await tx.user.findUnique({
          where: { id: profile.id, familyId: scope.familyId },
          select: { updatedAt: true },
        });
        if (!kid || kid.updatedAt.toISOString() !== profile.updatedAt)
          fail(
            'A new demo profile has been used or edited. Reconcile manually.',
          );
      }
      const extra = await Promise.all([
        tx.assignedChore.count({
          where: { kidId: { in: newIds }, id: { notIn: ids } },
        }),
        tx.transaction.count({
          where: {
            userId: { in: newIds },
            id: { notIn: backup.transactions.map((t) => t.id) },
          },
        }),
        tx.inventory.count({ where: { userId: { in: newIds } } }),
        tx.achievement.count({ where: { userId: { in: newIds } } }),
        tx.insight.count({ where: { childId: { in: newIds } } }),
        tx.petStreak.count({ where: { kidId: { in: newIds } } }),
        tx.inviteCode.count({ where: { userId: { in: newIds } } }),
        tx.shopItem.count({ where: { targetKidId: { in: newIds } } }),
      ]);
      if (extra.some(Boolean))
        fail('New demo profiles have additional data. Reconcile manually.');
      const delta = backup.transactions
        .filter((t) => t.userId === backup.existingKidId)
        .reduce((n, t) => n + t.amount, 0);
      if (
        scope.existingKid.starBalance < delta ||
        scope.existingKid.totalStarsEarned < delta
      )
        fail(
          'Demo stars have been spent. Reconcile manually instead of restoring an old balance.',
        );
      if (!options.apply)
        return {
          state: 'rollback-dry-run',
          campaign: CAMPAIGN,
          tasksToRemove: ids.length,
          existingKidStarsToSubtract: delta,
        };
      await tx.assignedChore.deleteMany({
        where: { familyId: scope.familyId, id: { in: ids } },
      });
      // The archive trigger can snapshot overdue pending occurrences during deletion.
      await tx.archivedChoreOccurrence.deleteMany({
        where: { familyId: scope.familyId, id: { in: ids } },
      });
      await tx.transaction.deleteMany({
        where: {
          familyId: scope.familyId,
          id: { in: backup.transactions.map((t) => t.id) },
        },
      });
      if (delta)
        await tx.user.update({
          where: { id: backup.existingKidId, familyId: scope.familyId },
          data: {
            starBalance: { decrement: delta },
            totalStarsEarned: { decrement: delta },
          },
        });
      await tx.user.deleteMany({
        where: { familyId: scope.familyId, id: { in: newIds }, role: 'KID' },
      });
      await tx.choreAssignmentBatch.delete({
        where: {
          familyId_parentId_requestId: {
            familyId: scope.familyId,
            parentId: scope.parentId,
            requestId: CAMPAIGN,
          },
        },
      });
      return { state: 'removed', campaign: CAMPAIGN };
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      timeout: 60000,
      maxWait: 10000,
    },
  );
}

function parseArgs(args) {
  const options = { apply: false, rollback: false };
  const keys = {
    '--email': 'email',
    '--family-id': 'familyId',
    '--backup-file': 'backupFile',
  };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--apply') options.apply = true;
    else if (arg === '--rollback') options.rollback = true;
    else if (arg === '--dry-run') continue;
    else if (keys[arg] && args[i + 1] && !args[i + 1].startsWith('--'))
      options[keys[arg]] = args[++i];
    else
      fail(
        'Unknown or incomplete seed argument. See prisma/seed-family-demo.md.',
      );
  }
  if (!options.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(options.email))
    fail('A complete --email is required.');
  options.email = options.email.trim().toLowerCase();
  if (options.apply && (!options.familyId || !options.backupFile))
    fail('Apply requires --family-id and --backup-file.');
  return options;
}

if (require.main === module) {
  let prisma;
  (async () => {
    const options = parseArgs(process.argv.slice(2));
    prisma = new PrismaClient({ log: [] });
    const result = options.rollback
      ? await rollbackSeed(prisma, options)
      : await executeSeed(prisma, options);
    console.log(JSON.stringify(result, null, 2));
  })()
    .catch((error) => {
      // Prisma/URL errors can contain credentials, SQL or user records. Never print them.
      const message =
        error.constructor === Error && !error.code
          ? error.message
          : `Database operation failed${/^P\d{4}$/.test(error.code || '') ? ` (${error.code})` : ''}. Check connection, migrations and recovery manifest; no credentials are logged.`;
      console.error(message);
      process.exitCode = 1;
    })
    .finally(async () => {
      if (prisma) await prisma.$disconnect();
    });
}

module.exports = {
  CAMPAIGN,
  FROM,
  TO,
  DEMO_DAY,
  SCHEDULE_DAY,
  idFor,
  dates,
  instant,
  endOfDay,
  dayAt,
  zoneFor,
  buildPlan,
  parseArgs,
  executeSeed,
  rollbackSeed,
};
