import { Test, TestingModule } from '@nestjs/testing';
import { AiService } from './ai.service';
import { of, throwError } from 'rxjs';

describe('AiService', () => {
  let service: AiService;

  const mockGrpcClient = {
    analyzeImage: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AiService,
        {
          provide: 'AI_PACKAGE',
          useValue: {
            getService: () => mockGrpcClient,
          },
        },
      ],
    }).compile();

    service = module.get<AiService>(AiService);
    // Force onModuleInit to hook up the mock client
    service.onModuleInit();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('analyzeChoreImage', () => {
    // Kịch bản 1: AI (gRPC) trả về kết quả phân tích thành công
    // Kỳ vọng: Hàm phân tích parse được JSON, trả về object chứa isApproved và confidence.
    it('should successfully analyze base64 image and parse JSON', async () => {
      const mockGrpcResponse = {
        isApproved: true,
        confidence: 90,
        message: 'Good job',
      };

      mockGrpcClient.analyzeImage.mockReturnValue(of(mockGrpcResponse));

      const result = await service.analyzeChoreImage(
        'data:image/jpeg;base64,mockdata',
        'Clean room',
      );

      expect(mockGrpcClient.analyzeImage).toHaveBeenCalledWith({
        imageUrl: 'data:image/jpeg;base64,mockdata',
        choreType: 'Clean room',
      });
      expect(result.isApproved).toBe(true);
      expect(result.confidence).toBe(90);
    });

    // Kịch bản 2: Khi server gRPC AI bị sập hoặc gặp lỗi mạng (throwError).
    // Kỳ vọng: Hệ thống không bị crash mà sẽ trả về một kết quả mặc định (Fallback).
    // Kết quả Fallback luôn từ chối (isApproved: false) và yêu cầu duyệt thủ công.
    it('should return fallback response if gRPC call fails', async () => {
      mockGrpcClient.analyzeImage.mockReturnValue(
        throwError(() => new Error('gRPC error')),
      );

      const result = await service.analyzeChoreImage(
        'data:image/png;base64,mockdata',
        'Clean room',
      );
      expect(result.isApproved).toBe(false);
      expect(result.message).toContain('unavailable');
    });
  });
});
