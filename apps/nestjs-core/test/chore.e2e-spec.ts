import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module';

describe('Chore Flow (e2e)', () => {
  let app: INestApplication;
  
  let parentToken: string;
  let kidToken: string;
  let inviteCode: string;
  let kidId: string;
  let choreId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  // --- PREPARE DATA ---
  it('Setup: Create Parent, Kid, and Tokens', async () => {
    // 1. Parent Login -> auto creates Family
    const parentRes = await request(app.getHttpServer())
      .post('/api/v1/auth/parent/social-login')
      .send({
        provider: 'GOOGLE',
        token: 'test-token-chore',
        deviceToken: 'parent-device-123',
      });
    parentToken = parentRes.body.accessToken;

    // 2. Create Invite Code for Kid
    const inviteRes = await request(app.getHttpServer())
      .post('/api/v1/auth/invite-code')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ childName: 'Test Kid' });
    inviteCode = inviteRes.body.inviteCode;
    kidId = inviteRes.body.childId;

    // 3. Kid Join -> get token
    const kidRes = await request(app.getHttpServer())
      .post('/api/v1/auth/kid/join')
      .send({ inviteCode, deviceToken: 'kid-device-123' });
    kidToken = kidRes.body.accessToken;
  });

  // --- CHORE TESTS ---
  it('/api/v1/chores (POST) - Parent creates a chore requiring proof', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/chores')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({
        title: 'Clean the room',
        kidId: kidId,
        starsReward: 10,
        dueDate: new Date().toISOString(),
        timeOfDay: 'ANYTIME',
        requireProof: true,
        aiReview: false,
      })
      .expect(201);

    expect(response.body).toHaveProperty('id');
    expect(response.body.title).toBe('Clean the room');
    expect(response.body.requireProof).toBe(true);
    
    choreId = response.body.id;
  });

  it('/api/v1/chores/family (GET) - Fetch family chores', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/chores/family')
      .set('Authorization', `Bearer ${parentToken}`)
      .expect(200);

    expect(Array.isArray(response.body)).toBe(true);
    expect(response.body.length).toBeGreaterThan(0);
    expect(response.body.find((c: any) => c.id === choreId)).toBeDefined();
  });

  it('/api/v1/chores/:id/submit (PUT) - Kid submits chore with proof', async () => {
    const response = await request(app.getHttpServer())
      .put(`/api/v1/chores/${choreId}/submit`)
      .set('Authorization', `Bearer ${kidToken}`)
      .send({
        proofImageUrl: 'https://example.com/proof.jpg',
      })
      .expect(200);

    expect(response.body.status).toBe('WAITING_APPROVAL');
  });

  it('/api/v1/chores/:id/review (PUT) - Parent approves chore', async () => {
    const response = await request(app.getHttpServer())
      .put(`/api/v1/chores/${choreId}/review`)
      .set('Authorization', `Bearer ${parentToken}`)
      .send({
        status: 'APPROVED',
      })
      .expect(200);

    expect(response.body.status).toBe('APPROVED');
  });

  it('Verify Kid Stars increased', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${kidToken}`)
      .expect(200);

    expect(response.body.starBalance).toBeGreaterThanOrEqual(10);
  });
});
