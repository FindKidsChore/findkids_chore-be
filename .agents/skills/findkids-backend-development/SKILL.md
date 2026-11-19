---
name: findkids-backend-development
description: Implement, debug, review, or verify FindKids Chore backend work in the NestJS monorepo. Use for REST/Swagger contracts, Prisma/PostgreSQL migrations, Redis and Socket.IO concurrency, BullMQ jobs, LiveKit webhooks, Ledger transactions, authentication, authorization, uploads, gRPC AI integration, and Jest tests. Do not use for mobile-only UI changes.
---

# FindKids Backend Development

## Establish context

Read root `AGENTS.md`, then inspect the target module, DTO/schema, controller, service, tests, Prisma relations and module `context.md`. Code, migrations and tests override archived plans.

Check `git status` before editing and preserve unrelated changes. Do not create branches, modify `task.md`, commit, push or deploy unless requested.

## Implement through module boundaries

- Keep controllers focused on transport/auth metadata and services focused on business rules.
- Validate external input using the pattern already established by the target module.
- Keep Swagger metadata aligned with runtime behavior and Orval generation needs.
- Derive family/role scope from authenticated context; never authorize with an untrusted client `familyId` alone.
- Use the existing gRPC contract for NestJS-to-AI communication.

## Preserve data invariants

- Apply star changes and Ledger writes in one Prisma transaction.
- Use database uniqueness plus transactional/atomic logic for retryable operations.
- Make Socket.IO events, LiveKit webhooks, BullMQ jobs and call actions safe under duplicate/out-of-order delivery.
- Define status, retry, failure and client notification before moving work to a queue.
- Never log passwords, PINs, JWTs, provider tokens, room tokens or secret configuration.

## Database changes

Inspect current data and callers before editing `schema.prisma`. Create a new timestamped migration and never rewrite an applied migration. Explain forward compatibility and rollback/data-recovery implications. Add focused tests for relevant constraints and races.

## Mobile-facing contracts

Update validation/DTO, service, controller and Swagger together. Add tests and build the backend. When updated Swagger is available, regenerate the sibling Mobile Orval client; never hand-edit generated files.

## Verify

Start with the nearest Jest spec, then run relevant workspace checks:

```powershell
npm run build --workspace=apps/nestjs-core
npm run test --workspace=apps/nestjs-core -- --runInBand
npm run test:e2e --workspace=apps/nestjs-core
```

The lint script mutates files with `--fix`; inspect its diff. State which external dependencies were available and do not claim integration coverage when only mocks ran.

Update module documentation only for material architecture, contract or invariant changes.
