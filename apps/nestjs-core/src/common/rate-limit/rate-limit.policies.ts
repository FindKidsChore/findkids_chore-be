export type RateLimitScope = 'ip' | 'email' | 'user' | 'family';

export interface RateLimitBucket {
  scope: RateLimitScope;
  limit: number;
  seconds: number;
}

export const RATE_LIMIT_POLICIES = {
  login: [
    { scope: 'ip', limit: 30, seconds: 60 },
    { scope: 'email', limit: 5, seconds: 60 },
    { scope: 'email', limit: 20, seconds: 900 },
  ],
  register: [{ scope: 'ip', limit: 5, seconds: 60 }],
  socialLogin: [{ scope: 'ip', limit: 20, seconds: 60 }],
  join: [
    { scope: 'ip', limit: 5, seconds: 60 },
    { scope: 'ip', limit: 30, seconds: 3600 },
  ],
  otpRequest: [{ scope: 'ip', limit: 20, seconds: 60 }],
  // Enforced in AuthService.sendOtp, including login and registration callers.
  otpDelivery: [
    { scope: 'email', limit: 3, seconds: 60 },
    { scope: 'email', limit: 10, seconds: 3600 },
  ],
  otpVerify: [
    { scope: 'ip', limit: 30, seconds: 60 },
    { scope: 'email', limit: 5, seconds: 300 },
  ],
  pinVerify: [{ scope: 'user', limit: 5, seconds: 300 }],
  pinSet: [{ scope: 'user', limit: 5, seconds: 300 }],
  invite: [{ scope: 'user', limit: 10, seconds: 60 }],
  linkSocial: [{ scope: 'user', limit: 10, seconds: 60 }],
  upload: [
    { scope: 'user', limit: 20, seconds: 60 },
    { scope: 'family', limit: 60, seconds: 60 },
  ],
  choreSubmit: [
    { scope: 'user', limit: 10, seconds: 60 },
    { scope: 'family', limit: 60, seconds: 60 },
  ],
  callToken: [
    { scope: 'user', limit: 15, seconds: 60 },
    { scope: 'family', limit: 60, seconds: 60 },
  ],
  ledgerWrite: [
    { scope: 'user', limit: 20, seconds: 60 },
    { scope: 'family', limit: 60, seconds: 60 },
  ],
  ledgerReset: [{ scope: 'family', limit: 3, seconds: 60 }],
  rewardBuy: [
    { scope: 'user', limit: 10, seconds: 60 },
    { scope: 'family', limit: 30, seconds: 60 },
  ],
} as const satisfies Record<string, readonly RateLimitBucket[]>;

export type RateLimitPolicy = keyof typeof RATE_LIMIT_POLICIES;
