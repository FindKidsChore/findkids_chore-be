import { ConfigService } from '@nestjs/config';
import { of, throwError, NEVER } from 'rxjs';
import { AiService } from './ai.service';

describe('AI gRPC client', () => {
  const rpc = { analyzeImage: jest.fn() };
  let service: AiService;
  beforeEach(() => {
    jest.resetAllMocks();
    service = new AiService({ getService: () => rpc } as any,
      new ConfigService({ AI_REQUEST_TIMEOUT_MS: 20, AI_APPROVAL_THRESHOLD: .8 }));
    service.onModuleInit();
  });
  it('preserves normalized confidence and model metadata', async () => {
    rpc.analyzeImage.mockReturnValue(of({ isApproved: true, confidence: .9, message: 'AI_APPROVED',
      detectedLabel: 'bed_made', modelVersion: 'findkids-chore-v1' }));
    expect((await service.analyzeChoreImage('https://cdn.example/a', 'MAKE_BED')).confidence).toBe(.9);
  });
  it.each([90, -1, NaN])('fails closed for malformed confidence %s', async confidence => {
    rpc.analyzeImage.mockReturnValue(of({ isApproved: true, confidence }));
    expect((await service.analyzeChoreImage('https://cdn.example/a', 'MAKE_BED')).isApproved).toBe(false);
  });
  it('falls back when the service fails', async () => {
    rpc.analyzeImage.mockReturnValue(throwError(() => new Error('offline')));
    expect((await service.analyzeChoreImage('https://cdn.example/a', 'MAKE_BED')).message).toBe('AI_SERVICE_UNAVAILABLE');
  });
  it('bounds the wait when the service never responds', async () => {
    rpc.analyzeImage.mockReturnValue(NEVER);
    expect((await service.analyzeChoreImage('https://cdn.example/a', 'MAKE_BED')).isApproved).toBe(false);
  });
});
