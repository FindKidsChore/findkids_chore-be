'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  membershipRows,
  syncChat,
  parseArgs,
} = require('./seed-family-demo-chat.cjs');
const { CAMPAIGN: BASE_CAMPAIGN } = require('./seed-family-demo.cjs');
const fs = require('node:fs'),
  path = require('node:path'),
  { tmpdir } = require('node:os');
test('creates only deterministic same-family group/direct edges, no messages or tokens', () => {
  const rows = membershipRows(
    'family',
    ['parent', 'kid2', 'kid1', 'kid3'],
    'Family fixture',
    new Date('2026-12-08T00:00:00Z'),
  );
  assert.equal(rows.length, 16);
  assert.equal(rows.filter((x) => x.isGroup.BOOL).length, 4);
  assert(
    rows.every(
      (r) =>
        r.pk.S.startsWith('USER#') &&
        r.sk.S.startsWith('THREAD#') &&
        !r.content,
    ),
  );
  assert.equal(rows.filter((r) => r.sk.S === 'THREAD#kid1_kid2').length, 2);
  assert.equal(new Set(rows.map((r) => r.pk.S + ':' + r.sk.S)).size, 16);
  assert.throws(
    () => membershipRows('family', ['same', 'same'], 'x', new Date()),
    /Invalid/,
  );
});
test('dry-run writes nothing; apply conditionally inserts only missing edges; retry preserves read state', async () => {
  const dir = fs.mkdtempSync(path.join(tmpdir(), 'chat-demo-'));
  const baseBackup = path.join(dir, 'base.json');
  const base = {
    campaign: BASE_CAMPAIGN,
    familyId: 'family',
    parentId: 'parent',
    existingKidId: 'kid1',
    profiles: [{ id: 'kid2' }, { id: 'kid3' }],
    fingerprint: 'original',
  };
  fs.writeFileSync(baseBackup, JSON.stringify(base));
  const users = ['parent', 'kid1', 'kid2', 'kid3'].map((id) => ({
    id,
    role: id === 'parent' ? 'PARENT' : 'KID',
    familyId: 'family',
  }));
  const tx = {
    user: { findUnique: async () => users[0], findMany: async () => users },
    choreAssignmentBatch: {
      findUnique: async () => ({ payloadHash: 'original' }),
    },
    $queryRaw: async () => [],
  };
  const prisma = { $transaction: async (fn) => fn(tx) };
  const records = new Map();
  const k = (x) => x.pk.S + '|' + x.sk.S;
  const existing = {
    pk: { S: 'USER#kid1' },
    sk: { S: 'THREAD#FAMILY_family' },
    unreadCount: { N: '9' },
    lastReadMessageId: { S: 'fixture-message' },
  };
  records.set(k(existing), existing);
  let writes = 0;
  const ddb = {
    send: async (command) => {
      if (command.constructor.name === 'GetItemCommand') {
        if (command.input.Key.pk.S === 'THREAD#FAMILY_family')
          return { Item: { threadName: { S: 'Family fixture' } } };
        return { Item: records.get(k(command.input.Key)) };
      }
      writes++;
      for (const item of command.input.TransactItems) {
        assert.equal(
          item.Put.ConditionExpression,
          'attribute_not_exists(pk) AND attribute_not_exists(sk)',
        );
        assert(!records.has(k(item.Put.Item)));
      }
      for (const item of command.input.TransactItems)
        records.set(k(item.Put.Item), item.Put.Item);
      return {};
    },
  };
  const options = {
    email: 'parent@example.test',
    familyId: 'family',
    baseBackup,
    backupFile: path.join(dir, 'recovery.json'),
  };
  const preview = await syncChat(prisma, ddb, options);
  assert.equal(writes, 0);
  assert.equal(preview.missingMemberships, 15);
  await assert.rejects(
    syncChat(prisma, ddb, {
      ...options,
      apply: true,
      expectedFingerprint: 'wrong',
    }),
    /fingerprint/,
  );
  assert.equal(writes, 0);
  await syncChat(prisma, ddb, {
    ...options,
    apply: true,
    expectedFingerprint: preview.fingerprint,
  });
  assert.equal(writes, 1);
  assert.deepEqual(records.get(k(existing)), existing);
  assert.equal(
    (await syncChat(prisma, ddb, { ...options, apply: true })).state,
    'already-synchronized',
  );
  assert.equal(writes, 1);
  await assert.rejects(
    syncChat(prisma, ddb, { ...options, familyId: 'other' }),
    /match/,
  );
});
test('CLI requires server-verifiable scope and keeps verification read-only', () => {
  assert.throws(() => parseArgs([]), /required/);
  assert.throws(
    () =>
      parseArgs([
        '--email',
        'p@example.test',
        '--family-id',
        'f',
        '--base-backup',
        'b',
        '--verify',
        '--apply',
      ]),
    /read-only/,
  );
});

test('existing call controller still rejects missing membership and cross-family callers', async () => {
  const dist = path.resolve(
    __dirname,
    process.env.FAMILY_DEMO_CORE_DIST || '../dist/src',
  );
  const { CallController } = require(
    path.join(dist, 'modules/call/call.controller.js'),
  );
  let membership = false,
    peerFamily = 'family',
    issued = 0;
  const controller = new CallController(
    {
      generateToken: async () => {
        issued++;
        return 'fixture-placeholder';
      },
    },
    { verifyUserInThread: async () => membership },
    { get: () => undefined },
    { user: { findUnique: async () => ({ familyId: peerFamily }) } },
    {},
  );
  const req = { user: { id: 'kid1', familyId: 'family' } };
  await assert.rejects(
    controller.getToken(req, 'kid1_kid2'),
    (e) => e.getStatus() === 403,
  );
  assert.equal(issued, 0);
  membership = true;
  await controller.getToken(req, 'kid1_kid2');
  assert.equal(issued, 1);
  peerFamily = 'other-family';
  await assert.rejects(
    controller.getToken(req, 'kid1_kid2'),
    (e) => e.getStatus() === 403,
  );
  await assert.rejects(
    controller.getToken(req, 'FAMILY_other-family'),
    (e) => e.getStatus() === 403,
  );
  assert.equal(issued, 1);
});
