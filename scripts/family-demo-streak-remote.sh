#!/usr/bin/env bash
set -euo pipefail
umask 077
run_dir=${1:?Pass staging directory}
mode=${2:-check}
email=${3:?Pass the parent email}
family=${4:?Pass the expected family UUID}
[[ "$run_dir" == /opt/findkids-be/streak-20261208-* && -d "$run_dir" ]]
[[ "$mode" == check || "$mode" == apply || "$mode" == verify ]]
cd "$run_dir"
core=$(docker ps -q --filter label=com.docker.compose.project=findkids --filter label=com.docker.compose.service=nestjs-core)
pg=$(docker ps -q --filter label=com.docker.compose.project=findkids --filter label=com.docker.compose.service=postgres)
[[ -n "$core" && -n "$pg" && "$core" != *$'\n'* && "$pg" != *$'\n'* ]]
container_dir="/tmp/$(basename "$run_dir")"
base=/tmp/family-demo-20261208/recovery.json
seed=(docker exec -u 0 -e NODE_PATH=/app/node_modules -e FAMILY_DEMO_CORE_DIST=/app/apps/nestjs-core/dist/src
  "$core" node "$container_dir/seed-family-demo-streak.cjs" --email "$email" --family-id "$family" --base-backup "$base")

if [[ "$mode" == check ]]; then
  image=$(docker inspect --format '{{.Config.Image}}' "$core")
  fixture_created=false
  cleanup_fixture() {
    if [[ "$fixture_created" == true ]]; then
      docker exec "$pg" sh -c 'dropdb -U "$POSTGRES_USER" family_demo_streak_fixture_20261208'
    fi
    rm -f -- "$run_dir/fixture.env"
  }
  trap cleanup_fixture EXIT
  docker exec "$pg" sh -c 'createdb -U "$POSTGRES_USER" family_demo_streak_fixture_20261208'
  fixture_created=true
  docker exec "$core" node -e 'const u=new URL(process.env.DATABASE_URL);u.hostname="127.0.0.1";u.port="5432";u.pathname="/family_demo_streak_fixture_20261208";u.searchParams.set("schema","family_demo_streak_fixture");process.stdout.write("DATABASE_URL="+u.href+"\nFAMILY_DEMO_STREAK_TEST_DATABASE_URL="+u.href+"\n")' > fixture.env
  docker run --rm --user 0 --network "container:$pg" --env-file "$run_dir/fixture.env" \
    -e NODE_PATH=/app/node_modules -e FAMILY_DEMO_CORE_DIST=/app/apps/nestjs-core/dist/src \
    -v "$run_dir:/opt/streak-fixture" --entrypoint sh "$image" -c '
      set -eu
      cd /app/apps/nestjs-core
      node /app/node_modules/prisma/build/index.js db push --schema=/opt/streak-fixture/schema.prisma --skip-generate >/dev/null
      node --test /opt/streak-fixture/seed-family-demo-streak.test.cjs /opt/streak-fixture/seed-family-demo-streak.integration.cjs
    '
  echo 'STREAK_POSTGRES_TESTS_PASSED'
  docker exec "$pg" sh -c 'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom' > before-streak.dump
  [[ -s before-streak.dump ]]
  docker exec -i "$pg" pg_restore --list < before-streak.dump >/dev/null
  chmod 600 before-streak.dump
  echo 'STREAK_DATABASE_BACKUP_VERIFIED'
  docker exec -u 0 "$core" mkdir -p "$container_dir"
  for script in seed-family-demo.cjs seed-family-demo-streak.cjs; do
    docker cp "$run_dir/$script" "$core:$container_dir/$script"
  done
  "${seed[@]}" > preview.json
  cat preview.json
  echo "STREAK_RUN_DIR=$run_dir"
elif [[ "$mode" == apply ]]; then
  [[ -s before-streak.dump && -s preview.json && ! -e recovery.json ]]
  fingerprint=$(python3 -c 'import json;print(json.load(open("preview.json"))["fingerprint"])')
  [[ "$fingerprint" =~ ^[0-9a-f]{64}$ ]]
  # Preserve a recovery manifest even when the client loses the commit acknowledgement.
  copy_recovery() {
    if docker cp "$core:$container_dir/recovery.json" "$run_dir/recovery.json" 2>/dev/null; then
      chmod 600 "$run_dir/recovery.json"
    fi
  }
  trap copy_recovery EXIT
  "${seed[@]}" --apply --expected-fingerprint "$fingerprint" --backup-file "$container_dir/recovery.json"
  docker cp "$core:$container_dir/recovery.json" "$run_dir/recovery.json"
  chmod 600 recovery.json
  [[ -s recovery.json ]]
  "${seed[@]}" --apply --expected-fingerprint "$fingerprint" --backup-file "$container_dir/recovery.json"
  "${seed[@]}" --verify --backup-file "$container_dir/recovery.json"
  echo "STREAK_RECOVERY_DIR=$run_dir"
  echo 'FAMILY_DEMO_STREAK_COMPLETE'
else
  "${seed[@]}" --verify --backup-file "$container_dir/recovery.json"
fi
