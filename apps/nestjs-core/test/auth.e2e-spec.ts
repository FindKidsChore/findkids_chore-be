import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module';

describe('Authentication & Family Flow (e2e)', () => {
  let app: INestApplication;

  let parentToken: string;
  let inviteCode: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    // Tùy chọn: Xóa dữ liệu test sau khi chạy xong để dọn dẹp DB
    // await prisma.user.deleteMany({ where: { email: 'testparent@example.com' } });
    await app.close();
  });

  it('/api/v1/auth/parent/social-login (POST) - Parent Login', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/parent/social-login')
      .send({
        provider: 'GOOGLE',
        token: 'test-token-auth',
        deviceToken: 'test-device-123',
      })
      .expect(201); // Created (hoặc 200 tùy NestJS trả về)

    expect(response.body).toHaveProperty('accessToken');
    expect(response.body.user).toHaveProperty('id');
    expect(response.body.user.role).toBe('PARENT');

    parentToken = response.body.accessToken;
  });

  it('/api/v1/auth/invite-code (POST) - Create Kid Invite Code', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/invite-code')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({
        childName: 'Bé Na e2e',
      })
      .expect(201);

    expect(response.body).toHaveProperty('inviteCode');
    expect(response.body.inviteCode).toHaveLength(6);

    inviteCode = response.body.inviteCode;
  });

  it('/api/v1/auth/kid/join (POST) - Kid Login via Invite Code', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/kid/join')
      .send({
        inviteCode: inviteCode,
      })
      .expect(201);

    expect(response.body).toHaveProperty('accessToken');
    expect(response.body.user.role).toBe('KID');
  });

  it('/api/v1/family (GET) - Fetch Family Members', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/family')
      .set('Authorization', `Bearer ${parentToken}`)
      .expect(200);

    expect(response.body).toHaveProperty('users');
    expect(Array.isArray(response.body.users)).toBeTruthy();
    // Chắc chắn phải có Parent và ít nhất 1 Kid
    expect(response.body.users.length).toBeGreaterThanOrEqual(2);
  });
});
