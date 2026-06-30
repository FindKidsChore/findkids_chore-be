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

  // Kiểm tra chức năng đăng nhập/đăng ký của phụ huynh qua Google (Social Login)
  // Nếu email chưa tồn tại, hệ thống tự động tạo User mới và tạo luôn một Family (Gia đình) gắn với User này.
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

  // Kiểm tra chức năng tạo mã mời (Invite Code) dành cho trẻ em
  // Phụ huynh cung cấp tên của con, hệ thống sẽ tạo trước một User (Role: KID) và trả về mã 6 số
  // Mã này có thời hạn (thường là 24h) để trẻ em dùng đăng nhập vào đúng gia đình.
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

  // Kiểm tra chức năng đăng nhập của trẻ em (Kid Join)
  // Bé nhập mã 6 số được bố mẹ cung cấp. Hệ thống xác thực mã và trả về Access Token
  // cho phép bé thao tác dưới danh nghĩa thành viên của gia đình.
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

  // Kiểm tra chức năng lấy thông tin gia đình
  // Đảm bảo rằng tài khoản của Parent có thể lấy danh sách các thành viên trong nhà,
  // bao gồm chính Parent và các Kid đã được tạo/tham gia thành công.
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
