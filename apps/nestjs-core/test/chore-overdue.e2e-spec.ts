import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { cleanupOpenApiDoc } from 'nestjs-zod';
import { nextAwake } from '@findkids/ts-types';
import request from 'supertest';
import { ChoreController } from '../src/modules/chore/chore.controller';
import { ChoreService } from '../src/modules/chore/chore.service';
import { JwtAuthGuard } from '../src/modules/auth/strategies/jwt-auth.guard';

// Real transport, validation and business service; persistence and authentication are fixtures.
describe('chore overdue HTTP contract', () => {
  let app: INestApplication;
  let row: any;
  const notifications = { queuePush: jest.fn().mockResolvedValue(undefined) };
  const tx: any = {
    assignedChore: {
      findFirst: jest.fn(({ where }) =>
        Promise.resolve(
          where.id === row.id &&
            where.familyId === row.familyId &&
            (!where.parentId || where.parentId === row.parentId)
            ? { ...row }
            : null,
        ),
      ),
      updateMany: jest.fn(({ where, data }) => {
        if (
          where.status !== row.status ||
          where.updatedAt.getTime() !== row.updatedAt.getTime()
        )
          return Promise.resolve({ count: 0 });
        const version = data.penaltyVersion?.increment
          ? row.penaltyVersion + data.penaltyVersion.increment
          : (data.penaltyVersion ?? row.penaltyVersion);
        Object.assign(row, data, {
          penaltyVersion: version,
          updatedAt: new Date(row.updatedAt.getTime() + 1),
        });
        return Promise.resolve({ count: 1 });
      }),
      findUniqueOrThrow: jest.fn(() => Promise.resolve({ ...row })),
    },
    user: { findFirst: jest.fn().mockResolvedValue({ id: 'parent' }) },
  };
  tx.$transaction = (fn: (client: unknown) => unknown) => fn(tx);
  beforeAll(async () => {
    const service = new ChoreService(
      tx,
      {} as never,
      { emitToFamily: jest.fn() } as never,
      notifications as never,
      {} as never,
    );
    const module = await Test.createTestingModule({
      controllers: [ChoreController],
      providers: [{ provide: ChoreService, useValue: service }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate(context) {
          const req = context.switchToHttp().getRequest();
          req.user = {
            id: 'parent',
            familyId: req.headers['x-family'] ?? 'family',
            role: req.headers['x-role'] ?? 'PARENT',
          };
          return true;
        },
      })
      .compile();
    app = module.createNestApplication();
    await app.init();
  });
  beforeEach(() => {
    row = {
      id: 'chore',
      familyId: 'family',
      parentId: 'parent',
      kidId: 'kid',
      title: 'Test task',
      dueDate: new Date('2026-01-01T05:00:00Z'),
      status: 'WAITING_APPROVAL',
      timeOfDay: 'MORNING',
      penaltyEnabled: true,
      penaltyVersion: 1,
      reminderCount: 2,
      updatedAt: new Date('2026-01-01T00:00:00Z'),
      repeatSchedule: null,
    };
    notifications.queuePush.mockClear();
  });
  afterAll(async () => app.close());

  it('requires a parent-selected future redo deadline instead of reusing the expired deadline', async () => {
    const route = '/api/v1/chores/chore/review';
    await request(app.getHttpServer())
      .put(route)
      .send({ status: 'REJECTED' })
      .expect(400);
    expect(row.status).toBe('WAITING_APPROVAL');
    await request(app.getHttpServer())
      .put(route)
      .send({
        status: 'REJECTED',
        retryDueDate: new Date(Date.now() + 60000).toISOString(),
      })
      .expect(400);
    const retryDueDate = nextAwake(
      new Date(Date.now() + 3600000),
    ).toISOString();
    const result = await request(app.getHttpServer())
      .put(route)
      .send({
        status: 'REJECTED',
        retryDueDate,
        parentFeedback: 'Please try again',
      })
      .expect(200);
    expect(result.body).toMatchObject({
      status: 'REJECTED',
      retryDueDate,
      penaltyVersion: 2,
      reminderCount: 0,
      dueDate: '2026-01-01T05:00:00.000Z',
    });
    expect(notifications.queuePush).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ retryDueDate }),
      }),
    );
  });
  it('rejects a kid review and cross-family access', async () => {
    const body = {
      status: 'REJECTED',
      retryDueDate: nextAwake(new Date(Date.now() + 3600000)).toISOString(),
    };
    await request(app.getHttpServer())
      .put('/api/v1/chores/chore/review')
      .set('x-role', 'KID')
      .send(body)
      .expect(403);
    await request(app.getHttpServer())
      .put('/api/v1/chores/chore/review')
      .set('x-family', 'another-family')
      .send(body)
      .expect(404);
  });
  it('validates deadline times and prevents editing an expired chore', async () => {
    await request(app.getHttpServer())
      .patch('/api/v1/chores/chore')
      .send({ deadlineTime: '25:90' })
      .expect(400);
    row.status = 'EXPIRED';
    await request(app.getHttpServer())
      .patch('/api/v1/chores/chore')
      .send({ penaltyEnabled: false })
      .expect(400);
  });
  it('normalizes a morning deadline of 12:01 to 12:00, including its timestamp', async () => {
    row.status = 'PENDING';
    const result = await request(app.getHttpServer())
      .patch('/api/v1/chores/chore')
      .send({
        timeOfDay: 'MORNING',
        deadlineTime: '12:01',
        dueDate: '2030-01-01T05:01:00.000Z',
      })
      .expect(200);
    expect(result.body).toMatchObject({
      deadlineTime: '12:00',
      dueDate: '2030-01-01T05:00:00.000Z',
    });
  });
  it('caps an existing evening time when only the period changes to morning', async () => {
    Object.assign(row, {
      status: 'PENDING',
      timeOfDay: 'EVENING',
      deadlineTime: '20:00',
      dueDate: new Date('2030-01-01T13:00:00.000Z'),
    });
    const result = await request(app.getHttpServer())
      .patch('/api/v1/chores/chore')
      .send({ timeOfDay: 'MORNING' })
      .expect(200);
    expect(result.body).toMatchObject({
      deadlineTime: '12:00',
      dueDate: '2030-01-01T05:00:00.000Z',
    });
  });
  it.each(['01:00', '08:00', '08:29', '08:30'])(
    'sets end %s to at least 08:30 for an 08:00 start',
    async (deadlineTime) => {
      row.status = 'PENDING';
      const result = await request(app.getHttpServer())
        .patch('/api/v1/chores/chore')
        .send({
          timeOfDay: 'MORNING',
          alarmTime: '08:00',
          deadlineTime,
          dueDate: '2030-01-01T11:00:00.000Z',
        })
        .expect(200);
      expect(result.body).toMatchObject({
        deadlineTime: '08:30',
        dueDate: '2030-01-01T01:30:00.000Z',
      });
    },
  );
  it('keeps the timestamp and time aligned for an end earlier than start', async () => {
    row.status = 'PENDING';
    const result = await request(app.getHttpServer())
      .patch('/api/v1/chores/chore')
      .send({
        timeOfDay: 'MORNING',
        alarmTime: '08:00',
        deadlineTime: '01:00',
        dueDate: '2029-12-31T18:00:00.000Z',
      })
      .expect(200);
    expect(result.body).toMatchObject({
      deadlineTime: '08:30',
      dueDate: '2030-01-01T01:30:00.000Z',
    });
  });
  it.each([
    ['MORNING', '13:00', '08:00', '08:30'],
    ['MORNING', '12:00', '08:00', '08:30'],
    ['AFTERNOON', '18:00', '12:00', '12:30'],
    ['EVENING', '23:00', '18:00', '18:30'],
    ['MORNING', '11:59', '11:30', '12:00'],
    ['AFTERNOON', '17:59', '17:30', '18:00'],
    ['EVENING', '20:59', '20:30', '21:00'],
    ['ANYTIME', '23:59', '23:29', '23:59'],
  ])(
    'normalizes a %s start of %s before checking the end',
    async (timeOfDay, alarmTime, start, end) => {
      row.status = 'PENDING';
      const result = await request(app.getHttpServer())
        .patch('/api/v1/chores/chore')
        .send({
          timeOfDay,
          alarmTime,
          deadlineTime: '01:00',
          dueDate: '2030-01-01T00:00:00.000Z',
        })
        .expect(200);
      expect(result.body).toMatchObject({
        alarmTime: start,
        deadlineTime: end,
      });
    },
  );
  it('normalizes a stored late start when only the end is edited', async () => {
    Object.assign(row, {
      status: 'PENDING',
      alarmTime: '11:59',
      timeOfDay: 'MORNING',
    });
    const result = await request(app.getHttpServer())
      .patch('/api/v1/chores/chore')
      .send({ deadlineTime: '11:59' })
      .expect(200);
    expect(result.body).toMatchObject({
      alarmTime: '11:30',
      deadlineTime: '12:00',
    });
  });
  it('leaves historical times unchanged when editing only the title', async () => {
    Object.assign(row, {
      status: 'PENDING',
      alarmTime: '11:59',
      timeOfDay: 'MORNING',
    });
    const result = await request(app.getHttpServer())
      .patch('/api/v1/chores/chore')
      .send({ title: 'Updated task' })
      .expect(200);
    expect(result.body.alarmTime).toBe('11:59');
  });
  it('documents input and output policy fields for Orval', () => {
    const spec = cleanupOpenApiDoc(
      SwaggerModule.createDocument(app, new DocumentBuilder().build()),
    );
    expect(spec.components?.schemas?.ReviewChoreDto).toMatchObject({
      properties: { retryDueDate: { type: 'string', format: 'date-time' } },
    });
    expect(spec.components?.schemas?.CreateChoreDto).toMatchObject({
      properties: {
        penaltyEnabled: { type: 'boolean' },
        deadlineTime: expect.any(Object),
      },
    });
    expect(spec.components?.schemas?.ChoreDto).toMatchObject({
      properties: {
        penaltyActual: expect.any(Object),
        retryDueDate: expect.any(Object),
        reminderCount: expect.any(Object),
      },
    });
    expect(spec.components?.schemas?.ChoreStatus).toMatchObject({
      enum: expect.arrayContaining(['EXPIRED']),
    });
  });
});
