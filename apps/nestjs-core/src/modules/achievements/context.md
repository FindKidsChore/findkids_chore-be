# Achievements

Seven active codes are defined in `achievement.catalog.ts`; three postponed artworks do not participate in API totals or grants. No stars or level benefits are awarded.

`recordAchievement` runs in the source transaction after the kid wallet row has been locked/updated. Immutable contributions are unique per user/source key. Progress is aggregated from the audit, avoiding a second mutable counter that can drift. Grants are unique per user/code and include rule version/evidence. Chore completions and EARN entries use separate keys, so backfill and live awards reconcile without counting stars twice.

Submission snapshots (`submittedDeadline`, `submittedPeriod`) capture `retryDueDate ?? dueDate` and period at the accepted submission. Old submissions without snapshots do not qualify for on-time badges. Approval time is never substituted for submission time. Source deletion does not remove contribution evidence.

The GET collection and PATCH seen APIs derive scope from authenticated identity/family. Parent routes verify kid membership. Seen timestamps are set once. Historical legacy codes remain in the database but are excluded from the active collection.

The transactional outbox has separate socket/push lanes. Stable event and BullMQ job IDs support duplicate delivery; client refetches and server uniqueness make duplicates harmless. Push honors the existing awake window. Queued delivery is not proof that a device displayed a notification. Failed BullMQ jobs retain their normal retry/failure lifecycle. Socket reconnection/app foreground and unread API state recover missed events.

## Operations

1. Apply additive migration `20261216090000_achievements` before starting the new API/worker. Back up the database first in a managed rollout: the unique index consolidates duplicate old grants, keeping the earliest ID/time.
2. Generate Prisma client, build API/worker, export Swagger via `node scripts/export-achievements-openapi.cjs`. Mobile: `npm run generate:api:achievements`.
3. Inspect local historical replay with `node scripts/backfill-achievements.cjs`; `--apply` is intentionally restricted to local non-production databases. Replay is per kid/batched and repeat-safe; historical unlocks have in-app unread state but no push flood.
4. Historical Collector contributions require Inventory + committed SPEND linkage. Old inventory without durable transaction linkage is reported and skipped. Old on-time submissions without snapshots are also reported/skipped. Current wallet can prove Saver; incomplete history cannot prove an earlier maximum.

Rollback: stop the new module/source hooks and restore previous app version, retain the added tables/columns and grants. Do not drop audit data or rewrite an applied migration. Recover consolidated historical duplicates from the pre-rollout backup if required. No destructive rollback SQL is provided.

Verification: dedicated unit/HTTP tests plus `node --test apps/nestjs-core/test/achievements.postgres.integration.cjs`. The latter creates a uniquely named disposable local schema, tests the exact new migration/duplicate consolidation and concurrent real transactions, then removes only its own schema. It never resets public data.
