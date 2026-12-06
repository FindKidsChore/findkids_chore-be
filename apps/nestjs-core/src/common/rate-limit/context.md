# API rate limits

`RateLimitModule` registers an HTTP interceptor. Only methods marked with
`@RateLimited` are checked; JWT and role guards run first. Ordinary read endpoints,
logout, LiveKit webhooks and Socket.IO events retain their existing behavior;
the call-token GET endpoint is explicitly limited.

Tài liệu vận hành: [Rate limit API — Cloudflare và Backend](../../../../../docs/05-Trien_Khai_Van_Hanh/11-RATE_LIMIT_API.md).

Redis sorted sets and one Lua script implement atomic rolling windows shared
by every API instance. A rejected request does not consume any other bucket or
extend the wait. Keys hash identities and expire automatically; passwords,
PINs, tokens and raw emails are never included in keys.

Limits are defined in `rate-limit.policies.ts`:

| Action                            | Per identity                         | Additional limit                         |
| --------------------------------- | ------------------------------------ | ---------------------------------------- |
| Login                             | 5/minute and 20/15 minutes per email | 30/minute per IP                         |
| Register                          | 5/minute per IP                      |                                          |
| Social login                      | 20/minute per IP                     |                                          |
| Join by invite code               | 5/minute per IP                      | 30/hour per IP                           |
| Request OTP                       | 20/minute per IP                     | Delivery: 3/minute and 10/hour per email |
| Verify OTP                        | 5/5 minutes per email                | 30/minute per IP                         |
| Verify/set PIN                    | 5/5 minutes per authenticated user   | Separate budgets                         |
| Create invitation/link social     | 10/minute per authenticated user     | Separate budgets                         |
| Presigned upload URL              | 20/minute per user                   | 60/minute per family                     |
| Submit chore, including AI review | 10/minute per user                   | 60/minute per family                     |
| Call token                        | 15/minute per user                   | 60/minute per family                     |
| Manual/transfer ledger writes     | Shared 20/minute per user            | Shared 60/minute per family              |
| Reset balance                     | 3/minute per family                  |                                          |
| Buy reward                        | 10/minute per user                   | 30/minute per family                     |

OTP delivery limits are enforced inside `AuthService.sendOtp`, including calls
from registration and unverified login. Email identities are trimmed and
lowercased for counting only; authentication matching is unchanged. Failed
requests count too. Authenticated user/family IDs come from verified JWT
context, never request body IDs.

HTTP 429 and storage-unavailable 503 include `Retry-After` and
`retryAfterSeconds`; Swagger declares both responses. Redis failures refuse
protected actions, with a separate connection and 1500 ms command timeout so
session/queue client configuration is unchanged. Do not automatically retry
mutations on the client.

`RATE_LIMIT_TRUSTED_PROXY_CIDRS` defaults to empty: forwarded IP headers are
ignored. Production Compose trusts the Docker bridge range `172.16.0.0/12`
for `CF-Connecting-IP` only, with the origin unpublished behind Cloudflare
Tunnel. Override this CIDR if the private network differs. Do not expose Core
ports publicly with that trust setting; an allowed proxy peer must itself be
trusted. `X-Forwarded-For` is never accepted as identity.

No database migration is required. Rolling back the code leaves only expiring
Redis keys. CI provides a dedicated Redis fixture; locally, opt into the real
Redis tests using `RATE_LIMIT_TEST_REDIS_URL` pointing to an isolated localhost
Redis. The tests delete only keys under a unique fixture prefix, never flush a
database.

After building Core, `node apps/nestjs-core/scripts/export-rate-limit-openapi.cjs`
exports the current REST Swagger contract to `outputs/rate-limit.openapi.json`
without opening external dependencies and checks all 17 protected operations.
Mobile uses `orval.rate-limit.config.js` for the affected shared clients and the
existing chore contract/export command for its separate client. Generated API
files must not be edited manually.
