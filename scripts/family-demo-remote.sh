#!/usr/bin/env bash
set -euo pipefail
umask 077

# Executed only on the existing FindKids EC2 instance through SSM.
# The caller has already staged the reviewed scripts/schema in this directory.
run_dir=${1:?Pass the absolute staging directory}
email=${2:?Pass the parent email}
family=${3:?Pass the expected family UUID}
[[ "$run_dir" == /opt/findkids-be/demo-20261208-* ]]
cd "$run_dir"
core=$(docker ps -q --filter label=com.docker.compose.project=findkids --filter label=com.docker.compose.service=nestjs-core)
pg=$(docker ps -q --filter label=com.docker.compose.project=findkids --filter label=com.docker.compose.service=postgres)
[[ -n "$core" && -n "$pg" && "$core" != *$'\n'* && "$pg" != *$'\n'* ]]
image=$(docker inspect --format '{{.Config.Image}}' "$core")
fixture_db=family_demo_fixture_20261208
fixture_created=false
cleanup() {
  if [[ "$fixture_created" == true ]]; then
    docker exec "$pg" sh -c 'dropdb -U "$POSTGRES_USER" family_demo_fixture_20261208' || true
  fi
  rm -f -- "$run_dir/fixture.env"
  if [[ -f "$run_dir/applied.started" ]]; then
    docker cp "$core:/tmp/family-demo-20261208/recovery.json" "$run_dir/recovery.json" 2>/dev/null || true
    [[ ! -f "$run_dir/recovery.json" ]] || chmod 600 "$run_dir/recovery.json"
  fi
}
trap cleanup EXIT

# An isolated database on the same PostgreSQL server; no production schema changes.
docker exec "$pg" sh -c 'createdb -U "$POSTGRES_USER" family_demo_fixture_20261208'
fixture_created=true
docker exec "$core" node -e 'const u=new URL(process.env.DATABASE_URL);u.hostname="127.0.0.1";u.port="5432";u.pathname="/family_demo_fixture_20261208";u.searchParams.set("schema","family_demo_fixture");process.stdout.write("DATABASE_URL="+u.href+"\nFAMILY_DEMO_TEST_DATABASE_URL="+u.href+"\n")' > fixture.env
docker run --rm --user 0 --network "container:$pg" --env-file "$run_dir/fixture.env" \
  -e NODE_PATH=/app/node_modules -e FAMILY_DEMO_CORE_DIST=/app/apps/nestjs-core/dist/src \
  -v "$run_dir:/opt/family-demo" --entrypoint sh "$image" -c '
    set -eu
    cd /app/apps/nestjs-core
    node /app/node_modules/prisma/build/index.js db push --schema=/opt/family-demo/schema.prisma --skip-generate >/dev/null
    node --test /opt/family-demo/seed-family-demo.test.cjs /opt/family-demo/seed-family-demo.integration.cjs
  '
echo 'ISOLATED_POSTGRES_TESTS_PASSED'

# Keep a full recovery point on EC2; never send its contents to SSM output.
docker exec "$pg" sh -c 'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom' > before.dump
[[ -s before.dump ]]
docker exec -i "$pg" pg_restore --list < before.dump >/dev/null
chmod 600 before.dump
echo 'DATABASE_BACKUP_VERIFIED'

docker exec -u 0 "$core" mkdir -p /tmp/family-demo-20261208
for script in seed-family-demo.cjs verify-family-demo.cjs; do
  docker cp "$run_dir/$script" "$core:/tmp/family-demo-20261208/$script"
done
docker exec -u 0 -e NODE_PATH=/app/node_modules "$core" node /tmp/family-demo-20261208/seed-family-demo.cjs --email "$email" --family-id "$family"
touch applied.started
docker exec -u 0 -e NODE_PATH=/app/node_modules "$core" node /tmp/family-demo-20261208/seed-family-demo.cjs \
  --email "$email" --family-id "$family" --apply --backup-file /tmp/family-demo-20261208/recovery.json
# A second invocation must be a no-op, including star balances.
docker exec -u 0 -e NODE_PATH=/app/node_modules "$core" node /tmp/family-demo-20261208/seed-family-demo.cjs \
  --email "$email" --family-id "$family" --apply --backup-file /tmp/family-demo-20261208/recovery.json
docker exec -u 0 -e NODE_PATH=/app/node_modules -e FAMILY_DEMO_CORE_DIST=/app/apps/nestjs-core/dist/src \
  "$core" node /tmp/family-demo-20261208/verify-family-demo.cjs /tmp/family-demo-20261208/recovery.json
echo 'FAMILY_DEMO_COMPLETE'
