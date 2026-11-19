# FindKids Chore Backend — Agent Guide

## Repository scope

This backend monorepo contains the main NestJS 11 API in `apps/nestjs-core`, with Prisma/PostgreSQL, Redis, Socket.IO, BullMQ, MongoDB/Mongoose, DynamoDB/Dynamoose, LiveKit webhooks, Swagger and gRPC AI integration.

For implementation work, use `.agents/skills/findkids-backend-development/SKILL.md`.

## Source of truth

- Runtime code, Prisma schema, migrations, package manifests and tests take precedence over archived plans.
- Inspect the actual module before deciding whether a DTO uses a shared Zod schema or a local class.
- Public REST contracts must remain Swagger-compatible because Mobile uses Orval.
- Do not extend or reintroduce the removed level system, Family Feed/Locket or Parent Threads.

## Working rules

- Preserve unrelated user changes in the dirty worktree.
- Do not create branches, commit, push, rewrite history or modify `task.md` unless requested.
- Do not run destructive migrations or production deployment commands.
- Never expose `.env`, private keys, Firebase credentials, JWTs, LiveKit secrets or user data.
- Use `apply_patch` for manual file edits.

## Architecture and data invariants

- NestJS REST is the public gateway; internal AI communication uses the existing gRPC contract.
- Resolve family/role scope from authenticated server context, not trusted client identifiers.
- Star balance changes must be transactional, retry-safe where necessary, and recorded in Ledger.
- Call actions, webhook reconciliation and Redis locks must tolerate duplicate/out-of-order events.
- Do not move work to BullMQ without defining status, retry, idempotency and client notification behavior.
- Validate uploads by authorization, size and content expectations.
- Never store PINs/passwords in plaintext or log sensitive request bodies.

## Database changes

- Inspect relationships and callers before changing `schema.prisma`.
- Add a timestamped migration; do not rewrite an applied migration.
- State forward and rollback/data-recovery implications.
- Test uniqueness and concurrency at the database boundary where relevant.

## Contract changes

For a Mobile-facing API, update validation/DTO, service, controller, Swagger and tests together. Build the backend, then regenerate the Mobile Orval client when updated Swagger is available. Never hand-edit generated client files.

## Verification

```powershell
npm run build --workspace=apps/nestjs-core
npm run test --workspace=apps/nestjs-core -- --runInBand
npm run test:e2e --workspace=apps/nestjs-core
```

The configured lint script uses `--fix`; inspect the diff after running it. Do not claim Redis, database, Firebase, gRPC or LiveKit integration coverage unless those dependencies were available and the test ran.

## Documentation map

- Architecture: `docs/02-Kien_Truc_He_Thong/`
- Feature design: `docs/03-Thiet_Ke_Tinh_Nang/`
- Deep dives: `docs/04-Bao_Cao_Chuyen_Sau/`
- Module context: `apps/nestjs-core/src/modules/*/context.md`
