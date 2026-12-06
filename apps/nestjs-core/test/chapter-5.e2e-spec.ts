import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { PrismaClient, Role } from '@prisma/client';
import { ZodValidationPipe } from 'nestjs-zod';
import request from 'supertest';
import { AiService } from '../src/modules/ai/ai.service';
import { AuthController } from '../src/modules/auth/auth.controller';
import { AuthService } from '../src/modules/auth/auth.service';
import { RateLimitService } from '../src/common/rate-limit/rate-limit.service';
import { JwtStrategy } from '../src/modules/auth/strategies/jwt.strategy';
import { ChoreController } from '../src/modules/chore/chore.controller';
import { ChoreService } from '../src/modules/chore/chore.service';
import { EventsGateway } from '../src/modules/events/events.gateway';
import { NotificationService } from '../src/modules/notifications/notification.service';
import { ShopController } from '../src/modules/shop/shop.controller';
import { ShopService } from '../src/modules/shop/shop.service';
import { PrismaService } from '../src/shared/prisma/prisma.service';
import { RedisService } from '../src/shared/redis/redis.service';

const url = process.env.CHAPTER5_TEST_DATABASE_URL;
const describeWithDatabase = url ? describe : describe.skip;
const repeatCount = Number(process.env.CHAPTER5_CONCURRENCY_RUNS ?? '1');
if (!Number.isSafeInteger(repeatCount) || repeatCount < 1) {
  throw new Error('CHAPTER5_CONCURRENCY_RUNS must be a positive integer.');
}
const runs = Array.from({ length: repeatCount }, (_, index) => index + 1);

describeWithDatabase('Chương 5 — HTTP và PostgreSQL', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let auth: AuthService;
  const familyIds: string[] = [];
  const sessionKeys = new Map<string, string>();
  const analyzeChoreImage = jest.fn();
  const api = () => request(app.getHttpServer());
  const proofImageUrl = 'https://example.test/fixture.jpg';

  beforeAll(async () => {
    const parsed = new URL(url!);
    if (
      !['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname) ||
      parsed.searchParams.get('schema') !== 'chapter5_fixture'
    ) {
      throw new Error(
        'Use localhost and schema=chapter5_fixture for Chapter 5 tests.',
      );
    }
    prisma = new PrismaClient({ datasourceUrl: url });
    const fixture = await Test.createTestingModule({
      imports: [PassportModule.register({ defaultStrategy: 'jwt' })],
      controllers: [AuthController, ChoreController, ShopController],
      providers: [
        AuthService,
        {
          provide: RateLimitService,
          useValue: { enforce: jest.fn().mockResolvedValue(undefined) },
        },
        ChoreService,
        ShopService,
        JwtService,
        JwtStrategy,
        { provide: ConfigService, useValue: new ConfigService({}) },
        { provide: PrismaService, useValue: prisma },
        {
          provide: RedisService,
          useValue: {
            get: (key: string) => Promise.resolve(sessionKeys.get(key) ?? null),
            setEx: (key: string, _ttl: number, value: string) => {
              sessionKeys.set(key, value);
              return Promise.resolve();
            },
          },
        },
        { provide: EventEmitter2, useValue: new EventEmitter2() },
        { provide: EventsGateway, useValue: { emitToFamily: jest.fn() } },
        {
          provide: NotificationService,
          useValue: { queuePush: jest.fn().mockResolvedValue(undefined) },
        },
        {
          provide: AiService,
          useValue: {
            analyzeChoreImage,
            approvalThreshold: 0.8,
            twoTierEnabled: true,
            isTwoTierTypeEnabled: (type: string) => type === 'MAKE_BED',
          },
        },
      ],
    }).compile();
    app = fixture.createNestApplication({ logger: false });
    app.useGlobalPipes(new ZodValidationPipe());
    await app.init();
    auth = app.get(AuthService);
  }, 30000);

  afterEach(async () => {
    analyzeChoreImage.mockReset();
    sessionKeys.clear();
    if (familyIds.length) {
      await prisma.family.deleteMany({ where: { id: { in: familyIds } } });
      familyIds.length = 0;
    }
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  async function createFamily() {
    const family = await prisma.family.create({
      data: { name: 'Chapter 5 fixture' },
    });
    familyIds.push(family.id);
    const parent = await prisma.user.create({
      data: {
        name: 'Test owner',
        familyId: family.id,
        role: Role.PARENT,
        isOwner: true,
        status: 'ACTIVE',
      },
    });
    const { accessToken } = await auth.generateToken(parent);
    return { family, parent, accessToken };
  }

  function createMember(
    familyId: string,
    role: Role = Role.KID,
    starBalance = 0,
  ) {
    return prisma.user.create({
      data: { familyId, role, name: 'Test member', starBalance },
    });
  }

  function createWorker() {
    // Jest loads the sibling workspace without changing Core's TypeScript rootDir.
    const { ChoreCronService } = jest.requireActual<{
      ChoreCronService: new (
        database: PrismaClient,
        notifications: object,
      ) => {
        handleRecurringChores(
          now?: Date,
          mode?: 'scheduled' | 'startup',
        ): Promise<void>;
      };
    }>('../../nestjs-worker/src/modules/chore-cron/chore-cron.service');
    return new ChoreCronService(prisma, {});
  }

  it('ADD-01/03: creates one assignment per child, deduplicates replay and rejects a mixed family', async () => {
    const { family, accessToken } = await createFamily();
    const outside = await createFamily();
    const [kidA, kidB, foreign] = await Promise.all([
      createMember(family.id),
      createMember(family.id),
      createMember(outside.family.id),
    ]);
    const data = {
      requestId: randomUUID(),
      kidIds: [kidA.id, kidB.id],
      title: 'Bài tập thử',
      starsReward: 5,
      dueDate: new Date().toISOString(),
    };
    const assign = (body: typeof data) =>
      api()
        .post('/api/v1/chores/batch')
        .auth(accessToken, { type: 'bearer' })
        .send(body);
    await assign(data).expect(201);
    await assign(data).expect(201);
    await assign({
      ...data,
      requestId: randomUUID(),
      kidIds: [kidA.id, foreign.id],
    }).expect(404);
    const chores = await prisma.assignedChore.findMany({
      where: { kidId: { in: [kidA.id, kidB.id, foreign.id] } },
    });
    expect(chores.map((chore) => chore.kidId).sort()).toEqual(
      [kidA.id, kidB.id].sort(),
    );
  }, 15000);

  it('ADD-02: materializes a matching day once across concurrent worker runs', async () => {
    const { family, parent } = await createFamily();
    const kid = await createMember(family.id);
    const days = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
    const now = new Date();
    now.setHours(9, 0, 0, 0);
    const today = now.getDay();
    const data = {
      familyId: family.id,
      kidId: kid.id,
      parentId: parent.id,
      title: 'Lịch lặp',
      starsReward: 5,
      dueDate: now,
      alarmTime: '09:00',
    };
    const [matching, excluded, later] = await Promise.all([
      prisma.assignedChore.create({
        data: { ...data, repeatSchedule: [days[today], days[(today + 1) % 7]] },
      }),
      prisma.assignedChore.create({
        data: { ...data, repeatSchedule: [days[(today + 1) % 7]] },
      }),
      prisma.assignedChore.create({
        data: { ...data, alarmTime: '10:00', repeatSchedule: [days[today]] },
      }),
    ]);
    await Promise.all([
      createWorker().handleRecurringChores(now),
      createWorker().handleRecurringChores(now),
    ]);
    expect(
      await prisma.assignedChore.findMany({
        where: { baseChoreId: { in: [matching.id, excluded.id, later.id] } },
        select: { baseChoreId: true, status: true },
      }),
    ).toEqual([{ baseChoreId: matching.id, status: 'PENDING' }]);
  }, 15000);

  it('ADD-RECOVERY: backfills only missing occurrences already due today', async () => {
    const { family, parent } = await createFamily();
    const kid = await createMember(family.id);
    const now = new Date(2026, 11, 6, 10, 30);
    const data = {
      familyId: family.id,
      kidId: kid.id,
      parentId: parent.id,
      title: 'Startup recovery',
      starsReward: 5,
      dueDate: new Date(2026, 11, 1),
    };
    const templates = await Promise.all(
      [
        { alarmTime: '09:00' },
        { alarmTime: null },
        { alarmTime: '10:30' },
        { alarmTime: '09:00' },
        { alarmTime: '15:00' },
        { alarmTime: '09:00', excludedDates: ['2026-12-06'] },
        { alarmTime: '09:00', endDate: new Date(2026, 11, 5, 23, 59) },
        { alarmTime: '09:00', dueDate: new Date(2026, 11, 13) },
        { alarmTime: '09:00', repeatSchedule: ['SAT'] },
      ].map((fixture) =>
        prisma.assignedChore.create({
          data: { ...data, repeatSchedule: ['SUN'], ...fixture },
        }),
      ),
    );
    const [missed, midnight, current, alreadyDone] = templates;
    const endOfToday = new Date(2026, 11, 6, 23, 59, 59, 999);
    const approved = await prisma.assignedChore.create({
      data: {
        ...data,
        baseChoreId: alreadyDone.id,
        dueDate: endOfToday,
        status: 'APPROVED',
        proofImageUrl,
      },
    });

    await Promise.all([
      createWorker().handleRecurringChores(now, 'startup'),
      createWorker().handleRecurringChores(now),
    ]);
    await createWorker().handleRecurringChores(now, 'startup');

    const occurrences = await prisma.assignedChore.findMany({
      where: { familyId: family.id, baseChoreId: { not: null } },
    });
    expect(occurrences).toHaveLength(4);
    expect(occurrences).toEqual(
      expect.arrayContaining([
        ...[missed, midnight, current].map(({ id }) =>
          expect.objectContaining({
            baseChoreId: id,
            status: 'PENDING',
            dueDate: endOfToday,
          }),
        ),
        expect.objectContaining({
          id: approved.id,
          status: 'APPROVED',
          proofImageUrl,
        }),
      ]),
    );
  }, 15000);

  it.each(runs)(
    'SUB-03 and APP-01/02: validates proof and awards stars once (run %i)',
    async () => {
      const { family, parent, accessToken } = await createFamily();
      const kid = await createMember(family.id, Role.KID, 10);
      const kidSession = await auth.generateToken(kid);
      const chore = await prisma.assignedChore.create({
        data: {
          familyId: family.id,
          parentId: parent.id,
          kidId: kid.id,
          title: 'Ảnh minh chứng',
          starsReward: 5,
          dueDate: new Date(),
          requireProof: true,
        },
      });
      const submit = (body: object) =>
        api()
          .put(`/api/v1/chores/${chore.id}/submit`)
          .auth(kidSession.accessToken, { type: 'bearer' })
          .send(body);
      await submit({}).expect(400);
      const submitted = await submit({ proofImageUrl }).expect(200);
      expect(submitted.body.status).toBe('WAITING_APPROVAL');

      const approve = () =>
        api()
          .put(`/api/v1/chores/${chore.id}/review`)
          .auth(accessToken, { type: 'bearer' })
          .send({ status: 'APPROVED' });
      const responses = await Promise.all([approve(), approve()]);
      expect(responses.filter(({ status }) => status === 200)).toHaveLength(1);
      expect(responses.some(({ status }) => [400, 409].includes(status))).toBe(
        true,
      );
      expect(
        (
          await prisma.assignedChore.findUniqueOrThrow({
            where: { id: chore.id },
          })
        ).status,
      ).toBe('APPROVED');
      expect(
        (await prisma.user.findUniqueOrThrow({ where: { id: kid.id } }))
          .starBalance,
      ).toBe(15);
      expect(
        await prisma.transaction.findMany({
          where: { userId: kid.id },
          select: { type: true, amount: true, referenceId: true },
        }),
      ).toEqual([{ type: 'EARN', amount: 5, referenceId: chore.id }]);
    },
    15000,
  );

  it.each([
    ['SUB-01', 'APPROVED', 5],
    ['SUB-02', 'PENDING', 0],
  ] as const)(
    '%s: routes the AI result or transport failure',
    async (_id, status, stars) => {
      const { family, parent } = await createFamily();
      const kid = await createMember(family.id);
      const { accessToken } = await auth.generateToken(kid);
      const chore = await prisma.assignedChore.create({
        data: {
          familyId: family.id,
          parentId: parent.id,
          kidId: kid.id,
          title: 'Dọn giường',
          starsReward: 5,
          dueDate: new Date(),
          requireProof: true,
          aiReview: true,
          aiChoreType: 'MAKE_BED',
        },
      });
      if (stars) {
        analyzeChoreImage.mockResolvedValueOnce({
          isApproved: true,
          confidence: 0.95,
          message: 'AI_APPROVED',
          detectedLabel: 'bed_made',
          modelVersion: 'findkids-vision-v2',
          route: 'VLM',
        });
      } else {
        analyzeChoreImage.mockRejectedValueOnce(new Error('Fixture timeout'));
      }
      const submissionId = randomUUID();
      const submit = (payload: object) =>
        api()
          .put(`/api/v1/chores/${chore.id}/submit`)
          .auth(accessToken, { type: 'bearer' })
          .send({ proofImageUrl, submissionId, ...payload })
          .expect(200);
      const response = await submit({});
      expect(analyzeChoreImage).toHaveBeenCalledWith(
        proofImageUrl,
        'MAKE_BED',
        submissionId,
      );
      expect(response.body.status).toBe(status);
      expect(response.body.aiAttemptCount).toBe(stars ? 1 : 0);
      if (!stars) {
        expect(response.body.aiRoute).toBe('UNAVAILABLE');
        expect((await submit({ requestParentReview: true })).body.status).toBe(
          'WAITING_APPROVAL',
        );
        expect(analyzeChoreImage).toHaveBeenCalledTimes(1);
      }
      expect(
        (await prisma.user.findUniqueOrThrow({ where: { id: kid.id } }))
          .starBalance,
      ).toBe(stars);
    },
    15000,
  );

  it.each(runs)(
    'BUY-02/03: spends stars only once and rejects a foreign reward (run %i)',
    async () => {
      const { family } = await createFamily();
      const outside = await createFamily();
      const kid = await createMember(family.id, Role.KID, 10);
      const [first, second, foreign] = await Promise.all(
        [family.id, family.id, outside.family.id].map((familyId, index) =>
          prisma.shopItem.create({
            data: {
              familyId,
              name: `Reward ${index}`,
              type: 'REAL_REWARD',
              priceStars: 8,
            },
          }),
        ),
      );
      const sessions = await Promise.all([
        auth.generateToken(kid),
        auth.generateToken(kid),
      ]);
      const buy = (itemId: string, token: string) =>
        api()
          .post(`/api/v1/shop/${itemId}/buy`)
          .auth(token, { type: 'bearer' })
          .send({});
      await buy(foreign.id, sessions[0].accessToken).expect(404);
      const responses = await Promise.all([
        buy(first.id, sessions[0].accessToken),
        buy(second.id, sessions[1].accessToken),
      ]);
      expect(responses.map(({ status }) => status).sort()).toEqual([201, 400]);
      const inventory = await prisma.inventory.findMany({
        where: { userId: kid.id },
      });
      expect(inventory).toHaveLength(1);
      expect(
        await prisma.transaction.findMany({
          where: { userId: kid.id },
          select: { type: true, amount: true, referenceId: true },
        }),
      ).toEqual([
        { type: 'SPEND', amount: -8, referenceId: inventory[0].itemId },
      ]);
      expect(
        (await prisma.user.findUniqueOrThrow({ where: { id: kid.id } }))
          .starBalance,
      ).toBe(2);
    },
    15000,
  );

  it.each([Role.KID, Role.PARENT])(
    'JOIN-01/02: activates the intended %s profile and prevents sequential replay',
    async (role) => {
      const { family, accessToken } = await createFamily();
      const outside = await createFamily();
      const member = await createMember(family.id, role);
      const invite = (token: string) =>
        api()
          .post('/api/v1/auth/invite-code')
          .auth(token, { type: 'bearer' })
          .send({ userId: member.id });
      const join = (inviteCode: string) =>
        api().post('/api/v1/auth/join').send({ inviteCode });
      await invite(outside.accessToken).expect(400);
      const { body: issued } = await invite(accessToken).expect(201);
      expect(issued.inviteCode).toMatch(/^\d{6}$/);
      await prisma.inviteCode.update({
        where: { userId: member.id },
        data: { expiresAt: new Date(Date.now() - 60_000) },
      });
      await join(issued.inviteCode).expect(400);
      const { body: reissued } = await invite(accessToken).expect(201);
      const { body: result } = await join(reissued.inviteCode).expect(200);
      expect(result.user).toMatchObject({
        id: member.id,
        familyId: family.id,
        role,
      });
      expect(
        (await prisma.user.findUniqueOrThrow({ where: { id: member.id } }))
          .status,
      ).toBe('ACTIVE');
      await api()
        .get('/api/v1/auth/me')
        .auth(result.accessToken, { type: 'bearer' })
        .expect(200);
      await join(reissued.inviteCode).expect(400);
    },
    15000,
  );

  it.each([Role.KID, Role.PARENT])(
    'JOIN-03: handles concurrent redemption of a %s code',
    async (role) => {
      const { family, accessToken } = await createFamily();
      const member = await createMember(family.id, role);
      const { body: issued } = await api()
        .post('/api/v1/auth/invite-code')
        .auth(accessToken, { type: 'bearer' })
        .send({ userId: member.id })
        .expect(201);
      const join = () =>
        api().post('/api/v1/auth/join').send({ inviteCode: issued.inviteCode });
      const sessionsBefore = sessionKeys.size;
      const responses = await Promise.all([join(), join()]);
      expect(
        await prisma.inviteCode.findUnique({ where: { userId: member.id } }),
      ).toBeNull();
      expect(responses.map(({ status }) => status).sort()).toEqual([200, 400]);
      expect(sessionKeys.size).toBe(sessionsBefore + 2);
      expect(
        responses.find(({ status }) => status === 400)?.body.accessToken,
      ).toBeUndefined();
    },
    15000,
  );

  it('FLOW-01: joins, receives a task, submits proof, earns stars and redeems a reward', async () => {
    const { family, accessToken } = await createFamily();
    const kid = await createMember(family.id, Role.KID, 10);
    const { body: code } = await api()
      .post('/api/v1/auth/invite-code')
      .auth(accessToken, { type: 'bearer' })
      .send({ userId: kid.id })
      .expect(201);
    const { body: joined } = await api()
      .post('/api/v1/auth/join')
      .send({ inviteCode: code.inviteCode })
      .expect(200);
    expect(joined.user).toMatchObject({
      id: kid.id,
      familyId: family.id,
      role: Role.KID,
    });
    const { body: assigned } = await api()
      .post('/api/v1/chores')
      .auth(accessToken, { type: 'bearer' })
      .send({
        kidId: kid.id,
        title: 'Nhiệm vụ quy trình 1',
        starsReward: 5,
        dueDate: new Date().toISOString(),
        requireProof: true,
      })
      .expect(201);
    const choreRoute = `/api/v1/chores/${assigned.id}`;
    const { body: submitted } = await api()
      .put(`${choreRoute}/submit`)
      .auth(joined.accessToken, { type: 'bearer' })
      .send({ proofImageUrl })
      .expect(200);
    expect(submitted.status).toBe('WAITING_APPROVAL');
    await api()
      .put(`${choreRoute}/review`)
      .auth(accessToken, { type: 'bearer' })
      .send({ status: 'APPROVED' })
      .expect(200);
    const reward = await prisma.shopItem.create({
      data: {
        name: 'Quà quy trình 1',
        familyId: family.id,
        priceStars: 8,
        type: 'REAL_REWARD',
      },
    });
    await api()
      .post(`/api/v1/shop/${reward.id}/buy`)
      .auth(joined.accessToken, { type: 'bearer' })
      .send({})
      .expect(201);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: kid.id } }))
        .starBalance,
    ).toBe(7);
    expect(
      await prisma.inventory.count({
        where: { userId: kid.id, itemId: reward.id },
      }),
    ).toBe(1);
    expect(
      await prisma.transaction.findMany({
        where: { userId: kid.id },
        orderBy: { amount: 'desc' },
        select: { type: true, amount: true, referenceId: true },
      }),
    ).toEqual([
      { type: 'EARN', amount: 5, referenceId: assigned.id },
      { type: 'SPEND', amount: -8, referenceId: reward.id },
    ]);
  }, 15000);

  it('FLOW-02: assigns a recurring task to two children and credits only the child who submitted', async () => {
    const { family, accessToken } = await createFamily();
    const outside = await createFamily();
    const [first, second, foreign] = await Promise.all([
      createMember(family.id),
      createMember(family.id),
      createMember(outside.family.id),
    ]);
    const now = new Date();
    const days = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
    await api()
      .post('/api/v1/chores/batch')
      .auth(accessToken, { type: 'bearer' })
      .send({
        requestId: randomUUID(),
        kidIds: [first.id, second.id],
        title: 'Lịch dọn giường',
        starsReward: 5,
        dueDate: now.toISOString(),
        repeatSchedule: [days[now.getDay()]],
        requireProof: true,
        aiReview: true,
        aiChoreType: 'MAKE_BED',
      })
      .expect(201, { assignedCount: 2 });
    const instances = () =>
      prisma.assignedChore.findMany({
        where: { familyId: family.id, baseChoreId: { not: null } },
      });
    const assigned = await instances();
    expect(assigned.map((chore) => chore.kidId).sort()).toEqual(
      [first.id, second.id].sort(),
    );
    const firstTask = assigned.find((chore) => chore.kidId === first.id)!;
    const { accessToken: kidToken } = await auth.generateToken(first);
    analyzeChoreImage.mockResolvedValueOnce({
      isApproved: true,
      confidence: 0.95,
      message: 'AI_APPROVED',
      detectedLabel: 'bed_made',
      modelVersion: 'findkids-vision-v2',
      route: 'VLM',
    });
    const { body } = await api()
      .put(`/api/v1/chores/${firstTask.id}/submit`)
      .auth(kidToken, { type: 'bearer' })
      .send({ proofImageUrl, submissionId: randomUUID() })
      .expect(200);
    expect(body).toMatchObject({ status: 'APPROVED', reviewSource: 'AI' });
    const final = await instances();
    expect(final).toHaveLength(2);
    expect(final.find((chore) => chore.kidId === second.id)?.status).toBe(
      'PENDING',
    );
    const balances = await Promise.all(
      [first, second, foreign].map(({ id }) =>
        prisma.user.findUniqueOrThrow({ where: { id } }),
      ),
    );
    expect(balances.map(({ starBalance }) => starBalance)).toEqual([5, 0, 0]);
    expect(
      await prisma.transaction.count({
        where: { userId: first.id, referenceId: firstTask.id, amount: 5 },
      }),
    ).toBe(1);
    expect(
      await prisma.assignedChore.count({
        where: { familyId: outside.family.id },
      }),
    ).toBe(0);
  }, 15000);

  const benchmark = process.env.CHAPTER5_BENCHMARK === '1' ? it : it.skip;
  benchmark(
    'PERF-01: measures API latency in local batches of 1, 5 and 10 sessions',
    async () => {
      const { family, accessToken } = await createFamily();
      const buyerReward = await prisma.shopItem.create({
        data: {
          name: 'Quà đo tải',
          familyId: family.id,
          priceStars: 8,
          type: 'REAL_REWARD',
        },
      });
      const sessions = await Promise.all(
        Array.from({ length: 10 }, async () => {
          const kid = await createMember(family.id, Role.KID, 100);
          const parent = await prisma.user.create({
            data: {
              name: 'Parent perf',
              familyId: family.id,
              role: Role.PARENT,
              status: 'ACTIVE',
            },
          });
          const [childSession, parentSession] = await Promise.all([
            auth.generateToken(kid),
            auth.generateToken(parent),
          ]);
          return {
            kid,
            kidToken: childSession.accessToken,
            parentToken: parentSession.accessToken,
          };
        }),
      );
      analyzeChoreImage.mockResolvedValue({
        isApproved: true,
        confidence: 0.95,
        message: 'AI_APPROVED',
        detectedLabel: 'bed_made',
        modelVersion: 'findkids-vision-v2',
        route: 'VLM',
      });
      await api()
        .get('/api/v1/auth/me')
        .auth(accessToken, { type: 'bearer' })
        .expect(200);
      const sampleCount = 30;
      for (const concurrency of [1, 5, 10]) {
        const jobs = Array.from(
          { length: sampleCount },
          (_, index) => sessions[index % concurrency],
        );
        // Prepare separate tasks for manual review and AI submission outside the timed interval.
        const [manual, vision] = await Promise.all(
          [false, true].map((aiReview) =>
            Promise.all(
              jobs.map(async ({ kid, parentToken }) => {
                const { body } = await api()
                  .post('/api/v1/chores')
                  .auth(parentToken, { type: 'bearer' })
                  .send({
                    title: aiReview ? 'Đo nộp ảnh' : 'Đo duyệt thủ công',
                    kidId: kid.id,
                    starsReward: 5,
                    dueDate: new Date().toISOString(),
                    requireProof: aiReview,
                    aiReview,
                    aiChoreType: aiReview ? 'MAKE_BED' : undefined,
                  })
                  .expect(201);
                return body.id as string;
              }),
            ),
          ),
        );
        await prisma.assignedChore.updateMany({
          where: { id: { in: manual } },
          data: { status: 'WAITING_APPROVAL' },
        });
        const operations = [
          {
            name: 'assign',
            expected: 201,
            send: (index: number) => {
              const { kid, parentToken } = jobs[index];
              return api()
                .post('/api/v1/chores/batch')
                .auth(parentToken, { type: 'bearer' })
                .send({
                  requestId: randomUUID(),
                  kidIds: [kid.id],
                  title: 'Đo giao nhiệm vụ',
                  starsReward: 5,
                  dueDate: new Date().toISOString(),
                });
            },
          },
          {
            name: 'submit-ai-mock',
            expected: 200,
            send: (index: number) =>
              api()
                .put(`/api/v1/chores/${vision[index]}/submit`)
                .auth(jobs[index].kidToken, { type: 'bearer' })
                .send({ proofImageUrl, submissionId: randomUUID() }),
          },
          {
            name: 'approve',
            expected: 200,
            send: (index: number) =>
              api()
                .put(`/api/v1/chores/${manual[index]}/review`)
                .auth(jobs[index].parentToken, { type: 'bearer' })
                .send({ status: 'APPROVED' }),
          },
          {
            name: 'redeem',
            expected: 201,
            send: (index: number) =>
              api()
                .post(`/api/v1/shop/${buyerReward.id}/buy`)
                .auth(jobs[index].kidToken, { type: 'bearer' })
                .send({}),
          },
        ];
        for (const { name, expected, send } of operations) {
          const durations: number[] = [];
          let errors = 0;
          for (let offset = 0; offset < sampleCount; offset += concurrency) {
            await Promise.all(
              Array.from({ length: concurrency }, async (_, index) => {
                const start = performance.now();
                try {
                  if ((await send(offset + index)).status !== expected)
                    errors++;
                } catch {
                  errors++;
                } finally {
                  durations.push(performance.now() - start);
                }
              }),
            );
          }
          durations.sort((a, b) => a - b);
          const percentile = (p: number) =>
            Number(durations[Math.ceil(p * durations.length) - 1].toFixed(1));
          process.stdout.write(
            `PERF-01 ${JSON.stringify({ name, concurrency, samples: durations.length, p50: percentile(0.5), p95: percentile(0.95), errors })}\n`,
          );
          expect(errors).toBe(0);
        }
      }
    },
    60000,
  );

  benchmark.each([10, 100, 500])(
    'PERF-02: materializes %i recurring templates',
    async (templates) => {
      const { family, parent } = await createFamily();
      const kid = await createMember(family.id);
      const now = new Date();
      const day = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][
        now.getDay()
      ];
      await prisma.assignedChore.createMany({
        data: Array.from({ length: templates }, (_, index) => ({
          familyId: family.id,
          parentId: parent.id,
          kidId: kid.id,
          title: `Mẫu đo lịch lặp ${index}`,
          starsReward: 5,
          dueDate: now,
          alarmTime: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
          repeatSchedule: [day],
        })),
      });
      const worker = createWorker();
      const start = performance.now();
      await worker.handleRecurringChores(now);
      const elapsedMs = Number((performance.now() - start).toFixed(1));
      const generated = await prisma.assignedChore.count({
        where: { familyId: family.id, baseChoreId: { not: null } },
      });
      expect(generated).toBe(templates);
      process.stdout.write(
        `PERF-02 ${JSON.stringify({ templates, generated, elapsedMs })}\n`,
      );
    },
    15000,
  );
});
