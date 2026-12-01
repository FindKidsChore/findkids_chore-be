import { ConfigService } from '@nestjs/config';
import { of, throwError, NEVER } from 'rxjs';
import { AiService } from './ai.service';

describe('AI gRPC client', () => {
  const rpc = { analyzeImage: jest.fn() };
  let service: AiService;
  beforeEach(() => {
    jest.resetAllMocks();
    service = new AiService(
      { getService: () => rpc } as any,
      new ConfigService({
        AI_REQUEST_TIMEOUT_MS: 20,
        AI_APPROVAL_THRESHOLD: 0.8,
      }),
    );
    service.onModuleInit();
  });
  it('preserves normalized confidence and model metadata', async () => {
    rpc.analyzeImage.mockReturnValue(
      of({
        isApproved: true,
        confidence: 0.9,
        message: 'AI_APPROVED',
        detectedLabel: 'bed_made',
        modelVersion: 'findkids-chore-v1',
      }),
    );
    expect(
      (await service.analyzeChoreImage('https://cdn.example/a', 'MAKE_BED'))
        .confidence,
    ).toBe(0.9);
  });
  it.each([90, -1, NaN])(
    'fails closed for malformed confidence %s',
    async (confidence) => {
      rpc.analyzeImage.mockReturnValue(of({ isApproved: true, confidence }));
      expect(
        (await service.analyzeChoreImage('https://cdn.example/a', 'MAKE_BED'))
          .isApproved,
      ).toBe(false);
    },
  );
  it.each(['CLEAN_ROOM', 'FEED_PET', 'FOLD_CLOTHES', 'TAKE_OUT_TRASH'])(
    'never calls AI for paused type %s even if configured',
    async (type) => {
      service = new AiService(
        { getService: () => rpc } as any,
        new ConfigService({ TWO_TIER_CHORE_TYPES: 'CLEAN_ROOM,FEED_PET' }),
      );
      service.onModuleInit();
      expect(service.isTwoTierTypeEnabled(type)).toBe(false);
      expect(
        (await service.analyzeChoreImage('https://cdn.example/a', type))
          .message,
      ).toBe('UNSUPPORTED_CHORE_TYPE');
      expect(rpc.analyzeImage).not.toHaveBeenCalled();
    },
  );
  it.each(['MAKE_BED', 'CLEAN_DESK', 'WASH_DISHES'])(
    'enables %s in the default allowlist',
    (type) => {
      expect(service.isTwoTierTypeEnabled(type)).toBe(true);
    },
  );
  it('falls back when the service fails', async () => {
    rpc.analyzeImage.mockReturnValue(throwError(() => new Error('offline')));
    expect(
      (await service.analyzeChoreImage('https://cdn.example/a', 'MAKE_BED'))
        .message,
    ).toBe('AI_SERVICE_UNAVAILABLE');
  });
  it('bounds the wait when the service never responds', async () => {
    rpc.analyzeImage.mockReturnValue(NEVER);
    expect(
      (await service.analyzeChoreImage('https://cdn.example/a', 'MAKE_BED'))
        .isApproved,
    ).toBe(false);
  });
  it('opens after three transport failures and probes again after cooldown', async () => {
    const clock = jest.spyOn(Date, 'now');
    try {
      clock.mockReturnValue(1000);
      rpc.analyzeImage.mockReturnValue(throwError(() => new Error('offline')));
      const call = () =>
        service.analyzeChoreImage('https://cdn.example/a', 'MAKE_BED');
      await call();
      await call();
      await call();
      await call();
      expect(rpc.analyzeImage).toHaveBeenCalledTimes(3);
      clock.mockReturnValue(16001);
      rpc.analyzeImage.mockReturnValue(
        of({ confidence: 0.9, message: 'AI_APPROVED', isApproved: true }),
      );
      await Promise.all([call(), call()]);
      expect(rpc.analyzeImage).toHaveBeenCalledTimes(4);
      expect((await call()).isApproved).toBe(true);
    } finally {
      clock.mockRestore();
    }
  });
});
