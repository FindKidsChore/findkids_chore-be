import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient, Role } from '@prisma/client';
import request from 'supertest';
import { JwtAuthGuard } from '../src/modules/auth/strategies/jwt-auth.guard';
import { PetStreakController } from '../src/modules/pet-streak/pet-streak.controller';
import { PetStreakService } from '../src/modules/pet-streak/pet-streak.service';
import { recordPetTask } from '../src/modules/pet-streak/pet-streak-write';
import { PrismaService } from '../src/shared/prisma/prisma.service';

const testUrl = process.env.PET_STREAK_TEST_DATABASE_URL;
const describeWithDatabase = testUrl ? describe : describe.skip;

describeWithDatabase('Pet streak API and PostgreSQL concurrency', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let kidId: string;
  let familyId: string;

  beforeAll(async () => {
    const url = new URL(testUrl!);
    if (
      !['localhost', '127.0.0.1'].includes(url.hostname) ||
      url.pathname !== '/pet_streak_verify'
    ) {
      throw new Error('Use an isolated local pet_streak_verify database.');
    }
    prisma = new PrismaClient({ datasourceUrl: testUrl });
    const family = await prisma.family.create({
      data: {
        name: 'Pet streak fixture',
        users: { create: { name: 'Test kid', role: Role.KID } },
      },
      select: { id: true, users: { select: { id: true } } },
    });
    familyId = family.id;
    kidId = family.users[0].id;
    const module = await Test.createTestingModule({
      controllers: [PetStreakController],
      providers: [
        PetStreakService,
        { provide: PrismaService, useValue: prisma },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate(context) {
          const req = context.switchToHttp().getRequest();
          req.user = {
            id: kidId,
            familyId: req.headers['x-test-no-family'] ? null : familyId,
            role: req.headers['x-test-role'] ?? Role.KID,
          };
          return true;
        },
      })
      .compile();
    app = module.createNestApplication();
    await app.init();
  }, 30000);

  afterAll(async () => {
    await app?.close();
    if (familyId) await prisma.family.delete({ where: { id: familyId } });
    await prisma?.$disconnect();
  });

  it('stores the name on the authenticated kid before the pet unlocks', async () => {
    const api = request(app.getHttpServer());
    const rename = () => api.patch('/api/v1/pet-streak/name');
    expect(
      (await api.get('/api/v1/pet-streak').expect(200)).body.name,
    ).toBeNull();

    await rename()
      .set('x-test-role', Role.PARENT)
      .send({ name: 'Miu' })
      .expect(403);
    await rename()
      .set('x-test-no-family', '1')
      .send({ name: 'Miu' })
      .expect(403);
    await rename()
      .send({ name: 'x'.repeat(25) })
      .expect(400);
    await rename().send({ name: 'Mi\nu' }).expect(400);
    await rename().send({ name: '  Miu  ', kidId: 'another-kid' }).expect(200, {
      name: 'Miu',
    });
    const { body } = await api.get('/api/v1/pet-streak').expect(200);
    expect(body).toMatchObject({ name: 'Miu', state: 'LOCKED', bestStreak: 0 });

    await rename().send({ name: ' ' }).expect(200, { name: '' });
    expect((await api.get('/api/v1/pet-streak').expect(200)).body.name).toBe(
      '',
    );
  });

  it('deduplicates concurrent approvals and merges streaks when the missing day is approved', async () => {
    const credit = (day: string) =>
      prisma.$transaction((tx) =>
        recordPetTask(tx, kidId, { day, at: new Date() }, true),
      );
    await Promise.all([
      credit('2026-11-20'),
      credit('2026-11-20'),
      credit('2026-11-22'),
    ]);
    await credit('2026-11-21');
    expect(await prisma.petStreakDay.count({ where: { kidId } })).toBe(3);
    const api = request(app.getHttpServer());
    await api
      .get('/api/v1/pet-streak')
      .set('x-test-role', Role.PARENT)
      .expect(403);
    const { body } = await api.get('/api/v1/pet-streak').expect(200);
    expect(body).toMatchObject({ state: 'ACTIVE', bestStreak: 3, phase: 1 });
  });

  it('serializes simultaneous restores and enforces the monthly allowance', async () => {
    await prisma.petStreak.upsert({
      where: { kidId },
      create: { kidId, bestStreak: 3, lostAt: new Date(), name: 'Miu' },
      update: {
        bestStreak: 3,
        lostAt: new Date(),
        restoreMonth: null,
        restoresUsed: 0,
        name: 'Miu',
      },
    });
    const api = request(app.getHttpServer());
    const restore = () => api.post('/api/v1/pet-streak/restore');
    const concurrent = await Promise.all([restore(), restore(), restore()]);
    expect(concurrent.map(({ status }) => status).sort()).toEqual([
      200, 409, 409,
    ]);
    expect(
      concurrent.find(({ status }) => status === 200)?.body.restoresRemaining,
    ).toBe(2);
    expect(concurrent.find(({ status }) => status === 200)?.body.name).toBe(
      'Miu',
    );
    for (let remaining = 1; remaining >= 0; remaining--) {
      await prisma.petStreak.update({
        where: { kidId },
        data: { lostAt: new Date() },
      });
      const { body } = await restore().expect(200);
      expect(body.restoresRemaining).toBe(remaining);
    }
    await prisma.petStreak.update({
      where: { kidId },
      data: { lostAt: new Date() },
    });
    await restore().expect(409);
    expect(
      (await prisma.petStreak.findUniqueOrThrow({ where: { kidId } }))
        .restoresUsed,
    ).toBe(3);
  });
});
