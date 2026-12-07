# Family demonstration — 8 December 2026

## Execution record

Applied on 7 December 2026 at 23:44 Asia/Ho_Chi_Minh through SSM command
`baa9f485-a052-4ab5-998f-67a7f77395fe`. The full PostgreSQL backup was checked
before applying. All eight seed tests, including the real isolated PostgreSQL
transaction/concurrency/rollback test and compiled statistics services, passed.
The second production apply returned `already-applied` without adding stars.

| Profile        | Added historical occurrences | Added approvals | Added stars | Verified 30-day completed/total |
| -------------- | ---------------------------: | --------------: | ----------: | ------------------------------: |
| Existing child |                           88 |              76 |          92 |                           78/90 |
| Minh Anh       |                           90 |              72 |          92 |                           72/90 |
| Bảo An         |                           75 |              54 |          54 |                           54/75 |

Also added nine pending occurrences for 8 December and 27 schedule definitions.
The 202 new Ledger entries reconcile with all newly approved occurrences. The
verified balances immediately after applying were 93, 92 and 54 respectively;
later app activity may change them. Reports had data on all seven weekdays.

Backend build and 216 unit tests passed locally (five existing tests skipped).
The full local E2E run did not pass: environment validation rejects NODE_ENV=test,
and service-dependent suites were unavailable/skipped. This does not substitute
for Firebase, Redis, gRPC, LiveKit or full HTTP integration coverage.

## Fixture behavior

This additive fixture creates two synthetic child profiles (Minh Anh, born
2017-05-18, and Bảo An, born 2020-09-12) in an existing parent's family. It fills
30 days, 8 November–7 December, for those children and the family's one existing
child. Existing profiles, chores, Ledger entries, credentials and settings are
preserved. The existing child's daily assignments reduce the added volume.

With no pre-existing occurrences the targets are 90/78, 90/72 and 75/54
assigned/approved occurrences. Each child also receives three pending tasks for
8 December. Titles, icons, identifiers, AI labels and suggested stars come from
the existing TaskTemplate catalog; missing required templates stop the script.

Schedule definitions are dated 31 October so the December dashboard's comparisons
of November and December contain occurrences rather than extra definition rows.
All dates without a seeded occurrence are excluded. Schedules end on 8 December;
the worker cannot continue adding work indefinitely. Historical reviews represent
parent confirmation without photo proof, AI results or fabricated submissions.
They do not award pet streak days. Profiles are backdated for synthetic history.

## Running

Use the installed Prisma client matching the deployed schema. Supply DATABASE_URL
through the existing process environment; never put it on a command line or log
it. Do not use the general `prisma db seed` for this operation.

```sh
npm run seed:family-demo --workspace=apps/nestjs-core -- --email parent@example.test
```

The default is a read-only PostgreSQL transaction and prints counts plus a family
identifier, without names or credentials. After checking the family identifier
and taking a full database backup, apply with an unused recovery-file path:

```sh
npm run seed:family-demo --workspace=apps/nestjs-core -- --email parent@example.test --family-id FAMILY_UUID --apply --backup-file /private/family-demo/recovery.json
node apps/nestjs-core/prisma/verify-family-demo.cjs /private/family-demo/recovery.json
```

The fixture, Ledger, balance increments and ChoreAssignmentBatch marker commit
together in a serializable transaction under family/user locks. A second apply
returns `already-applied`; deterministic IDs also fail closed on collisions.
Serialization failures are safe to retry with a new recovery path. The recovery
manifest is created exclusively before database writes. Preserve it even if the
client loses the commit acknowledgement. Do not delete the marker manually.

Standalone seeding does not send notifications or historical chat messages and
does not bootstrap Firebase, Redis or AI. Family chat membership is separate from
PostgreSQL. Run the companion in `seed-family-demo-chat.md` after creating demo
profiles, before using private/group chat or calls. It provisions only absent
family and direct memberships without sending messages or overwriting read state.

## Recovery

The companion streak backfill was applied on 8 December. Undo that campaign
using `seed-family-demo-streak.md` before undoing this base fixture; otherwise
the base script correctly refuses to delete profiles with additional pet data.

```sh
npm run seed:family-demo --workspace=apps/nestjs-core -- --email parent@example.test --family-id FAMILY_UUID --rollback --backup-file /private/family-demo/recovery.json
# Apply only after inspecting that read-only rollback preview:
npm run seed:family-demo --workspace=apps/nestjs-core -- --email parent@example.test --family-id FAMILY_UUID --rollback --apply --backup-file /private/family-demo/recovery.json
```

Rollback removes only IDs recorded by this campaign and subtracts only its star
increments from the original child. It never restores an old balance over newer
earnings. It refuses automatic removal if demo chores changed, profiles were used,
extra records depend on them, or the remaining balance cannot cover the reversal.
Snapshots created by the archive trigger during removal are cleaned up by those
same IDs. Once people interact with demo data, reconcile manually or recover to a
separate database from the full backup; do not restore production wholesale over
new activity. No migration or application rollback is required.

## Verification

```sh
npm run test:family-demo --workspace=apps/nestjs-core
```

Unit checks run without services. The PostgreSQL test is skipped unless
FAMILY_DEMO_TEST_DATABASE_URL points to a loopback host and the isolated
`family_demo_fixture` schema. The fixture database must be disposable: its tests
temporarily add an INSERT-rejection trigger to exercise atomic failure. Never
point this test at production or a shared database. It tests concurrent retries,
Ledger reconciliation, current compiled analytics services, preservation of old
data, refused rollback after edits and recovery preserving later earnings.

`scripts/family-demo-remote.sh` runs that suite in a separate temporary database
on EC2 using the existing release image/client, verifies a full pg_dump backup,
previews the exact target family, applies, retries and verifies statistics. The
script restarts no services and changes no production schema. It preserves the
database dump and recovery manifest under its private staging directory on EC2.
`scripts/prepare-family-demo-ssm.cjs` packages the reviewed sources as SSM
parameters under ignored `outputs/`; no credential is included in the payload.

SSM payload builders require the parent email and expected family UUID as
operator arguments; neither target is hard-coded in source control:

```sh
node scripts/prepare-family-demo-ssm.cjs parent@example.test FAMILY_UUID
node scripts/prepare-family-demo-streak-ssm.cjs parent@example.test FAMILY_UUID
node scripts/prepare-family-demo-chat-ssm.cjs parent@example.test FAMILY_UUID
```

The staging scripts likewise take those arguments: `family-demo-remote.sh
RUN_DIRECTORY EMAIL FAMILY_UUID` and `family-demo-streak-remote.sh RUN_DIRECTORY
MODE EMAIL FAMILY_UUID`. A generated chat staging script takes `RUN_DIRECTORY
MODE EMAIL FAMILY_UUID`. Payload generation is local and does not send an SSM
command or run a production seed.
