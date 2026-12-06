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
chmod +x "$scratch/bin/docker"
export PATH="$scratch/bin:$PATH"
sha=1234567890123456789012345678901234567890
for failure in none overlay initialize credential namespace config pull postgres invalid-initialization baseline migration health; do
  case_dir="$scratch/$failure"
  mkdir -p "$case_dir"
  export FINDKIDS_DEPLOY_ROOT="$case_dir/deployment"
  export MOCK_LOG="$case_dir/commands" MOCK_AUTH_PATH="$case_dir/auth-path" MOCK_FAILURE="$failure"
  mkdir -p "$FINDKIDS_DEPLOY_ROOT"
  if [[ "$failure" == overlay ]]; then
    mkdir -p "$FINDKIDS_DEPLOY_ROOT/postgres-access"
    echo 'services: {}' > "$FINDKIDS_DEPLOY_ROOT/postgres-access/compose.yml"
  fi
  echo previous-revision > "$FINDKIDS_DEPLOY_ROOT/.deployed-revision"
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
    [[ "$(cat "$FINDKIDS_DEPLOY_ROOT/.deployed-revision")" == previous-revision ]]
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
# Invalid prefixes must fail before invoking Docker or creating deployment state.
export FINDKIDS_DEPLOY_ROOT="$scratch/invalid"
if bash "$repo/scripts/deploy-ec2.sh" "$sha" 'docker.io/votrieuan/findkids;touch /tmp/invalid' ap-southeast-1 "$scratch/release" false >/dev/null 2>&1; then
  echo 'FAIL invalid prefix accepted' >&2
  exit 1
fi
[[ ! -e "$FINDKIDS_DEPLOY_ROOT" ]]
echo 'PASS invalid registry prefix rejected'
