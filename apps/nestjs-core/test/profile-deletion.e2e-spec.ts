import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { cleanupOpenApiDoc } from 'nestjs-zod';
import request from 'supertest';
import { ChatController } from '../src/modules/chat/chat.controller';
import { ChatService } from '../src/modules/chat/chat.service';
import { ChatThreadGuard } from '../src/modules/chat/chat-thread.guard';
import { JwtAuthGuard } from '../src/modules/auth/strategies/jwt-auth.guard';
import { PrismaService } from '../src/shared/prisma/prisma.service';

describe('Profile deletion chat access over HTTP', () => {
  let app: INestApplication;
  const chat = {
    getMessages: jest.fn().mockResolvedValue({ messages: [] }),
    sendMessage: jest.fn(),
    markAsRead: jest.fn().mockResolvedValue({ success: true }),
    achievePromise: jest.fn(),
  };
  const prisma = {
    user: {
      findUnique: jest
        .fn()
        .mockResolvedValue({ id: 'kid', role: 'KID', familyId: 'family' }),
      findFirst: jest.fn().mockResolvedValue(null),
    },
    profileDeletion: {
      findFirst: jest.fn().mockResolvedValue({ id: 'deletion' }),
    },
  };
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [ChatController],
      providers: [
        ChatThreadGuard,
        { provide: ChatService, useValue: chat },
        { provide: PrismaService, useValue: prisma },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate(ctx) {
          ctx.switchToHttp().getRequest().user = { id: 'kid' };
          return true;
        },
      })
      .compile();
    app = module.createNestApplication();
    await app.init();
  });
  afterAll(() => app.close());
  it('preserves readable historical messages but blocks writes to a deleted peer', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/chat/threads/kid_removed/messages')
      .expect(200);
    await request(app.getHttpServer())
      .post('/api/v1/chat/threads/kid_removed/messages')
      .send({ content: 'blocked', type: 'TEXT' })
      .expect(403);
    expect(chat.sendMessage).not.toHaveBeenCalled();
    await request(app.getHttpServer())
      .put('/api/v1/chat/threads/kid_removed/read')
      .send({ messageId: 'old' })
      .expect(200);
  });
  it('denies foreign threads and parent-only actions', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/chat/threads/FAMILY_other/messages')
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/chat/threads/other_removed/messages')
      .expect(403);
    await request(app.getHttpServer())
      .put('/api/v1/chat/threads/FAMILY_family/promises/message/achieve')
      .expect(403);
    expect(chat.achievePromise).not.toHaveBeenCalled();
  });
  it('documents 403 without changing existing response schemas', () => {
    const doc = cleanupOpenApiDoc(
      SwaggerModule.createDocument(app, new DocumentBuilder().build()),
    );
    expect(
      doc.paths['/api/v1/chat/threads/{threadId}/messages'].get?.responses[
        '403'
      ],
    ).toBeDefined();
    expect(doc.components?.schemas?.ChatMessageResponseDto).toBeDefined();
  });
});
