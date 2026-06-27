# WORKFLOW: QUY TRÌNH VIẾT TEST CHO NESTJS (UNIT TEST CONTROLLER/SERVICE)

Khi có yêu cầu viết Unit Test cho một tính năng trong NestJS, AI phải thực hiện đúng quy trình giả lập (Mocking) để tránh việc chọc vào Database thật.

## Bước 1: Khởi tạo Testing Module

Sử dụng `Test.createTestingModule` của `@nestjs/testing` để tạo một môi trường biệt lập (sandbox) cho Controller/Service cần test.

## Bước 2: Kỹ Thuật Mock Database (Dependency Injection)

**TUYỆT ĐỐI KHÔNG** khởi tạo kết nối Prisma hoặc Mongoose thực tế trong Unit Test.

- **Đối với Prisma:**
  Sử dụng `jest-mock-extended` hoặc tự tạo Provider để mock `PrismaService`.
  ```typescript
  {
    provide: PrismaService,
    useValue: {
      chore: {
        findUnique: jest.fn().mockResolvedValue(mockChoreData),
        update: jest.fn(),
      },
      ledger: { ... }
    }
  }
  ```
- **Đối với Mongoose:**
  Dùng `@nestjs/mongoose` function `getModelToken` để tiêm (inject) model giả.
  ```typescript
  {
    provide: getModelToken(Chat.name),
    useValue: {
      find: jest.fn(),
      save: jest.fn(),
    }
  }
  ```

## Bước 3: Viết Logic Test (Arrange - Act - Assert)

- **Arrange:** Chuẩn bị các biến `MockData` (Ví dụ: `const mockUser = { id: 1, role: 'kid', star_balance: 10 }`).
- **Act:** Gọi hàm trong Service hoặc Controller.
- **Assert:** Dùng `expect(result).toEqual(...)` để so sánh kết quả. Quan trọng nhất là phải dùng `expect(prisma.chore.update).toHaveBeenCalledWith(...)` để đảm bảo hệ thống đã truyền đúng tham số vào Database.
