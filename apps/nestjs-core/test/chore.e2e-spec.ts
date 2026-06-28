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
  // Thiết lập dữ liệu nền: Tạo tài khoản Parent, xin mã mời, tạo tài khoản Kid và lấy Access Tokens tương ứng.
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
  // Kiểm tra luồng Tạo việc nhà (Chore)
  // Bố/mẹ tạo một việc nhà và gán cho bé, yêu cầu phải nộp bằng chứng (requireProof: true)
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

  // Kiểm tra chức năng lấy danh sách việc nhà của gia đình
  // Đảm bảo việc nhà vừa tạo xuất hiện trong danh sách khi dùng token của Parent
  it('/api/v1/chores/family (GET) - Fetch family chores', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/chores/family')
      .set('Authorization', `Bearer ${parentToken}`)
      .expect(200);

    expect(Array.isArray(response.body)).toBe(true);
    expect(response.body.length).toBeGreaterThan(0);
    expect(response.body.find((c: any) => c.id === choreId)).toBeDefined();
  });

  // Kiểm tra chức năng lấy danh sách mẫu việc nhà (Task Templates)
  it('/api/v1/chores/templates (GET) - Fetch task templates', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/chores/templates')
      .set('Authorization', `Bearer ${parentToken}`)
      .expect(200);

    expect(Array.isArray(response.body)).toBe(true);
  });

  // Kiểm tra luồng nộp bằng chứng của trẻ em (Submit Chore)
  // Bé gửi URL hình ảnh chụp bằng chứng hoàn thành công việc.
  // Trạng thái của việc nhà phải chuyển từ PENDING sang WAITING_APPROVAL (chờ duyệt).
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

  // Kiểm tra luồng phê duyệt việc nhà của phụ huynh (Review Chore)
  // Bố/mẹ xem xét bằng chứng và đồng ý (APPROVED). Hệ thống sẽ cập nhật trạng thái việc nhà
  // và ngầm định thực hiện Transaction cộng sao cho bé.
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

  // Kiểm tra việc cộng sao tự động sau khi duyệt (Gamification)
  // Xác minh rằng số dư sao (starBalance) của bé đã tăng lên khớp với phần thưởng của việc nhà
  it('Verify Kid Stars increased', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${kidToken}`)
      .expect(200);

    expect(response.body.starBalance).toBeGreaterThanOrEqual(10);
  });
});
