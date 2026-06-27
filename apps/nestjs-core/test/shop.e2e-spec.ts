import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import { PrismaService } from '../src/common/prisma/prisma.service';

describe('Shop & Inventory Flow (e2e)', () => {
  let app: INestApplication;

  let parentToken: string;
  let parentId: string;
  let familyId: string;

  let kidToken: string;
  let kidId: string;

  let globalItemId: string;
  let customRewardId: string;
  let inventoryId: string;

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

  // Since we runInBand, we can rely on the DB created in auth.e2e or chore.e2e, 
  // BUT to be safe and independent, we should create a new parent/kid here or just use a mock login.
  // Actually, we can use a new parent email to ensure isolation.
  
  it('/api/v1/auth/parent/social-login (POST) - Parent Login (Shop)', async () => {
    // We can mock Google Token logic by passing a special token if we modify verifyGoogleToken 
    // Or we just use the same "testparent@example.com" if we don't care about isolation.
    // For now, let's just use the mock from auth.service that returns "testparent@example.com".
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/parent/social-login')
      .send({
        provider: 'GOOGLE',
        token: 'test-token-shop', 
      })
      .expect(201); // 201 Created or 200 OK

    parentToken = response.body.accessToken;
    parentId = response.body.user.id;
    familyId = response.body.user.familyId;
  });

  it('/api/v1/auth/invite-code (POST) - Create Kid', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/invite-code')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({
        childName: 'Shop Kid',
      })
      .expect(201);

    const inviteCode = response.body.inviteCode;

    const kidRes = await request(app.getHttpServer())
      .post('/api/v1/auth/kid/join')
      .send({ inviteCode })
      .expect(201);

    kidToken = kidRes.body.accessToken;
    kidId = kidRes.body.user.id;
  });

  it('Setup: Admin creates a global item directly via Prisma', async () => {
    // In a real scenario, we might have an admin API. 
    // Here we can use PrismaService to seed a global item.
    const prisma = app.get(PrismaService);
    const item = await prisma.shopItem.create({
      data: {
        name: 'Cool Hat',
        type: 'AVATAR_HEAD',
        priceStars: 10,
        unlockLevel: 1,
      }
    });
    globalItemId = item.id;
    
    // Also give kid some stars
    await prisma.user.update({
      where: { id: kidId },
      data: { starBalance: 50, level: 2 }
    });
  });

  it('/api/v1/shop (POST) - Parent creates custom REAL_REWARD', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/shop')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({
        name: 'Go to the zoo',
        type: 'REAL_REWARD',
        priceStars: 20,
        unlockLevel: 1,
      })
      .expect(201);

    expect(response.body.name).toBe('Go to the zoo');
    customRewardId = response.body.id;
  });

  it('/api/v1/shop (GET) - Fetch all shop items (Kid)', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/shop')
      .set('Authorization', `Bearer ${kidToken}`)
      .expect(200);

    expect(Array.isArray(response.body)).toBe(true);
    // Should see both global and custom reward
    const names = response.body.map(i => i.name);
    expect(names).toContain('Cool Hat');
    expect(names).toContain('Go to the zoo');
  });

  it('/api/v1/shop/:itemId/buy (POST) - Kid buys custom reward', async () => {
    const response = await request(app.getHttpServer())
      .post(`/api/v1/shop/${customRewardId}/buy`)
      .set('Authorization', `Bearer ${kidToken}`)
      .expect(201);

    expect(response.body.userId).toBe(kidId);
    expect(response.body.itemId).toBe(customRewardId);
    inventoryId = response.body.id;
  });

  it('Verify Kid stars were deducted', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${kidToken}`)
      .expect(200);

    // Initial was 50, spent 20
    expect(response.body.starBalance).toBe(30);
  });

  it('/api/v1/shop/inventory (GET) - Kid views inventory', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/shop/inventory')
      .set('Authorization', `Bearer ${kidToken}`)
      .expect(200);

    expect(Array.isArray(response.body)).toBe(true);
    expect(response.body.length).toBeGreaterThanOrEqual(1);
    expect(response.body[0].item.name).toBe('Go to the zoo');
  });

  it('/api/v1/shop/inventory/:id/consume (PUT) - Parent consumes reward', async () => {
    await request(app.getHttpServer())
      .put(`/api/v1/shop/inventory/${inventoryId}/consume`)
      .set('Authorization', `Bearer ${parentToken}`)
      .expect(200);
      
    // Verify it is consumed
    const prisma = app.get(PrismaService);
    const inv = await prisma.inventory.findUnique({ where: { id: inventoryId } });
    expect(inv).not.toBeNull();
    expect(inv!.isConsumed).toBe(true);
  });

});
