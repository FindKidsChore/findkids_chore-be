# Demo family chat membership reconciliation

The 8 December call-token 403 was caused by absent DynamoDB memberships for a
direct thread between two active children in the demo family. Both PostgreSQL
profiles belonged to the same family; neither USER#/THREAD# edge existed.
CallController correctly refused token issuance before reaching LiveKit.

The original PostgreSQL-only fixture did not run the family-member chat listener.
That listener normally provisions the family-group membership. Direct membership
is otherwise created when the first direct message is sent; this fixture now
provisions each valid family pair so a demo call can start before a first message.
The authorization controller and its cross-family checks are unchanged.

## Production result

With explicit user approval, created **14 absent memberships**: 2 family-group
edges and 12 direct edges among the family's 4 existing members. The 2 original
memberships were retained. DynamoDB conditional transaction writes ensure no
existing edge, unread count or read receipt is overwritten. No chat message,
push notification, call signaling or actual access token was created.

The write attempt reported a failure after the DynamoDB transaction committed.
Before retrying anything, strongly consistent reads confirmed all 14 planned
edges existed with this campaign's marker. Separate verification then exercised
the deployed CallController using the actual Dynamoose model and PostgreSQL:
all 12 directed private-call checks and 4 family-group checks passed. A final
reconciliation returned `already-synchronized`, 16 existing memberships and zero
missing memberships. PostgreSQL, Ledger and pet data were not modified.

Recovery directory on EC2: `/opt/findkids-be/chat-20261208-NNapTj`.
The private `recovery.json` records only the intended new edges and has mode 600.
Check command: `ac70fa41-1977-496d-8c7a-a68436f58f89`.
Write command: `eea8b1b4-6548-4643-8560-14df31edbda4`.
Actual authorization verification: `acf6f398-7939-4400-adbd-bea1f4d68138`.
No-op verification: `25e19b8f-4787-45e3-89d9-58a66276e5de`.

## Running

Use the release's existing AWS/DynamoDB process configuration, never command-line
access keys. The script requires the parent's email, expected family ID and the
base fixture's recovery manifest. It verifies the real parent, all original demo
members and the original seed marker in PostgreSQL. Family chat metadata must
already exist. The narrow repair limit is 25 candidate edges.

```sh
npm run seed:family-demo-chat --workspace=apps/nestjs-core -- --email parent@example.test --family-id FAMILY_UUID --base-backup /private/base-recovery.json
npm run seed:family-demo-chat --workspace=apps/nestjs-core -- --email parent@example.test --family-id FAMILY_UUID --base-backup /private/base-recovery.json --apply --expected-fingerprint HASH_FROM_PREVIEW --backup-file /private/chat-recovery.json
npm run seed:family-demo-chat --workspace=apps/nestjs-core -- --email parent@example.test --family-id FAMILY_UUID --base-backup /private/base-recovery.json --verify
```

Default preview performs reads only. Apply holds PostgreSQL family/member locks,
writes a recovery manifest first and inserts missing DynamoDB edges atomically
with attribute-not-exists conditions. A race stops the transaction rather than
overwriting a user's new membership. PostgreSQL and DynamoDB cannot share one
atomic commit: after any error, preserve the manifest and check the actual edge
keys before deciding to retry. Missing-edge fingerprint validation also prevents
silent changes to the planned scope.

## Recovery and verification limits

Removal is deliberately a separate reviewed operation. Use only keys in this
campaign's manifest and verify its campaign marker, timestamps, unread/read state
and whether the thread has since been used. Do not delete active memberships or
messages to revert a fixture. Reconcile memberships referencing demo profiles
before removing those profiles from PostgreSQL; SQL cascades do not affect
DynamoDB. Keep memberships between retained real profiles when appropriate.

Four local/production-image tests passed for deterministic scoped edges, dry-run,
conditional inserts, preservation of existing read state, retry, and the existing
controller's 403 checks. SDK writes are mocked in these tests. Production reads
then verified actual memberships and all 16 authorization paths with token
generation stubbed. This does not assert a real authenticated HTTP request or
two-device LiveKit audio/video coverage. Retry from the Mobile app for that check.

No migration, API contract change, client regeneration or service restart is
needed. This companion repairs the demo data; it does not change global
first-call provisioning for unrelated families.
