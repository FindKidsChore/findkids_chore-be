'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  buildPlan,
  instant,
  dayAt,
  dates,
  idFor,
  parseArgs,
} = require('./seed-family-demo.cjs');

const now = new Date('2026-12-07T06:30:00Z');
function fixture(overrides = {}) {
  return {
    familyId: 'family-fixture',
    parentId: 'parent-fixture',
    existingKid: { id: 'kid-fixture' },
    templates: Array.from({ length: 25 }, (_, i) => ({
      id: `chore-template-${String(i + 1).padStart(2, '0')}`,
      title: `Task ${i + 1}`,
      icon: 'https://example.test/icon.png',
      recommendedStars: 1 + (i % 3),
      aiChoreType: null,
    })),
    existingChores: [],
    timeZone: 'Asia/Ho_Chi_Minh',
    ...overrides,
  };
}

test('30 days have age-appropriate volumes, distinct completion rates and paired Ledger', () => {
  const plan = buildPlan(fixture(), now);
  assert.deepEqual(
    plan.summaries.map((s) => [
      s.addedHistorical,
      s.addedApproved,
      s.addedDemoDay,
    ]),
    [
      [90, 78, 3],
      [90, 72, 3],
      [75, 54, 3],
    ],
  );
  assert.equal(plan.profiles.length, 2);
  assert.equal(plan.transactions.length, 204);
  assert.equal(new Set(plan.chores.map((c) => c.id)).size, plan.chores.length);
  const occurrences = plan.chores.filter((c) => c.baseChoreId);
  const approved = occurrences.filter((c) => c.status === 'APPROVED');
  for (const chore of approved) {
    const ledger = plan.transactions.filter((t) => t.referenceId === chore.id);
    assert.equal(ledger.length, 1);
    assert.equal(ledger[0].amount, chore.starsReward);
    assert.equal(ledger[0].userId, chore.kidId);
    assert(ledger[0].createdAt <= now);
    assert(chore.createdAt <= chore.updatedAt);
    assert.equal(chore.reviewSource, 'PARENT');
    assert.equal(chore.requireProof, false);
    assert.equal(chore.aiReview, false);
  }
  for (const profile of plan.profiles) {
    const stars = plan.transactions
      .filter((t) => t.userId === profile.id)
      .reduce((n, t) => n + t.amount, 0);
    assert.equal(profile.starBalance, stars);
    assert.equal(profile.totalStarsEarned, stars);
    assert.deepEqual(profile.deviceTokens, []);
  }
  for (const kidId of new Set(occurrences.map((c) => c.kidId))) {
    const today = occurrences.filter(
      (c) =>
        c.kidId === kidId && dayAt(c.dueDate, plan.timeZone) === '2026-12-07',
    );
    assert(today.some((c) => c.status === 'APPROVED'));
    assert(today.some((c) => c.status === 'PENDING'));
    const demo = occurrences.filter(
      (c) =>
        c.kidId === kidId && dayAt(c.dueDate, plan.timeZone) === '2026-12-08',
    );
    assert.equal(demo.length, 3);
    assert(demo.every((c) => c.status === 'PENDING'));
  }
});

test('schedules group occurrences and exclude every unseeded day, including existing work', () => {
  const scope = fixture();
  const before = structuredClone(scope);
  const plan = buildPlan(scope, now);
  assert.deepEqual(scope, before);
  for (const root of plan.chores.filter((c) => !c.baseChoreId)) {
    assert(dayAt(root.dueDate, plan.timeZone) < '2026-11-01');
    assert.equal(dayAt(root.endDate, plan.timeZone), '2026-12-08');
    const days = plan.chores
      .filter((c) => c.baseChoreId === root.id)
      .map((c) => dayAt(c.dueDate, plan.timeZone));
    for (const day of dates('2026-10-31', '2026-12-08'))
      assert.equal(root.excludedDates.includes(day), !days.includes(day));
    assert(days.every((d) => d >= '2026-11-08'));
  }
});

test('existing chores reduce the daily seed volume and approval target without being rewritten', () => {
  const scope = fixture();
  scope.existingChores = [
    {
      kidId: 'kid-fixture',
      title: 'Task 1',
      catalogTemplateId: 'chore-template-01',
      status: 'APPROVED',
      dueDate: instant('2026-11-08', 23, 0, scope.timeZone),
      repeatSchedule: null,
    },
    {
      kidId: 'kid-fixture',
      title: 'User task',
      status: 'PENDING',
      dueDate: instant('2026-11-08', 23, 0, scope.timeZone),
      repeatSchedule: null,
    },
  ];
  const before = structuredClone(scope);
  const plan = buildPlan(scope, now);
  assert.deepEqual(scope, before);
  assert.equal(plan.summaries[0].addedHistorical, 88);
  assert.equal(plan.summaries[0].addedApproved, 77);
  assert(
    !plan.chores.some(
      (c) =>
        c.baseChoreId &&
        c.kidId === 'kid-fixture' &&
        c.catalogTemplateId === 'chore-template-01' &&
        dayAt(c.dueDate, scope.timeZone) === '2026-11-08',
    ),
  );
});

test('missing catalog and early execution fail closed', () => {
  assert.throws(() => buildPlan(fixture({ templates: [] }), now), /template/);
  assert.throws(
    () => buildPlan(fixture(), new Date('2026-12-06T12:00:00Z')),
    /Run on or after/,
  );
});

test('IDs are deterministic, family-scoped and syntactically valid UUIDs', () => {
  assert.equal(idFor('a', 'kid'), idFor('a', 'kid'));
  assert.notEqual(idFor('a', 'kid'), idFor('b', 'kid'));
  assert.match(
    idFor('a', 'kid'),
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/,
  );
});

test('family-local time is preserved near UTC midnight and across a DST offset', () => {
  assert.equal(
    instant('2026-12-07', 0, 0, 'Asia/Ho_Chi_Minh').toISOString(),
    '2026-12-06T17:00:00.000Z',
  );
  assert.equal(
    instant('2026-11-08', 8, 15, 'America/New_York').toISOString(),
    '2026-11-08T13:15:00.000Z',
  );
  const plan = buildPlan(fixture(), new Date('2026-12-06T17:06:00Z'));
  assert(
    plan.transactions.every(
      (t) => t.createdAt < new Date('2026-12-06T17:06:00Z'),
    ),
  );
  assert(
    plan.chores
      .filter((c) => c.status === 'APPROVED')
      .every((c) => c.createdAt <= c.updatedAt),
  );
});

test('CLI defaults to read-only and requires explicit family and recovery path for writes', () => {
  assert.equal(parseArgs(['--email', 'Parent@Example.test']).apply, false);
  assert.equal(
    parseArgs(['--email', 'Parent@Example.test']).email,
    'parent@example.test',
  );
  assert.throws(
    () => parseArgs(['--email', 'parent@example.test', '--apply']),
    /family-id/,
  );
  assert.throws(
    () => parseArgs(['--email', 'parent@example.test', '--unknown']),
    /Unknown/,
  );
});
