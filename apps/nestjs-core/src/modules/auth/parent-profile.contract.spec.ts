import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import request from 'supertest';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './strategies/jwt-auth.guard';
import { FamilyController } from '../family/family.controller';
import { FamilyService } from '../family/family.service';

describe('parent profile HTTP contract', () => {
  let app: INestApplication;
  const updateParentProfile = jest.fn().mockResolvedValue({
    id: 'current-user',
    fullName: 'An',
    parentAlias: 'Ba',
    role: Role.PARENT,
  });
  const addFamilyMember = jest.fn().mockResolvedValue({ id: 'kid' });

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [AuthController, FamilyController],
      providers: [
        { provide: AuthService, useValue: { updateParentProfile } },
        { provide: FamilyService, useValue: { addFamilyMember } },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate(context) {
          const req = context.switchToHttp().getRequest();
          req.user = {
            id: 'current-user',
            familyId: 'current-family',
            role: req.headers['x-test-role'] ?? Role.PARENT,
          };
          return true;
        },
      })
      .compile();
    app = module.createNestApplication();
    await app.init();
  });

  afterEach(() => jest.clearAllMocks());
  afterAll(async () => app.close());

  it('documents the update endpoint and its request DTO', () => {
    const spec = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );
    expect(spec.paths['/api/v1/auth/me'].patch?.requestBody).toBeDefined();
    expect(spec.components?.schemas?.UpdateParentProfileDto).toMatchObject({
      required: ['fullName', 'parentAlias'],
    });
  });

  it('trims input and scopes the update to the authenticated parent', async () => {
    await request(app.getHttpServer())
      .patch('/api/v1/auth/me')
      .send({ id: 'other-user', fullName: ' An ', parentAlias: ' Ba ' })
      .expect(200);
    expect(updateParentProfile).toHaveBeenCalledWith('current-user', {
      fullName: 'An',
      parentAlias: 'Ba',
    });
  });

  it('rejects edits by kids and invalid names', async () => {
    const body = { fullName: 'An', parentAlias: 'Ba' };
    await request(app.getHttpServer())
      .patch('/api/v1/auth/me')
      .set('x-test-role', Role.KID)
      .send(body)
      .expect(403);
    await request(app.getHttpServer())
      .patch('/api/v1/auth/me')
      .send({ ...body, parentAlias: '   ' })
      .expect(400);
    expect(updateParentProfile).not.toHaveBeenCalled();
  });

  it('passes a validated alias and avatar URL to child creation', async () => {
    const dto = {
      role: Role.KID,
      name: 'Bé Bi',
      birthday: '2020-01-01T00:00:00.000Z',
      parentAlias: 'Ba',
      avatarUrl: 'https://example.com/avatar.png',
    };
    await request(app.getHttpServer())
      .post('/api/v1/family/members')
      .send(dto)
      .expect(201);
    expect(addFamilyMember).toHaveBeenCalledWith(
      'current-user',
      'current-family',
      dto,
    );
  });
});
