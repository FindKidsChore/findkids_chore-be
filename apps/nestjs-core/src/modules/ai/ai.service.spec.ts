import { Test, TestingModule } from '@nestjs/testing';
import { AiService } from './ai.service';
import { HttpException } from '@nestjs/common';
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
