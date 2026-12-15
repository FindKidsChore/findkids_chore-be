// Uses a dedicated disposable PostgreSQL, never DATABASE_URL from the project.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { PrismaClient } = require('@prisma/client');
const { ChoreOverdueProcessor } = require('../../apps/nestjs-worker/dist/src/modules/notifications/chore-overdue.processor');
const { ChoreService } = require('../../apps/nestjs-core/dist/src/modules/chore/chore.service');
const url = process.env.OVERDUE_TEST_DATABASE_URL;
if (!url || !/^postgresql:\/\/[^@]+@127\.0\.0\.1:55439\/overdue_verify(?:\?|$)/.test(url)) throw Error('Use isolated overdue_verify database on localhost:55439');
const db = new PrismaClient({ datasources: { db: { url } } });
const now = new Date('2030-01-01T12:30:00+07:00');
let sent = 0;
let delivery = true;
const push = { sendPushNotification: async () => { sent++; return { accepted: delivery }; } };
const worker = new ChoreOverdueProcessor(db, push, { get: () => 'true' });
const core = new ChoreService(db, {}, { emitToFamily() {} }, { queuePush: async () => {} }, { emit() {} });
let family;
async function create(balance, ready = true) {
  const parent = await db.user.create({ data: { familyId: family.id, name: 'Test Parent', role: 'PARENT' } });
  const kid = await db.user.create({ data: { familyId: family.id, name: 'Test Kid', role: 'KID', starBalance: balance } });
  const chore = await db.assignedChore.create({ data: { familyId: family.id, parentId: parent.id, kidId: kid.id, title: 'Integration chore', starsReward: 5, penaltyEnabled: true, dueDate: new Date(now.getTime() - 3600000), nextReminderAt: now, penaltyEligibleAt: now, reminderCount: ready ? 3 : 0, lastReminderAt: ready ? new Date(now.getTime() - 600000) : null } });
  if (ready) await db.choreReminderDelivery.createMany({ data: [1,2,3].map(sequence => ({ choreId: chore.id, version: 1, sequence, acceptedAt: new Date(now.getTime() - (4-sequence)*600000) })) });
  return { parent, kid, chore };
}
(async () => {
  family = await db.family.create({ data: { name: `overdue-test-${randomUUID()}` } });
  for (const balance of [0,2,5,8]) {
    const { chore, kid } = await create(balance);
    await Promise.all(Array.from({ length: 8 }, () => worker.process(chore.id, 1, now)));
    const row = await db.assignedChore.findUniqueOrThrow({ where: { id: chore.id } });
    const user = await db.user.findUniqueOrThrow({ where: { id: kid.id } });
    assert.equal(row.status, 'EXPIRED');
    assert.equal(row.penaltyActual, Math.min(5, balance));
    assert.equal(row.penaltyPlanned, 5);
    assert.equal(user.starBalance, Math.max(0, balance-5));
    assert.equal(await db.transaction.count({ where: { referenceId: chore.id, type: 'PENALTY' } }), balance ? 1 : 0);
    await db.user.update({ where: { id: kid.id }, data: { starBalance: { increment: 10 } } });
    await worker.process(chore.id, 1, now);
    assert.equal((await db.user.findUniqueOrThrow({ where: { id: kid.id } })).starBalance, Math.max(0,balance-5)+10);
  }
  const cycle = await create(10, false);
  delivery = false;
  await worker.process(cycle.chore.id, 1, now);
  assert.equal((await db.assignedChore.findUniqueOrThrow({ where: { id: cycle.chore.id } })).reminderCount, 0);
  assert.equal(await db.choreOverdueNotice.count({ where: { userId: cycle.parent.id } }), 1);
  delivery = true;
  let at = new Date(now.getTime() + 3600000);
  for (let sequence = 1; sequence <= 3; sequence++) {
    await Promise.all([worker.process(cycle.chore.id, 1, at), worker.process(cycle.chore.id, 1, at)]);
    const row = await db.assignedChore.findUniqueOrThrow({ where: { id: cycle.chore.id } });
    assert.equal(row.reminderCount, sequence);
    assert.equal(row.status, 'PENDING');
    at = row.nextReminderAt;
  }
  await worker.process(cycle.chore.id, 1, at);
  assert.equal((await db.assignedChore.findUniqueOrThrow({ where: { id: cycle.chore.id } })).status, 'EXPIRED');
  assert.equal(await db.choreReminderDelivery.count({ where: { choreId: cycle.chore.id } }), 3);
  await assert.rejects(db.choreReminderDelivery.create({ data: { choreId: cycle.chore.id, version: 1, sequence: 1, acceptedAt: now } }));
  const waiting = await create(10);
  await db.assignedChore.update({ where: { id: waiting.chore.id }, data: { status: 'WAITING_APPROVAL' } });
  await worker.process(waiting.chore.id, 1, now);
  assert.equal((await db.user.findUniqueOrThrow({ where: { id: waiting.kid.id } })).starBalance, 10);
  const retryDate = new Date(); retryDate.setTime(retryDate.getTime() + 24 * 3600000);
  const p = new Date(retryDate.getTime() + 7*3600000);
  const retry = new Date(Date.UTC(p.getUTCFullYear(),p.getUTCMonth(),p.getUTCDate(),5));
  const rejected = await core.reviewChore(waiting.parent.id, family.id, waiting.chore.id, { status: 'REJECTED', retryDueDate: retry.toISOString(), parentFeedback: 'Try again' });
  assert.equal(rejected.retryDueDate.toISOString(), retry.toISOString());
  assert.equal(rejected.dueDate.toISOString(), waiting.chore.dueDate.toISOString());
  assert.equal(rejected.reminderCount, 0);
  await worker.process(waiting.chore.id, 1, now); // stale version cannot act
  assert.equal((await db.user.findUniqueOrThrow({ where: { id: waiting.kid.id } })).starBalance, 10);
  const lease = await create(10);
  await db.assignedChore.update({ where: { id: lease.chore.id }, data: { submissionProcessingUntil: new Date(now.getTime()+120000) } });
  await worker.process(lease.chore.id, 1, now);
  assert.equal((await db.assignedChore.findUniqueOrThrow({ where: { id: lease.chore.id } })).status, 'PENDING');
  const noEvidence = await create(10);
  await db.choreReminderDelivery.deleteMany({ where: { choreId: noEvidence.chore.id } });
  await worker.process(noEvidence.chore.id, 1, now);
  assert.equal((await db.assignedChore.findUniqueOrThrow({ where: { id: noEvidence.chore.id } })).status, 'PENDING');
  const rollback = await create(10);
  const originalTransaction = db.$transaction.bind(db);
  const broken = new Proxy(db, { get(target, key) {
    if (key === '$transaction') return (fn, options) => originalTransaction(tx => fn(new Proxy(tx, { get(client, field) { if (field === 'transaction') return { create: async () => { throw Error('injected Ledger failure'); } }; return Reflect.get(client,field); } })), options);
    return Reflect.get(target,key);
  } });
  await assert.rejects(new ChoreOverdueProcessor(broken, push, { get: () => 'true' }).process(rollback.chore.id, 1, now));
  assert.equal((await db.user.findUniqueOrThrow({ where: { id: rollback.kid.id } })).starBalance, 10);
  assert.equal((await db.assignedChore.findUniqueOrThrow({ where: { id: rollback.chore.id } })).status, 'PENDING');
  const racing = await create(8);
  const raceNow = new Date();
  await db.assignedChore.update({ where: { id: racing.chore.id }, data: { nextReminderAt: raceNow, penaltyEligibleAt: raceNow, lastReminderAt: new Date(raceNow.getTime()-600000) } });
  const raced = await Promise.allSettled([core.submitChore(racing.kid.id, family.id, racing.chore.id, {}), worker.process(racing.chore.id, 1, raceNow)]);
  const raceResult = await db.assignedChore.findUniqueOrThrow({ where: { id: racing.chore.id } });
  assert.ok(['EXPIRED','WAITING_APPROVAL'].includes(raceResult.status), raced.map(r => r.status === 'rejected' ? r.reason.message : 'fulfilled').join('; '));
  assert.equal((await db.user.findUniqueOrThrow({ where: { id: racing.kid.id } })).starBalance, raceResult.status === 'EXPIRED' ? 3 : 8);
  const spending = await create(8);
  await Promise.allSettled([
    worker.process(spending.chore.id, 1, now),
    db.$transaction(async tx => {
      await tx.user.update({ where: { id: spending.kid.id, starBalance: { gte: 7 } }, data: { starBalance: { decrement: 7 } } });
      await tx.transaction.create({ data: { familyId: family.id, userId: spending.kid.id, type: 'SPEND', amount: -7 } });
    }),
  ]);
  const finalBalance = (await db.user.findUniqueOrThrow({ where: { id: spending.kid.id } })).starBalance;
  assert.ok(finalBalance >= 0);
  const total = await db.transaction.aggregate({ where: { userId: spending.kid.id }, _sum: { amount: true } });
  assert.equal(finalBalance, 8 + total._sum.amount);
  console.log('PASS: PostgreSQL balance caps, zero balance, concurrent retries, delivery audit uniqueness, three reminders, failed push pause, stale cycle, parent retry deadline, waiting review, AI lease and rollback. Firebase is mocked.');
})().catch(error => { console.error(error.message); process.exitCode=1; }).finally(async () => {
  // Delete only this test's synthetic family. The disposable database is retained for inspection.
  if (family) await db.family.delete({ where: { id: family.id } });
  await db.$disconnect();
});
