import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import request from 'supertest';
import { AchievementsController } from '../src/modules/achievements/achievements.controller';
import { AchievementsService } from '../src/modules/achievements/achievements.service';
import { JwtAuthGuard } from '../src/modules/auth/strategies/jwt-auth.guard';

describe('Achievements HTTP contract', () => {
  let app: INestApplication;
  const service = {
    collection: jest
      .fn()
      .mockResolvedValue({ total: 7, unlockedCount: 0, items: [] }),
    seen: jest.fn().mockResolvedValue({
      code: 'FIRST_STEP',
      seenAt: '2026-12-16T01:00:00.000Z',
    }),
  };
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [AchievementsController],
      providers: [{ provide: AchievementsService, useValue: service }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate(ctx) {
          const req = ctx.switchToHttp().getRequest();
          if (!req.headers['x-role']) return false;
          req.user = {
            id: 'actor',
            familyId: 'authenticated-family',
            role: req.headers['x-role'],
          };
          return true;
        },
      })
      .compile();
    app = module.createNestApplication();
    await app.init();
  });
  afterAll(() => app.close());
  it('scopes me to the authenticated kid, ignoring supplied IDs', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/achievements/me?userId=other&familyId=other')
      .set('x-role', 'KID')
      .expect(200);
    expect(service.collection).toHaveBeenLastCalledWith(
      'actor',
      'authenticated-family',
    );
    await request(app.getHttpServer())
      .get('/api/v1/achievements/me')
      .set('x-role', 'PARENT')
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/achievements/me')
      .expect(403);
  });
  it('restricts viewing another kid to parents and authenticates the family scope', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/achievements/kids/child')
      .set('x-role', 'KID')
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/achievements/kids/child?familyId=other')
      .set('x-role', 'PARENT')
      .expect(200);
    expect(service.collection).toHaveBeenLastCalledWith(
      'child',
      'authenticated-family',
    );
  });
  it('acknowledges only as the current kid', async () => {
    await request(app.getHttpServer())
      .patch('/api/v1/achievements/me/FIRST_STEP/seen')
      .set('x-role', 'KID')
      .expect(200);
    expect(service.seen).toHaveBeenLastCalledWith(
      'actor',
      'authenticated-family',
      'FIRST_STEP',
    );
    await request(app.getHttpServer())
      .patch('/api/v1/achievements/me/FIRST_STEP/seen')
      .set('x-role', 'PARENT')
      .expect(403);
  });
  it('publishes concrete response schemas for Orval', () => {
    const doc = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );
    expect(
      doc.paths['/api/v1/achievements/me'].get?.responses['200'].content?.[
        'application/json'
      ].schema?.$ref,
    ).toBe('#/components/schemas/AchievementCollectionDto');
    const schema: any = doc.components?.schemas?.AchievementDto;
    expect(schema.properties.unlockedAt.nullable).toBe(true);
    expect(schema.required).toContain('progress');
  });
});
