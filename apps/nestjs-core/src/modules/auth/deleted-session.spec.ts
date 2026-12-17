import { AuthService } from './auth.service';

describe('Session issuance racing profile deletion', () => {
  function setup(current: unknown) {
    const service: any = Object.create(AuthService.prototype);
    service.prisma = {
      user: { findUnique: jest.fn().mockResolvedValue(current) },
    };
    service.redisService = {
      setEx: jest.fn(),
      del: jest.fn(),
      get: jest.fn().mockResolvedValue('{}'),
    };
    service.jwtService = {
      sign: jest.fn().mockReturnValue('fixture-token'),
      decode: () => ({ exp: Date.now() / 1000 + 10, sid: 'session' }),
    };
    service.generateDynamicRsaKeyPair = jest
      .fn()
      .mockResolvedValue({ privateKey: 'fixture', publicKey: 'fixture' });
    return service;
  }
  it('removes keys and refuses a token if deletion committed during RSA/Redis work', async () => {
    const service = setup(null);
    await expect(
      service.generateToken({ id: 'removed', role: 'KID', familyId: 'family' }),
    ).rejects.toThrow();
    expect(service.redisService.del).toHaveBeenCalledWith([
      expect.stringMatching(/^jwt:public_key:removed:/),
      expect.stringMatching(/^jwt:session_meta:removed:/),
    ]);
  });
  it('does not renew a removed subject or retain its replacement session keys', async () => {
    const service = setup(null);
    expect(
      await service.renewTokenIfNeeded('fixture-old', {
        id: 'removed',
        familyId: 'family',
      }),
    ).toBeNull();
    expect(service.redisService.del).toHaveBeenCalledWith([
      'jwt:public_key:removed:session',
      'jwt:session_meta:removed:session',
    ]);
  });
  it('keeps normal issuance for a still-current member', async () => {
    const service = setup({ familyId: 'family' });
    expect(
      await service.generateToken({
        id: 'current',
        role: 'KID',
        familyId: 'family',
      }),
    ).toEqual({ accessToken: 'fixture-token' });
    expect(service.redisService.del).not.toHaveBeenCalled();
  });
});
