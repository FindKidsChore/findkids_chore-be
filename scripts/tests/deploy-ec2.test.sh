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
    *' config '*) [[ "$MOCK_FAILURE" != config ]] ;;
    *' pull '*) [[ "$MOCK_FAILURE" != pull ]] ;;
    *' up '*) [[ "$MOCK_FAILURE" != health ]] ;;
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
for failure in none overlay credential namespace config pull health; do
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
  result=0
  bash "$repo/scripts/deploy-ec2.sh" "$sha" docker.io/votrieuan/findkids-chore-be ap-southeast-1 "$scratch/release" false > "$case_dir/output" 2>&1 || result=$?
  if [[ "$failure" == none || "$failure" == overlay ]]; then
    [[ "$result" == 0 ]]
    [[ "$(cat "$FINDKIDS_DEPLOY_ROOT/.deployed-revision")" == "$sha" ]]
    grep -q ' pull$' "$MOCK_LOG"
    grep -q ' up -d --no-build --wait --wait-timeout 240$' "$MOCK_LOG"
    if [[ "$failure" == overlay ]]; then
      grep -q -- "-f $FINDKIDS_DEPLOY_ROOT/postgres-access/compose.yml" "$MOCK_LOG"
    else
      ! grep -q -- '/postgres-access/compose.yml' "$MOCK_LOG"
    fi
  else
    [[ "$result" != 0 ]]
    [[ "$(cat "$FINDKIDS_DEPLOY_ROOT/.deployed-revision")" == previous-revision ]]
    if [[ "$failure" != health ]]; then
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
