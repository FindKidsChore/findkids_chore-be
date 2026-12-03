import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import request from 'supertest';
import { ChoreController } from './chore.controller';
import { ChoreService } from './chore.service';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';

describe('chore day window HTTP contract (isolated)', () => {
  let app: INestApplication;
  const findMany = jest.fn().mockResolvedValue([]);
  beforeAll(async () => {
    const service = new ChoreService({ assignedChore: { findMany } } as never,
      {} as never, {} as never, {} as never, {} as never);
    const module = await Test.createTestingModule({
      controllers: [ChoreController], providers: [{ provide: ChoreService, useValue: service }],
    }).overrideGuard(JwtAuthGuard).useValue({ canActivate(context) {
      context.switchToHttp().getRequest().user = { id: 'parent', familyId: 'family' };
      return true;
    } }).compile();
    app = module.createNestApplication();
    await app.init();
  });
  afterAll(async () => { await app.close(); });

  it('documents both query bounds on both endpoints; rejects a partial interval', async () => {
    const spec = SwaggerModule.createDocument(app, new DocumentBuilder().build());
    for (const suffix of ['family', 'kid/{kidId}']) {
      expect(spec.paths['/api/v1/chores/' + suffix].get?.parameters).toEqual(expect.arrayContaining(
        ['dateFrom', 'dateTo'].map(name => expect.objectContaining({name, in:'query', required:false})),
      ));
    }
    const from = '2026-11-19T17:00:00.000Z', to = '2026-11-20T17:00:00.000Z';
    await request(app.getHttpServer()).get('/api/v1/chores/kid/k1').query({dateFrom:from}).expect(400);
    expect(findMany).not.toHaveBeenCalled();
    await request(app.getHttpServer()).get('/api/v1/chores/family').query({dateFrom:from,dateTo:to}).expect(200, []);
    expect(findMany.mock.calls[0][0].where.familyId).toBe('family');
  });
});
