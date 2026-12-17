const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { EventsGateway } = require('../dist/src/modules/events/events.gateway');
const { RedisService } = require('../dist/src/shared/redis/redis.service');

// Explicitly local. No application .env or production credentials are used.
const redis = new RedisService({
  get: (key, fallback) =>
    key === 'REDIS_HOST' ? '127.0.0.1' : key === 'REDIS_PORT' ? 6379 : fallback,
});
test.after(() => redis.onModuleDestroy());

async function fixture(run) {
  const id = randomUUID();
  const caller = `caller-${id}`;
  const recipient = `recipient-${id}`;
  const familyId = `family-${id}`;
  const callId = `redis-test-${id}`;
  const threadId = `${caller}_${recipient}`;
  const events = [];
  const prisma = {
    user: {
      findFirst: async () => ({ id: recipient }),
      findUnique: async () => ({ name: 'Fixture' }),
    },
    callLog: { create: async () => ({}), update: async () => ({}) },
  };
  const gateway = new EventsGateway({}, prisma, {}, redis, {
    queuePush: async () => {},
  });
  gateway.server = {
    to: () => ({ emit: (event, payload) => events.push({ event, payload }) }),
  };
  const socket = (sub) => ({
    data: { user: { sub, familyId } },
    emit: () => {},
  });
  const keys = [
    `call:session:${callId}`,
    `call:accepted:${callId}`,
    `call:participants:${callId}`,
    `call:active:user:${caller}`,
    `call:active:user:${recipient}`,
    `call:room:${threadId}`,
    `call:rejected:${callId}:${recipient}`,
  ];
  try {
    await gateway.handleCallInitiate(
      { callId, threadId, roomName: threadId, callType: 'AUDIO' },
      socket(caller),
    );
    events.length = 0;
    await run({ gateway, callId, recipient, familyId, socket, events });
  } finally {
    await redis.del(keys);
  }
}

test('Redis: HTTP-domain decline needs no recipient socket and retries leave the call closed', async () =>
  fixture(async ({ gateway, callId, recipient, familyId, events }) => {
    assert.deepEqual(
      await gateway.rejectCallForUser(callId, { sub: recipient, familyId }),
      { rejected: true },
    );
    assert.equal(await redis.get(`call:session:${callId}`), null);
    assert.ok(
      events.some(
        (item) => item.event === 'call_rejected' && item.payload.isFinal,
      ),
    );
    assert.deepEqual(
      await gateway.rejectCallForUser(callId, { sub: recipient, familyId }),
      { rejected: false },
    );
  }));

for (const order of ['accept-first', 'reject-first']) {
  test(`Redis: direct accept/reject decision stays exclusive (${order})`, async () =>
    fixture(
      async ({ gateway, callId, recipient, familyId, socket, events }) => {
        const accept = () =>
          gateway.handleCallAccept({ callId }, socket(recipient));
        const reject = () =>
          gateway.rejectCallForUser(callId, { sub: recipient, familyId });
        const results = await Promise.all(
          order === 'accept-first'
            ? [accept(), reject()]
            : [reject(), accept()],
        );
        const rejection = results.find(
          (value) => value && typeof value.rejected === 'boolean',
        );
        const record = await redis.get(`call:session:${callId}`);
        if (rejection.rejected) {
          assert.equal(record, null);
          assert.equal(await redis.get(`call:accepted:${callId}`), 'REJECTED');
          assert.ok(!events.some((item) => item.event === 'call_accepted'));
        } else {
          assert.equal(JSON.parse(record).status, 'CONNECTED');
          assert.ok(!events.some((item) => item.event === 'call_rejected'));
        }
      },
    ));
}

test('Redis: wrong family cannot change the invitation or busy locks', async () =>
  fixture(async ({ gateway, callId, recipient }) => {
    await assert.rejects(
      gateway.rejectCallForUser(callId, {
        sub: recipient,
        familyId: 'other-family',
      }),
      /không được mời/,
    );
    assert.ok(await redis.get(`call:session:${callId}`));
    assert.equal(await redis.get(`call:active:user:${recipient}`), callId);
  }));
