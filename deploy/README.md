# GitHub Actions → Docker Hub → EC2

`backend.yml` tests Core and Worker against the existing CI checks, builds three
Linux amd64 images on GitHub's runner, tests the AI image, and pushes to Docker Hub:

- `votrieuan/findkids-chore-be:nestjs-core-<commit SHA>`
- `votrieuan/findkids-chore-be:nestjs-worker-<commit SHA>`
- `votrieuan/findkids-chore-be:fastapi-ai-<commit SHA>`

EC2 pulls these images and runs Docker Compose. The existing AWS OIDC role,
S3 release bundle, and SSM Run Command remain the deployment transport. Application
images no longer use ECR. SSH keys and an inbound SSH rule are not required.

## 1. Docker Hub

Use the private repository `votrieuan/findkids-chore-be`. Separate tags let all
three application images share the account's one private repository allowance.
Configure immutable commit tags if available.
Keep images for previous releases when cleaning up Docker Hub.

Create a Docker Hub personal access token with Read & Write for GitHub publishing.
Create a separate Read-only token for EC2 pulls. Never paste tokens into chat,
commit them, or include them in SSM command text.

## 2. GitHub environment `production`

In Settings → Environments → production, configure:

| Type     | Name                  | Value                                              |
| -------- | --------------------- | -------------------------------------------------- |
| Variable | `DOCKERHUB_USERNAME`  | `votrieuan` (also the workflow default)            |
| Secret   | `DOCKERHUB_TOKEN`     | Docker Hub Read & Write token                      |
| Variable | `AWS_REGION`          | `ap-southeast-1`                                   |
| Variable | `EC2_INSTANCE_ID`     | `i-089364e34f36b046d`                              |
| Variable | `AWS_DEPLOY_ROLE_ARN` | Existing CloudFormation `DeployRoleArn` output     |
| Variable | `AWS_RELEASE_BUCKET`  | Existing CloudFormation `ReleaseBucketName` output |

Restrict the environment's deployment branches to `main`. The AWS OIDC trust
identifies this repository's `production` environment.
The trust policy uses immutable organization/repository IDs in its OIDC subject;
the workflow prints only this subject for troubleshooting, never the token.

After the first manual release succeeds, set the **repository** Actions variable
`AUTO_DEPLOY_ENABLED=true` (not an environment variable). Each push to `main` then runs tests, builds and
publishes images, and deploys. Pull requests and pushes to `develop` only run CI.
Manual runs on `main` deploy only when the `deploy` input is selected.

## 3. AWS and application configuration

Update the **existing** `finkids-production-release` CloudFormation stack using
`deploy/aws-production.yml`, the same EC2 instance and role parameters, and
`CreateGitHubOidcProvider=yes` if the provider was created by this stack. This update
preserves the existing ECR repositories, removes unused ECR permissions, and permits
the EC2 role to read the two Docker Hub parameters below. Review the change set
before applying it; do not create a second stack with the same ECR repository names.

Create these Parameter Store values in `ap-southeast-1`. Use **SecureString**
with the default `aws/ssm` key (a custom KMS key needs an additional decrypt grant):

| Parameter                                   | Content                        |
| ------------------------------------------- | ------------------------------ |
| `/findkids/production/compose-env`          | Production Compose dotenv text |
| `/findkids/production/core-env`             | Production Core dotenv text    |
| `/findkids/production/worker-env`           | Production Worker dotenv text  |
| `/findkids/production/ai-env`               | Production AI dotenv text      |
| `/findkids/production/dockerhub-username`   | `votrieuan`                    |
| `/findkids/production/dockerhub-pull-token` | Docker Hub Read-only token     |

The Compose configuration must include `DB_USER`, `DB_PASSWORD`, `DB_NAME`,
`AI_API_KEY`, `ALLOWED_IMAGE_HOSTS`, and `CLOUDFLARE_TUNNEL_TOKEN`. Compose's
explicit environment entries override service dotenv files, so place AI settings
used by `docker-compose.yml` in `compose-env` too. Use a URL-safe database password
or set `COMPOSE_DATABASE_URL` with its password URL-encoded. First-time initialization
checks that both applications target the Compose PostgreSQL service with matching
credentials, database name and the `public` schema before creating any tables.

Use `redis:6379`, `postgres:5432`, and `fastapi-ai:50051` for container-to-container
connections. The deploy script enables the `tunnel` profile. The existing Cloudflare
route `api.finkidschore.site` → `http://nestjs-core:3000` matches this Docker network.
The token must belong to that tunnel. Production Compose publishes no host ports
by default. Optional PostgreSQL administration access is described below.

The script loads application dotenv files into `/opt/findkids-be` only if absent.
Updating Parameter Store alone does **not** refresh existing local dotenv files;
rotate those files deliberately through a separate administrative procedure.
Docker Hub pull credentials are fetched fresh on every deployment, used through
stdin, and their temporary Docker login configuration is removed at exit.

EC2 must be Online in Systems Manager, have outbound access to Docker Hub, AWS,
Cloudflare and application dependencies, and run Docker Engine with Compose.
The workflow bootstraps Docker on Ubuntu if missing. Measure memory when running
the full stack: the current t3.small has about 2 GB RAM and also runs the AI model.

## 4. First release and verification

Prepare tokens, parameters and IAM permissions before the first release. Leave
the repository variable `AUTO_DEPLOY_ENABLED` unset until initialization succeeds;
the first push runs CI without deploying. Setting it to `false` also pauses future
automatic deployments while preserving manual releases.

For a new, empty Compose PostgreSQL database, manually run the workflow on `main`
with `deploy=true` and `initialize_database=true`. Initialization is explicit and
only creates the frozen schema in `prisma/release-baseline/20261205120000.sql` when
the target schema contains no application tables and no migration history. It
records migrations through `20261205120000_user_push_notifications_enabled` as
applied, then applies all newer migrations normally. The snapshot includes the
language check constraint and overdue-chore archive trigger that `db push` omits.
Do not regenerate this frozen baseline when adding future migrations.
The legacy SQL chain cannot recreate the current schema from scratch, so only a
fresh, empty database gets an automatic baseline. Initialization still validates
that both applications point to the Compose PostgreSQL public schema.

Every release starts/waits for PostgreSQL, runs `scripts/migrate-release.cjs` from
the **new Core image**, and applies pending SQL with `prisma migrate deploy` before
updating Core/Worker or the rest of the application stack. This includes regular
pushes to `main` when `AUTO_DEPLOY_ENABLED=true`, and manual releases. The runner
requires a completed legacy baseline through
`20261205120000_user_push_notifications_enabled` before migrating an existing
database. It never uses `db push` or automatically marks old SQL applied on an
existing database, even when `initialize_database=true`.

For an existing database originally created with `db push`, the first release will
stop until its baseline is reviewed. Before that release:

1. Record the deployed image SHA and make a verified PostgreSQL backup. Keep backups
   on protected storage; they contain user data.
2. Compare the actual schema with the schema from that **deployed image**, not the
   new release. Test against a restored copy first. Prisma `migrate diff` can assist,
   but separately inspect custom SQL objects/data migrations it does not represent.
3. Run `prisma migrate resolve --applied <migration-name> --schema prisma/schema.prisma`
   inside that deployed image only for migrations whose effects are already verified
   in the database. Complete the legacy baseline above. Do not mark the new
   `allowProofPhotoUpload` migration (or later pending changes) as applied if its
   column/change is absent; the release runner must apply that SQL normally.
4. Rerun the release. Do not use `initialize_database=true`, `migrate reset`, or a
   blind loop resolving every migration as a workaround for existing data.

If fresh initialization is interrupted after the transactional schema creation or
while recording its baseline, the next run may stop rather than guess. Verify the freshly created
schema and resolve only those already-created effects before retrying.

A migration/baseline failure stops the deploy before replacing application
containers and leaves `.deployed-revision` unchanged. PostgreSQL may already have
started/recreated. Database changes completed before a migration failure are not
automatically rolled back. Migrations must remain compatible with the previously
running API/Worker; use additive changes and separate destructive cleanup releases.

Verify GitHub's deploy job succeeds, the SSM command succeeds, all Compose services
are healthy, and the domain serves the API. Also test login, uploads, AI review,
Worker jobs and Socket.IO. Container health checks alone do not cover those flows.

Deployments use a lock and GitHub concurrency to avoid overlap. Compose updates on
one machine may interrupt HTTP requests and WebSocket sessions. A failed health
check fails the job and does not update `.deployed-revision`; it does not automatically
restore containers that were already replaced. Record the prior revision and keep
its release bundle and images. To recover, restore the prior verified image SHA
using its Compose bundle and the same environment/volumes, only if database schema
and configuration are compatible. Never use `docker compose down -v` for rollback.

References: [Docker GitHub Actions](https://docs.docker.com/build/ci/github-actions/)
and [Docker Hub access tokens](https://docs.docker.com/security/access-tokens/).

## Automatic local release image retention

`scripts/deploy-ec2.sh` cleans local application images while holding the deployment
lock. `/opt/findkids-be/.release-history` records at most two successful SHAs:
the current deployment and the previous successful deployment for manual recovery.
It is updated only after Compose health checks pass, together with the existing
`.deployed-revision` marker. A retry of the current SHA preserves its rollback SHA.

- Before pulling, verified history protects both successful releases and the
  incoming SHA; other eligible release images can be removed to free space.
- After successful health checks, the new current SHA and its successful predecessor
  are retained; older eligible images can be removed.
- Only the configured Docker Hub repository's `nestjs-core-<40-hex-SHA>`,
  `nestjs-worker-<40-hex-SHA>` and `fastapi-ai-<40-hex-SHA>` tags are eligible.
  Every candidate is checked against **all containers, including stopped ones**.
  Removal uses `docker image rm --no-prune` without force. Referenced images can
  therefore cause more than two releases to remain locally.
- Containers, volumes, database data, infrastructure images, unrelated repositories,
  floating tags and Docker Hub images are outside this cleanup. Release bundles
  and S3 objects are also outside its scope.

On the first upgrade, an existing host has no verified `.release-history`.
Pre-pull cleanup is skipped until a distinct release succeeds and establishes
the two known successful SHAs. A retry of the same legacy SHA preserves its cache
because the previous successful SHA cannot be inferred safely. Missing, malformed
or mismatched history also disables pre-pull cleanup; a malformed deployed marker
stops the script for administrator review. Do not edit these files to guess history.

Before pull, the script requires **8 GiB free** on the deployment filesystem,
Docker data filesystem and `/var/lib/containerd` filesystem when present. This is
minimum operational headroom, not a guarantee that every future image set fits.
Insufficient space stops before pulling, migrating or updating services. Inspect
disk usage or expand EBS; do not delete database volumes. A legacy host already
below the threshold may need one reviewed cleanup or expansion before this first
upgrade can complete. Failed downloads, logs and backups can still require attention.

Cleanup errors emit warnings. Pre-pull errors still lead to the disk-space check;
post-success cleanup errors do not turn a healthy deployment into a failed job.
Disk space is not continuously monitored by this script, and no automatic database
or application rollback is introduced. Retained images still require a compatible
schema/configuration and the matching release bundle for recovery.

Run `bash scripts/tests/deploy-ec2.test.sh` on Linux to verify retention, failure
handling, disk guard and locking using mocked Docker/AWS commands.

## Optional direct PostgreSQL access from pgAdmin

`scripts/prepare-postgres-access.sh <client-ip>/32 <server-hostname-or-ip>` prepares
a host-local overlay at `/opt/findkids-be/postgres-access/compose.yml`, takes a
database dump under `/opt/findkids-be/backups`, creates a private administration
CA and a server certificate, and configures PostgreSQL authentication rules.
Run it as an administrator on EC2 only after reviewing the intended public access.
It does not change AWS firewall rules or recreate containers by itself.

The next deployment includes that overlay and recreates PostgreSQL with native
TLS enabled and IPv4 host port 5432 published. Existing Docker-network application
connections remain supported. External connections require TLS, password
authentication and the exact client IPv4. The EC2 security group must separately
allow TCP 5432 from that same `/32`; keep all other external sources blocked.
Allow for a brief database/API interruption during the PostgreSQL restart.

For pgAdmin, use the reviewed public endpoint and port 5432, the existing database
name/username/password, SSL mode `Verify-Full`, and the **public** CA certificate
printed by the preparation script. Do not copy CA/server private keys off EC2.
The server certificate lasts one year; the CA lasts five years. Renew deliberately
before expiry. A change in the client public IP requires updating both the
PostgreSQL access rules and the security-group source. A change in the server
endpoint requires a matching server certificate and pgAdmin host configuration.

Application `.env` files and CA private keys are outside release bundles/images.
The host-local overlay persists across releases. To disable direct access, first
remove its AWS inbound rule, then archive the overlay outside this exact path and
deploy again to restore PostgreSQL without a published host port. Keep the
database volumes, backups and private key material; never use `down -v`.
