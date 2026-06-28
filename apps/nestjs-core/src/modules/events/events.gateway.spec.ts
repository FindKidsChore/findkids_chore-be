import { Test, TestingModule } from '@nestjs/testing';
import { EventsGateway } from './events.gateway';
import { Server } from 'socket.io';
import { JwtService } from '@nestjs/jwt';

describe('EventsGateway', () => {
  let gateway: EventsGateway;

  const mockServer = {
    to: jest.fn().mockReturnThis(),
    emit: jest.fn(),
  };

  const mockJwtService = {
    verify: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EventsGateway,
        { provide: JwtService, useValue: mockJwtService },
      ],
    }).compile();

    gateway = module.get<EventsGateway>(EventsGateway);
    gateway.server = mockServer as unknown as Server;
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('emitToFamily', () => {
    // Kịch bản 1: Gửi tín hiệu WebSocket tới tất cả các thành viên trong cùng một gia đình.
    // Kỳ vọng: Hàm server.to(familyId) được gọi để gom nhóm, và emit() gửi đúng payload.
    it('should emit event to specific family room', () => {
      const familyId = 'family-1';
      const eventName = 'new_chore';
      const payload = { id: 1, title: 'Clean room' };

      gateway.emitToFamily(familyId, eventName, payload);

      expect(mockServer.to).toHaveBeenCalledWith(familyId);
      expect(mockServer.emit).toHaveBeenCalledWith(eventName, payload);
    });
  });
});
