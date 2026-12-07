# Demo pet streak backfill — 8 December 2026

This companion to `seed-family-demo.cjs` reconstructs submission days only for
approved demo tasks whose exact original EARN entries appear in the base seed's
recovery manifest. Dates come from those immutable Ledger timestamps in the
family time zone. Other tasks, including pending tasks for 8 December, are left
as they are. Real streak days and existing non-null submission metadata survive.

The script replays the deployed `recordPetTask` writer in chronological order.
It preserves the pet's name, restores, existing lost state, higher records and
more recent real activity. Seed execution time is never used as an activity
time. An existing or projected LOST state stops apply for a separate review.
No stars are awarded and no notifications or chat messages are sent.

## Execution record

Applied at approximately **00:56 on 8 December 2026, Asia/Ho_Chi_Minh**.

| Child          |                         Days added | Current/best streak | State at verification |
| -------------- | ---------------------------------: | ------------------: | --------------------- |
| Existing child |        29, preserving one real day |               30/30 | ACTIVE                |
| Minh Anh       |                                 30 |               30/30 | ACTIVE                |
| Bảo An         | 29, preserving the 12 November gap |               25/25 | ACTIVE                |

Filled `petSubmittedDay` for 202 approved demo tasks and added 88 unique days.
The baseline digest confirmed 3 children, 294 chores and 205 Ledger entries
were unchanged, including balances, statuses, due dates and update timestamps.
The second apply returned `already-applied`. Statistics remained 78/90, 72/90
and 54/75 completed tasks for 8 November–7 December.

SSM check command: `e4ce47c9-6293-4d48-82d1-5677c365c736`.
SSM apply/verification command: `b285e4bc-364d-4cef-969c-0b76194ced73`.
Private EC2 recovery directory: `/opt/findkids-be/streak-20261208-nzU7pF`.
It contains the verified `before-streak.dump`, `preview.json`, recovery manifest
and reviewed scripts. The full backup and recovery manifest remain on EC2;
neither contents nor credentials are printed in receipts.

Minh Anh and Bảo An last submitted at 08:15 on 7 December in the simulated
history. Their pets therefore freeze at **08:15 on 8 December** unless a new
submission arrives. The existing child's activity clock reaches 24 hours at
20:15 on 8 December. These times are retained deliberately. Submitting and
approving today's first task extends the current streak to 31, 31 or 26 days
respectively, provided no task for that local day has already been credited.
Direct parent confirmation of an unsubmitted task does not supply a submission
day by itself; use the child's normal submission flow for the demonstration.

## Preview, apply and verify

Use the matching compiled application (`FAMILY_DEMO_CORE_DIST` may point to an
absolute `dist/src` directory) and the existing DATABASE_URL process environment.
Never pass a database password or URL through command arguments.

```sh
node prisma/seed-family-demo-streak.cjs --email parent@example.test --family-id FAMILY_UUID --base-backup /private/base-recovery.json
node prisma/seed-family-demo-streak.cjs --email parent@example.test --family-id FAMILY_UUID --base-backup /private/base-recovery.json --apply --expected-fingerprint HASH_FROM_PREVIEW --backup-file /private/streak-recovery.json
node prisma/seed-family-demo-streak.cjs --email parent@example.test --family-id FAMILY_UUID --base-backup /private/base-recovery.json --verify --backup-file /private/streak-recovery.json
```

Dry-run is a read-only transaction. Apply requires its exact fingerprint so
intervening changes fail closed. Scope is derived from the parent's database
record and checked against both the original seed marker and recovery manifest.
Locks follow chores, users and pets inside one serializable transaction. A
separate ChoreAssignmentBatch marker makes retry a no-op. Recovery is written
exclusively before changes and copied to the EC2 host after commit. Preserve
that file even if the caller loses a commit acknowledgement.

The production verification calls the same PetStreakService that serves the
public GET API and the existing ChildStatisticsService. It does not mint a JWT,
impersonate a user over HTTP or claim a device UI check.

## Undo

Preview rollback with the same email/family/base manifest plus `--rollback
--backup-file /private/streak-recovery.json`. Add `--apply` only when proceeding
with the reviewed reversal. Rollback removes only inserted days, restores the
previous pet fields and restores patched submission metadata without changing
chore timestamps. It refuses if tasks, Ledger, balances, pet activity, name or
restore data changed after seeding. New real activity must be reconciled instead
of overwritten. Undo this streak campaign **before** undoing the base demo seed.

No production schema migration or application deployment is required.

## Checks

```sh
npm run test:family-demo-streak --workspace=apps/nestjs-core
```

The five pure checks run locally after the Core build. The PostgreSQL scenario
requires FAMILY_DEMO_STREAK_TEST_DATABASE_URL on a loopback host with schema
`family_demo_streak_fixture` in a disposable database. It installs a temporary
rejection trigger to test atomic failure: never run it on a shared/production
database. On EC2 the remote check script creates a separate temporary database,
uses the release image/client/domain writer, runs all six checks, and removes
only that temporary database.

The integration scenario covers retry/concurrency, metadata/timestamp and star
invariants, preservation of real pet data, rollback and refused rollback after a
new day-eight completion. It also exercises the real GET controller over local
HTTP with fixture-only authentication; this is not production JWT integration.
All six passed on real PostgreSQL; the existing 15 pet-streak unit tests and Core
build also passed. Mobile profile switching and visual rendering require a
device check and were not performed by this seed.
