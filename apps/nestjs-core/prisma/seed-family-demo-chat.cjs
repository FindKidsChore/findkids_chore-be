'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { PrismaClient, Prisma } = require('@prisma/client');
const {
  DynamoDB,
  GetItemCommand,
  TransactWriteItemsCommand,
} = require('@aws-sdk/client-dynamodb');
const { CAMPAIGN: BASE_CAMPAIGN } = require('./seed-family-demo.cjs');
const CAMPAIGN = 'family-demo-chat-20261208-v1';
const fail = (message) => {
  throw new Error(message);
};
const hash = (value) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
const key = (row) => ({ pk: row.pk, sk: row.sk });
const TABLE = 'findkids_chat';

function membershipRows(familyId, userIds, groupName, now) {
  if (
    !familyId ||
    userIds.length < 2 ||
    new Set(userIds).size !== userIds.length
  )
    fail('Invalid family membership set.');
  const ids = [...userIds].sort();
  const rows = [];
  const add = (userId, threadId, isGroup, threadName) =>
    rows.push({
      pk: { S: `USER#${userId}` },
      sk: { S: `THREAD#${threadId}` },
      isGroup: { BOOL: isGroup },
      threadName: { S: threadName },
      unreadCount: { N: '0' },
      createdAt: { N: String(now.getTime()) },
      updatedAt: { N: String(now.getTime()) },
      demoMembershipCampaign: { S: CAMPAIGN },
    });
  for (const id of ids) add(id, `FAMILY_${familyId}`, true, groupName);
  for (let i = 0; i < ids.length; i++)
    for (let j = i + 1; j < ids.length; j++) {
      const thread = `${ids[i]}_${ids[j]}`;
      add(ids[i], thread, false, 'Trò chuyện riêng');
      add(ids[j], thread, false, 'Trò chuyện riêng');
    }
  if (rows.length > 25)
    fail('Family exceeds this narrowly scoped repair limit.');
  return rows;
}

async function readItem(ddb, Key, projection) {
  const response = await ddb.send(
    new GetItemCommand({
      TableName: TABLE,
      Key,
      ConsistentRead: true,
      ...(projection ? { ProjectionExpression: projection } : {}),
    }),
  );
  return response.Item;
}

async function syncChat(prisma, ddb, options, now = new Date()) {
  const base = JSON.parse(fs.readFileSync(options.baseBackup, 'utf8'));
  if (base.campaign !== BASE_CAMPAIGN || base.familyId !== options.familyId)
    fail('Original demo manifest does not match the requested family.');
  return prisma.$transaction(
    async (tx) => {
      const parent = await tx.user.findUnique({
        where: { email: options.email },
        select: { id: true, familyId: true, role: true },
      });
      if (
        !parent ||
        parent.role !== 'PARENT' ||
        parent.familyId !== base.familyId ||
        parent.id !== base.parentId
      )
        fail('Parent scope does not match the demo family.');
      if (options.apply) {
        await tx.$queryRaw`SELECT "id" FROM "Family" WHERE "id"=${base.familyId} FOR UPDATE`;
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "familyId"=${base.familyId} ORDER BY "id" FOR UPDATE`;
      }
      const users = await tx.user.findMany({
        where: { familyId: base.familyId },
        select: { id: true, role: true },
        orderBy: { id: 'asc' },
      });
      const userIds = users.map((u) => u.id);
      if (
        [
          base.parentId,
          base.existingKidId,
          ...base.profiles.map((p) => p.id),
        ].some((id) => !userIds.includes(id))
      )
        fail('An original demo family member is missing.');
      const marker = await tx.choreAssignmentBatch.findUnique({
        where: {
          familyId_parentId_requestId: {
            familyId: base.familyId,
            parentId: base.parentId,
            requestId: BASE_CAMPAIGN,
          },
        },
      });
      if (marker?.payloadHash !== base.fingerprint)
        fail('Original demo marker is missing or changed.');
      const meta = await readItem(
        ddb,
        { pk: { S: `THREAD#FAMILY_${base.familyId}` }, sk: { S: 'META#' } },
        'threadName',
      );
      if (!meta)
        fail(
          'Family chat metadata is missing; review before creating memberships.',
        );
      const rows = membershipRows(
        base.familyId,
        userIds,
        meta.threadName?.S || 'Nhóm Gia đình',
        now,
      );
      const existing = [],
        missing = [];
      for (const row of rows) {
        const item = await readItem(ddb, key(row), 'pk, sk');
        (item ? existing : missing).push(row);
      }
      const fingerprint = hash({
        campaign: CAMPAIGN,
        familyId: base.familyId,
        parentId: base.parentId,
        userIds,
        missing: missing.map((row) => ({
          key: key(row),
          isGroup: row.isGroup,
          threadName: row.threadName,
        })),
      });
      const summary = {
        state: options.apply ? 'applied' : 'dry-run',
        campaign: CAMPAIGN,
        familyMembers: userIds.length,
        existingMemberships: existing.length,
        missingMemberships: missing.length,
        missingFamilyMemberships: missing.filter((row) => row.isGroup.BOOL)
          .length,
        missingDirectMemberships: missing.filter((row) => !row.isGroup.BOOL)
          .length,
        fingerprint,
      };
      if (!options.apply || !missing.length)
        return {
          ...summary,
          state:
            options.apply && !missing.length
              ? 'already-synchronized'
              : summary.state,
        };
      if (!options.backupFile || options.expectedFingerprint !== fingerprint)
        fail(
          'Apply requires the exact dry-run fingerprint and an unused recovery path.',
        );
      fs.mkdirSync(path.dirname(path.resolve(options.backupFile)), {
        recursive: true,
        mode: 0o700,
      });
      fs.writeFileSync(
        options.backupFile,
        JSON.stringify(
          {
            campaign: CAMPAIGN,
            familyId: base.familyId,
            parentId: base.parentId,
            fingerprint,
            rows: missing,
            at: now.toISOString(),
          },
          null,
          2,
        ),
        { flag: 'wx', mode: 0o600 },
      );
      // Either every missing edge is inserted, or none are. A concurrent writer
      // causes a conditional failure; preview again rather than overwriting it.
      await ddb.send(
        new TransactWriteItemsCommand({
          ClientRequestToken: fingerprint.slice(0, 36),
          TransactItems: missing.map((row) => ({
            Put: {
              TableName: TABLE,
              Item: row,
              ConditionExpression:
                'attribute_not_exists(pk) AND attribute_not_exists(sk)',
            },
          })),
        }),
      );
      for (const row of missing)
        if (!(await readItem(ddb, key(row), 'pk, sk')))
          fail(
            'A new chat membership could not be verified. Preserve recovery manifest.',
          );
      return summary;
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      timeout: 60000,
      maxWait: 10000,
    },
  );
}

async function verifyCalls(prisma, ddb, options) {
  const base = JSON.parse(fs.readFileSync(options.baseBackup, 'utf8'));
  const users = await prisma.user.findMany({
    where: { familyId: options.familyId },
    select: { id: true, familyId: true },
  });
  if (users.length < 2 || users.some((u) => u.familyId !== base.familyId))
    fail('Verification family mismatch.');
  const dynamoose = require('dynamoose');
  dynamoose.aws.ddb.set(ddb);
  const dist = path.resolve(
    __dirname,
    process.env.FAMILY_DEMO_CORE_DIST || '../dist/src',
  );
  const { ChatSchema } = require(
    path.join(dist, 'modules/chat/schemas/chat.schema.js'),
  );
  const { ChatService } = require(
    path.join(dist, 'modules/chat/chat.service.js'),
  );
  const { CallController } = require(
    path.join(dist, 'modules/call/call.controller.js'),
  );
  const model = dynamoose.model(TABLE, ChatSchema, {
    create: false,
    waitForActive: false,
  });
  const chat = new ChatService(model, {}, prisma, {}, {});
  // Exercise the deployed authorization path with actual memberships and Prisma.
  // No JWT/LiveKit access token is minted, and no call signaling is sent.
  let generated = 0;
  const controller = new CallController(
    {
      generateToken: async () => {
        generated++;
        return 'verification-placeholder';
      },
    },
    chat,
    { get: () => undefined },
    prisma,
    {},
  );
  let directChecks = 0,
    groupChecks = 0;
  for (const u of users) {
    const req = { user: { id: u.id, familyId: u.familyId } };
    for (const other of users.filter((x) => x.id !== u.id)) {
      await controller.getToken(req, [u.id, other.id].sort().join('_'));
      directChecks++;
    }
    await controller.getToken(req, `FAMILY_${u.familyId}`);
    groupChecks++;
  }
  return {
    state: 'authorization-verified',
    familyMembers: users.length,
    directChecks,
    groupChecks,
    authorizationPathsPassed: generated,
    noRealTokensCreated: true,
  };
}

function parseArgs(args) {
  const o = { apply: false };
  const fields = {
    '--email': 'email',
    '--family-id': 'familyId',
    '--base-backup': 'baseBackup',
    '--backup-file': 'backupFile',
    '--expected-fingerprint': 'expectedFingerprint',
  };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--apply') o.apply = true;
    else if (args[i] === '--verify') o.verify = true;
    else if (fields[args[i]] && args[i + 1]) o[fields[args[i]]] = args[++i];
    else fail('Unknown or incomplete chat seed argument.');
  }
  if (!o.email || !o.familyId || !o.baseBackup)
    fail('--email, --family-id and --base-backup are required.');
  if (o.verify && o.apply) fail('Verification must be read-only.');
  return o;
}

if (require.main === module) {
  const p = new PrismaClient({ log: [] });
  let ddb;
  (async () => {
    const o = parseArgs(process.argv.slice(2));
    ddb = new DynamoDB({
      region: process.env.CLOUD_REGION,
      credentials: {
        accessKeyId: process.env.CLOUD_ACCESS_KEY_ID,
        secretAccessKey: process.env.CLOUD_SECRET_ACCESS_KEY,
      },
    });
    console.log(
      JSON.stringify(
        o.verify ? await verifyCalls(p, ddb, o) : await syncChat(p, ddb, o),
        null,
        2,
      ),
    );
  })()
    .catch((e) => {
      console.error(
        e.constructor === Error && !e.code
          ? e.message
          : JSON.stringify({
              state: 'failed-check-memberships-before-retrying',
              errorType: e.name,
              code: /^[A-Z0-9_]{2,40}$/.test(e.code || '') ? e.code : undefined,
              httpStatus: e.$metadata?.httpStatusCode,
              message:
                'Read the recovery manifest and verify actual memberships before retrying. No credentials, tokens or message contents logged.',
            }),
      );
      process.exitCode = 1;
    })
    .finally(async () => {
      if (ddb) ddb.destroy();
      await p.$disconnect();
    });
}
module.exports = { CAMPAIGN, membershipRows, syncChat, verifyCalls, parseArgs };
