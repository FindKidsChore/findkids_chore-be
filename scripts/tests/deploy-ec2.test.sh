#!/usr/bin/env bash
# Exercise release failure handling without cloud access, real tokens or containers.
set -euo pipefail
repo=$(cd "$(dirname "$0")/../.." && pwd)
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
mkdir -p "$scratch/bin" "$scratch/release"
cat > "$scratch/bin/docker" <<'MOCK'
#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "$*" >> "$MOCK_LOG"
if [[ "$1" == run ]]; then
  if [[ " $* " == *' --entrypoint node '* ]]; then
    # Execute the real initialization target check using the fixture Compose JSON.
    while [[ "$1" != -e ]]; do shift; done
    exec "${TEST_NODE_BINARY:-node}" -e "$2"
  fi
  parameter=
  while (( $# )); do
    if [[ "$1" == --name ]]; then parameter=$2; break; fi
    shift
  done
  case "$parameter" in
    */dockerhub-username)
      if [[ "$MOCK_FAILURE" == namespace ]]; then echo differentuser; else echo votrieuan; fi ;;
    */dockerhub-pull-token)
      if [[ "$MOCK_FAILURE" == credential ]]; then exit 1; fi
      echo fake-test-pull-token ;;
    */compose-env) printf 'DB_PASSWORD=fixture\nCLOUDFLARE_TUNNEL_TOKEN=fixture\n' ;;
    *) echo NODE_ENV=production ;;
  esac
elif [[ "$1" == login ]]; then
  token=$(cat)
  [[ "$token" == fake-test-pull-token ]]
  printf '{}' > "$DOCKER_CONFIG/config.json"
  printf '%s\n' "$DOCKER_CONFIG" > "$MOCK_AUTH_PATH"
elif [[ "$1" == info ]]; then
  echo "$FINDKIDS_DEPLOY_ROOT"
elif [[ "$1 $2" == 'image ls' ]]; then
  [[ "$MOCK_FAILURE" != image-list ]] || exit 1
  if [[ -f "$MOCK_LOG.images" ]]; then
    while IFS= read -r ref; do
      if ! grep -Fxq -- "$ref" "$MOCK_LOG.removed"; then echo "$ref"; fi
    done < "$MOCK_LOG.images"
  fi
elif [[ "$1 $2" == 'container ls' ]]; then
  [[ "$MOCK_FAILURE" != image-references ]] || exit 1
  [[ "$*" == "container ls --all --quiet --filter ancestor="* ]]
  if grep -Fxq -- "${6#ancestor=}" "$MOCK_LOG.referenced"; then echo stopped-container; fi
elif [[ "$1 $2" == 'image rm' ]]; then
  [[ "$3" == --no-prune && $# == 4 ]]
  [[ "$MOCK_FAILURE" != image-remove ]] || exit 1
  printf '%s\n' "$4" >> "$MOCK_LOG.removed"
elif [[ "$1" == compose ]]; then
  [[ "$COMPOSE_PROFILES" == tunnel ]]
  case " $* " in
    *' config --format json '*)
      worker_url='postgresql://postgres:fixture@postgres:5432/findkids_chore?schema=public'
      if [[ "$MOCK_FAILURE" == invalid-initialization ]]; then worker_url='postgresql://postgres:fixture@external:5432/findkids_chore?schema=public'; fi
      printf '{"services":{"postgres":{"environment":{"POSTGRES_USER":"postgres","POSTGRES_PASSWORD":"fixture","POSTGRES_DB":"findkids_chore"}},"nestjs-core":{"environment":{"DATABASE_URL":"postgresql://postgres:fixture@postgres:5432/findkids_chore?schema=public"}},"nestjs-worker":{"environment":{"DATABASE_URL":"%s"}}}}\n' "$worker_url" ;;
    *' config '*) [[ "$MOCK_FAILURE" != config ]] ;;
    *' pull '*) [[ "$MOCK_FAILURE" != pull ]] ;;
    *' up -d --wait --wait-timeout 90 postgres '*) [[ "$MOCK_FAILURE" != postgres ]] ;;
    *' scripts/migrate-release.cjs '*) [[ "$MOCK_FAILURE" != migration && "$MOCK_FAILURE" != baseline ]] ;;
    *' up -d --no-build --wait --wait-timeout 240 '*) [[ "$MOCK_FAILURE" != health ]] ;;
    *) echo 'Unexpected Compose command' >&2; exit 1 ;;
  esac
else
  echo 'Unexpected Docker command' >&2
  exit 1
fi
MOCK
cat > "$scratch/bin/df" <<'MOCK'
#!/usr/bin/env bash
set -euo pipefail
available=20971520
if [[ "$MOCK_FAILURE" == low-disk ]]; then available=1048576; fi
printf 'Filesystem 1024-blocks Used Available Capacity Mounted on\nfixture 31457280 10485760 %s 34%% /\n' "$available"
MOCK
chmod +x "$scratch/bin/docker" "$scratch/bin/df"
export PATH="$scratch/bin:$PATH"
sha=1234567890123456789012345678901234567890
previous=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
for failure in none overlay initialize credential namespace config pull postgres invalid-initialization baseline migration health; do
  case_dir="$scratch/$failure"
  mkdir -p "$case_dir"
  export FINDKIDS_DEPLOY_ROOT="$case_dir/deployment"
  export MOCK_LOG="$case_dir/commands" MOCK_AUTH_PATH="$case_dir/auth-path" MOCK_FAILURE="$failure"
  touch "$MOCK_LOG.removed" "$MOCK_LOG.referenced"
  mkdir -p "$FINDKIDS_DEPLOY_ROOT"
  if [[ "$failure" == overlay ]]; then
    mkdir -p "$FINDKIDS_DEPLOY_ROOT/postgres-access"
    echo 'services: {}' > "$FINDKIDS_DEPLOY_ROOT/postgres-access/compose.yml"
  fi
  echo "$previous" > "$FINDKIDS_DEPLOY_ROOT/.deployed-revision"
  initialize=false
  if [[ "$failure" == initialize || "$failure" == invalid-initialization ]]; then initialize=true; fi
  result=0
  bash "$repo/scripts/deploy-ec2.sh" "$sha" docker.io/votrieuan/findkids-chore-be ap-southeast-1 "$scratch/release" "$initialize" > "$case_dir/output" 2>&1 || result=$?
  if [[ "$failure" == none || "$failure" == overlay || "$failure" == initialize ]]; then
    if [[ "$result" != 0 ]]; then
      cat "$case_dir/output" >&2
      echo "FAIL deployment scenario: $failure" >&2
      exit 1
    fi
    [[ "$(cat "$FINDKIDS_DEPLOY_ROOT/.deployed-revision")" == "$sha" ]]
    grep -q ' pull$' "$MOCK_LOG"
    grep -q ' up -d --wait --wait-timeout 90 postgres$' "$MOCK_LOG"
    grep -q " run --rm -T --no-deps --entrypoint node nestjs-core scripts/migrate-release.cjs $initialize\$" "$MOCK_LOG"
    grep -q ' up -d --no-build --wait --wait-timeout 240$' "$MOCK_LOG"
    postgres_line=$(grep -n ' up -d --wait --wait-timeout 90 postgres$' "$MOCK_LOG" | cut -d: -f1)
    migration_line=$(grep -n " scripts/migrate-release.cjs $initialize\$" "$MOCK_LOG" | cut -d: -f1)
    application_line=$(grep -n ' up -d --no-build --wait --wait-timeout 240$' "$MOCK_LOG" | cut -d: -f1)
    (( postgres_line < migration_line && migration_line < application_line ))
    if [[ "$failure" == overlay ]]; then
      grep -q -- "-f $FINDKIDS_DEPLOY_ROOT/postgres-access/compose.yml" "$MOCK_LOG"
    else
      ! grep -q -- '/postgres-access/compose.yml' "$MOCK_LOG"
    fi
  else
    [[ "$result" != 0 ]]
    [[ "$(cat "$FINDKIDS_DEPLOY_ROOT/.deployed-revision")" == "$previous" ]]
    if [[ "$failure" != health ]]; then

      ! grep -q ' up -d --no-build ' "$MOCK_LOG"
    fi
    case "$failure" in
      credential|namespace|config|pull|postgres|invalid-initialization)
        ! grep -q ' scripts/migrate-release.cjs ' "$MOCK_LOG" ;;
      baseline|migration|health)
        grep -q ' scripts/migrate-release.cjs false$' "$MOCK_LOG" ;;
    esac
    if [[ "$failure" == credential || "$failure" == namespace || "$failure" == config || "$failure" == pull ]]; then
      ! grep -q ' up ' "$MOCK_LOG"
    fi
  fi
  ! grep -q fake-test-pull-token "$MOCK_LOG" "$case_dir/output"
  if [[ -f "$MOCK_AUTH_PATH" ]]; then
    [[ ! -e "$(cat "$MOCK_AUTH_PATH")" ]]
  fi
  echo "PASS deployment scenario: $failure"
done

# Image retention uses the same command mocks as deployment failure tests.
# No real image/container/volume is removed by this suite.
rollback=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
obsolete=cccccccccccccccccccccccccccccccccccccccc
referenced=dddddddddddddddddddddddddddddddddddddddd
prefix=votrieuan/findkids-chore-be
setup_retention_case() {
  case_dir="$scratch/retention-$1"
  mkdir -p "$case_dir/deployment"
  export FINDKIDS_DEPLOY_ROOT="$case_dir/deployment"
  export MOCK_LOG="$case_dir/commands" MOCK_AUTH_PATH="$case_dir/auth-path" MOCK_FAILURE=none
  touch "$MOCK_LOG" "$MOCK_LOG.removed" "$MOCK_LOG.referenced"
  printf '%s\n' "$previous" > "$FINDKIDS_DEPLOY_ROOT/.deployed-revision"
  printf '%s\n' "$previous" "$rollback" > "$FINDKIDS_DEPLOY_ROOT/.release-history"
  for retained in "$sha" "$previous" "$rollback" "$obsolete"; do
    for service in nestjs-core nestjs-worker fastapi-ai; do
      printf '%s:%s-%s\n' "$prefix" "$service" "$retained"
    done
  done > "$MOCK_LOG.images"
}
run_retention_case() {
  result=0
  bash "$repo/scripts/deploy-ec2.sh" "$sha" "docker.io/$prefix" ap-southeast-1 "$scratch/release" false > "$case_dir/output" 2>&1 || result=$?
}
assert_success() {
  if [[ "$result" != 0 ]]; then cat "$case_dir/output" >&2; exit 1; fi
  [[ "$(cat "$FINDKIDS_DEPLOY_ROOT/.deployed-revision")" == "$sha" ]]
  [[ "$(cat "$FINDKIDS_DEPLOY_ROOT/.release-history")" == "$(printf '%s\n' "$sha" "$previous")" ]]
  [[ -z "$(find "$FINDKIDS_DEPLOY_ROOT" -maxdepth 1 -name '.release-state.*' -print)" ]]
}

setup_retention_case normal
# Unrelated repos, floating/malformed tags and referenced old releases survive.
printf '%s\n' "another/findkids-chore-be:nestjs-core-$obsolete" 'postgres:15-alpine' \
  "$prefix:latest" "$prefix:nestjs-core-invalid" "$prefix:custom-$obsolete" \
  "$prefix:nestjs-core-$referenced" >> "$MOCK_LOG.images"
echo "$prefix:nestjs-core-$referenced" > "$MOCK_LOG.referenced"
run_retention_case
assert_success
[[ $(wc -l < "$MOCK_LOG.removed") == 6 ]]
! grep -Eq "$sha|$previous|$referenced|another/|postgres:|:latest|invalid|:custom-" "$MOCK_LOG.removed"
prune_line=$(grep -n "image rm --no-prune $prefix:nestjs-core-$obsolete$" "$MOCK_LOG" | cut -d: -f1)
pull_line=$(grep -n ' pull$' "$MOCK_LOG" | cut -d: -f1)
health_line=$(grep -n ' up -d --no-build --wait --wait-timeout 240$' "$MOCK_LOG" | cut -d: -f1)
rollback_prune_line=$(grep -n "image rm --no-prune $prefix:nestjs-core-$rollback$" "$MOCK_LOG" | cut -d: -f1)
(( prune_line < pull_line && pull_line < health_line && health_line < rollback_prune_line ))
echo 'PASS cleanup order, rollback retention, exact scope and stopped-container protection'

for mode in legacy corrupt mismatch; do
  setup_retention_case "$mode"
  case "$mode" in
    legacy) rm "$FINDKIDS_DEPLOY_ROOT/.release-history" ;;
    corrupt) echo invalid > "$FINDKIDS_DEPLOY_ROOT/.release-history" ;;
    mismatch) printf '%s\n' "$rollback" "$obsolete" > "$FINDKIDS_DEPLOY_ROOT/.release-history" ;;
  esac
  run_retention_case
  assert_success
  prune_line=$(grep -n 'image rm ' "$MOCK_LOG" | head -1 | cut -d: -f1)
  health_line=$(grep -n ' up -d --no-build --wait --wait-timeout 240$' "$MOCK_LOG" | cut -d: -f1)
  (( health_line < prune_line ))
  echo "PASS unverified history defers cleanup: $mode"
done

setup_retention_case same-sha
echo "$sha" > "$FINDKIDS_DEPLOY_ROOT/.deployed-revision"
printf '%s\n' "$sha" "$previous" > "$FINDKIDS_DEPLOY_ROOT/.release-history"
run_retention_case
assert_success
! grep -q "$previous" "$MOCK_LOG.removed"
echo 'PASS retry retains the previous successful release'

setup_retention_case legacy-same-sha
echo "$sha" > "$FINDKIDS_DEPLOY_ROOT/.deployed-revision"
rm "$FINDKIDS_DEPLOY_ROOT/.release-history"
run_retention_case
[[ "$result" == 0 && ! -e "$FINDKIDS_DEPLOY_ROOT/.release-history" && ! -s "$MOCK_LOG.removed" ]]
echo 'PASS retry without verified history preserves legacy cache'

setup_retention_case fresh
rm "$FINDKIDS_DEPLOY_ROOT/.deployed-revision" "$FINDKIDS_DEPLOY_ROOT/.release-history"
run_retention_case
[[ "$result" == 0 && "$(cat "$FINDKIDS_DEPLOY_ROOT/.release-history")" == "$sha" ]]
! grep -q "$sha" "$MOCK_LOG.removed"
echo 'PASS first successful deployment records its history'

for failure in pull migration health low-disk; do
  setup_retention_case "$failure"
  export MOCK_FAILURE="$failure"
  run_retention_case
  [[ "$result" != 0 ]]
  [[ "$(cat "$FINDKIDS_DEPLOY_ROOT/.deployed-revision")" == "$previous" ]]
  [[ "$(cat "$FINDKIDS_DEPLOY_ROOT/.release-history")" == "$(printf '%s\n' "$previous" "$rollback")" ]]
  ! grep -Eq "$sha|$previous|$rollback" "$MOCK_LOG.removed"
  if [[ "$failure" == low-disk ]]; then
    ! grep -Eq ' pull$| up |scripts/migrate-release.cjs' "$MOCK_LOG"
    grep -q 'Insufficient disk space' "$case_dir/output"
  fi
  echo "PASS failed release preserves rollback/history: $failure"
done

for failure in image-list image-references image-remove; do
  setup_retention_case "$failure"
  export MOCK_FAILURE="$failure"
  run_retention_case
  assert_success
  [[ ! -s "$MOCK_LOG.removed" ]]
  grep -q 'WARNING: Release is healthy' "$case_dir/output"
  echo "PASS cleanup failure does not fail healthy deployment: $failure"
done

setup_retention_case invalid-state
echo invalid > "$FINDKIDS_DEPLOY_ROOT/.deployed-revision"
run_retention_case
[[ "$result" != 0 && ! -s "$MOCK_LOG" ]]
echo 'PASS corrupt deployed marker aborts without Docker calls'

setup_retention_case locked
exec 8>"$FINDKIDS_DEPLOY_ROOT/.deploy.lock"
flock -n 8
run_retention_case
exec 8>&-
[[ "$result" != 0 && ! -s "$MOCK_LOG" ]]
echo 'PASS existing deployment lock prevents cleanup/deployment overlap'

# Invalid prefixes must fail before invoking Docker or creating deployment state.
export FINDKIDS_DEPLOY_ROOT="$scratch/invalid"
if bash "$repo/scripts/deploy-ec2.sh" "$sha" 'docker.io/votrieuan/findkids;touch /tmp/invalid' ap-southeast-1 "$scratch/release" false >/dev/null 2>&1; then
  echo 'FAIL invalid prefix accepted' >&2
  exit 1
fi
[[ ! -e "$FINDKIDS_DEPLOY_ROOT" ]]
echo 'PASS invalid registry prefix rejected'
