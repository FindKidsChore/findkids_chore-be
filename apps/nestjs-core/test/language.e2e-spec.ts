import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient, Role } from '@prisma/client';
import request from 'supertest';
import { AuthController } from '../src/modules/auth/auth.controller';
import { AuthService } from '../src/modules/auth/auth.service';
import { JwtAuthGuard } from '../src/modules/auth/strategies/jwt-auth.guard';

const url = process.env.LANGUAGE_TEST_DATABASE_URL;
const describeWithDatabase = url ? describe : describe.skip;

describeWithDatabase('Account language over HTTP and PostgreSQL', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let kidId: string;
  let parentId: string;

  beforeAll(async () => {
    const parsed = new URL(url!);
    if (!['localhost', '127.0.0.1'].includes(parsed.hostname) ||
        parsed.pathname !== '/language_verify') {
      throw new Error('Use the isolated local language_verify database.');
    }
    prisma = new PrismaClient({ datasourceUrl: url });
    kidId = (await prisma.user.create({ data: { name: 'Kid fixture', role: Role.KID } })).id;
    parentId = (await prisma.user.create({ data: { name: 'Parent fixture', role: Role.PARENT } })).id;
    const module = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [{
        provide: AuthService,
        useValue: {
          getMe: AuthService.prototype.getMe.bind({ prisma }),
          updateLanguage: AuthService.prototype.updateLanguage.bind({ prisma }),
        },
      }],
    }).overrideGuard(JwtAuthGuard).useValue({
      canActivate(context) {
        const req = context.switchToHttp().getRequest();
        if (!req.headers['x-test-role']) return false;
        const role = req.headers['x-test-role'];
        req.user = { id: role === Role.PARENT ? parentId : kidId, role };
        return true;
      },
    }).compile();
    app = module.createNestApplication();
    await app.init();
  }, 30000);

  afterAll(async () => {
    await app?.close();
    if (prisma) {
      await prisma.user.deleteMany({ where: { id: { in: [kidId, parentId].filter(Boolean) } } });
      await prisma.$disconnect();
    }
  });

  it('validates the input, initializes only once and scopes manual changes to the current account', async () => {
    const api = request(app.getHttpServer());
    const route = '/api/v1/auth/me/language';
    const parent = () => api.patch(route).set('x-test-role', Role.PARENT);
    await api.patch(route).send({ language: 'en' }).expect(403);
    await api.patch(route).set('x-test-role', Role.KID).send({ language: 'en' }).expect(403);
    await parent().send({ language: 'jp' }).expect(400);
    expect((await api.get('/api/v1/auth/me').set('x-test-role', Role.PARENT).expect(200)).body.language).toBeNull();
    const [first, second] = await Promise.all([
      parent().send({ language: 'en', initialize: true }).expect(200),
      parent().send({ language: 'vi', initialize: true }).expect(200),
    ]);
    expect(second.body.language).toBe(first.body.language);
    await parent().send({ language: 'en', userId: kidId }).expect(200, { language: 'en' });
    await parent().send({ language: 'vi', initialize: true }).expect(200, { language: 'en' });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: kidId } })).language).toBeNull();
    await prisma.user.update({ where: { id: kidId }, data: { language: 'en' } });
    expect((await api.get('/api/v1/auth/me').set('x-test-role', Role.KID).expect(200)).body.language).toBe('vi');
    expect((await api.get('/api/v1/auth/me').set('x-test-role', Role.PARENT).expect(200)).body.language).toBe('en');
    await expect(prisma.user.update({ where: { id: kidId }, data: { language: 'jp' } })).rejects.toThrow();
  });
});
