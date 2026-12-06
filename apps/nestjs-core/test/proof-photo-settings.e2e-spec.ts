import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { cleanupOpenApiDoc } from 'nestjs-zod';
import { Role } from '@prisma/client';
import request from 'supertest';
import { FamilyController } from '../src/modules/family/family.controller';
import { FamilyService } from '../src/modules/family/family.service';
import { AuthController } from '../src/modules/auth/auth.controller';
import { AuthService } from '../src/modules/auth/auth.service';
import { JwtAuthGuard } from '../src/modules/auth/strategies/jwt-auth.guard';
import { PrismaService } from '../src/shared/prisma/prisma.service';

// Real controllers, Zod validation and services; persistence/authentication are mocked.
describe('Per-child proof photo library setting over HTTP', () => {
  let app: INestApplication;
  let members: Record<string, unknown>[];
  const matches = (record, where) =>
    Object.entries(where).every(([key, value]) => record[key] === value);
  const select = (record, fields) =>
    Object.fromEntries(Object.keys(fields).map((key) => [key, record[key]]));
  const prisma = {
    user: {
      findFirst: jest.fn(({ where }) =>
        Promise.resolve(
          members.find((member) => matches(member, where)) ?? null,
        ),
      ),
      findUnique: jest.fn(({ where, select: fields }) => {
        const member = members.find((value) => matches(value, where));
        return Promise.resolve(member ? select(member, fields) : null);
      }),
      update: jest.fn(({ where, data }) => {
        const member = members.find((value) => matches(value, where))!;
        Object.assign(
          member,
          Object.fromEntries(
            Object.entries(data).filter(([, value]) => value !== undefined),
          ),
        );
        return Promise.resolve(member);
      }),
    },
    family: {
      findUnique: jest.fn(({ where, include }) =>
        Promise.resolve({
          id: where.id,
          name: 'Fixture family',
          users: members
            .filter((member) => member.familyId === where.id)
            .map((member) => select(member, include.users.select)),
        }),
      ),
    },
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [FamilyController, AuthController],
      providers: [
        FamilyService,
        { provide: PrismaService, useValue: prisma },
        { provide: EventEmitter2, useValue: { emit: jest.fn() } },
        {
          provide: AuthService,
          useValue: {
            getMe: AuthService.prototype.getMe.bind({ prisma }),
          },
        },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate(context) {
          const req = context.switchToHttp().getRequest();
          const member = members.find(
            (value) => value.id === req.headers['x-test-user'],
          );
          if (!member) return false;
          req.user = {
            id: member.id,
            familyId: member.familyId,
            role: member.role,
          };
          return true;
        },
      })
      .compile();
    app = module.createNestApplication();
    await app.init();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    members = [
      { id: 'parent', familyId: 'home', role: Role.PARENT, name: 'Parent' },
      { id: 'kid-a', familyId: 'home', role: Role.KID, name: 'Kid A' },
      { id: 'kid-b', familyId: 'home', role: Role.KID, name: 'Kid B' },
      {
        id: 'other-kid',
        familyId: 'other-home',
        role: Role.KID,
        name: 'Other kid',
      },
    ].map((member) => ({ ...member, allowProofPhotoUpload: false }));
  });
  afterAll(async () => app?.close());

  const update = (kid = 'kid-a', actor = 'parent') =>
    request(app.getHttpServer())
      .put(`/api/v1/family/members/${kid}`)
      .set('x-test-user', actor);

  it.each(['true', 1, null])('rejects non-boolean input %j', async (value) => {
    await update().send({ allowProofPhotoUpload: value }).expect(400);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('requires authentication and a parent in the same family', async () => {
    await update('kid-a', '').send({ allowProofPhotoUpload: true }).expect(403);
    await update('kid-a', 'kid-a')
      .send({ allowProofPhotoUpload: true })
      .expect(401);
    await update('other-kid').send({ allowProofPhotoUpload: true }).expect(404);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('saves true/false per child and exposes the saved value to both clients', async () => {
    await update()
      .send({ allowProofPhotoUpload: true, familyId: 'other-home' })
      .expect(200, { success: true });
    const api = request(app.getHttpServer());
    const profile = await api
      .get('/api/v1/auth/me')
      .set('x-test-user', 'kid-a')
      .expect(200);
    expect(profile.body.allowProofPhotoUpload).toBe(true);
    const family = await api
      .get('/api/v1/family')
      .set('x-test-user', 'parent')
      .expect(200);
    expect(
      family.body.members.find((member) => member.id === 'kid-a')
        .allowProofPhotoUpload,
    ).toBe(true);
    expect(
      family.body.members.find((member) => member.id === 'kid-b')
        .allowProofPhotoUpload,
    ).toBe(false);
    await update().send({ fullName: 'New name' }).expect(200);
    expect(
      members.find((member) => member.id === 'kid-a')?.allowProofPhotoUpload,
    ).toBe(true);
    await update().send({ allowProofPhotoUpload: false }).expect(200);
    expect(
      (await api.get('/api/v1/auth/me').set('x-test-user', 'kid-a').expect(200))
        .body.allowProofPhotoUpload,
    ).toBe(false);
  });

  it('documents a boolean in the request and both response schemas', () => {
    const doc = cleanupOpenApiDoc(
      SwaggerModule.createDocument(
        app,
        new DocumentBuilder()
          .setTitle('Proof settings')
          .setVersion('1.0')
          .build(),
      ),
    );
    for (const name of [
      'UpdateKidProfileDto',
      'FamilyMemberDto',
      'AuthUserDto',
    ]) {
      const schema = doc.components!.schemas![name] as {
        properties: Record<string, { type: string }>;
      };
      expect(schema.properties.allowProofPhotoUpload.type).toBe('boolean');
    }
  });
});
