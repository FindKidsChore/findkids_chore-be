#!/usr/bin/env bash
set -euo pipefail

release_sha=${1:?Pass the released Git commit}
image_prefix=${2:?Pass the Docker Hub repository prefix}
region=${3:?Pass the AWS region}
release_dir=${4:?Pass the extracted release directory}
initialize_database=${5:?Pass true or false for database initialization}
[[ "$release_sha" =~ ^[0-9a-f]{40}$ ]]
[[ "$region" =~ ^[a-z]{2}(-[a-z]+)+-[0-9]+$ ]]
[[ "$image_prefix" =~ ^docker\.io/([a-z0-9][a-z0-9_-]{2,29})/findkids-chore-be$ ]]
dockerhub_namespace=${BASH_REMATCH[1]}
[[ "$release_dir" == /* ]]
[[ "$initialize_database" == true || "$initialize_database" == false ]]

umask 077
deployment_root=${FINDKIDS_DEPLOY_ROOT:-/opt/findkids-be}
[[ "$deployment_root" == /* ]]
mkdir -p "$deployment_root"
cd "$deployment_root"
exec 9>.deploy.lock
flock -n 9

# Retention uses successful deployments, never image creation dates. Old hosts
# have only .deployed-revision: keep their cache until a distinct release succeeds.
deployed_before=
if [[ -f .deployed-revision ]]; then
  deployed_before=$(cat .deployed-revision)
  [[ "$deployed_before" =~ ^[0-9a-f]{40}$ ]] || {
    echo 'Invalid .deployed-revision; review deployment state before retrying.' >&2
    exit 1
  }
fi
release_history=()
history_trusted=false
if [[ -f .release-history ]]; then
  mapfile -t release_history < .release-history
  if (( ${#release_history[@]} >= 1 && ${#release_history[@]} <= 2 )) &&
    [[ "${release_history[0]}" == "$deployed_before" && "$deployed_before" != '' ]]; then
    history_trusted=true
    for retained_sha in "${release_history[@]}"; do
      [[ "$retained_sha" =~ ^[0-9a-f]{40}$ ]] || history_trusted=false
    done
  fi
fi

cleanup_release_images() {
  local images ref repository tag candidate_sha containers retained_sha keep
  if ! images=$(docker image ls --format '{{.Repository}}:{{.Tag}}'); then
    echo 'WARNING: Cannot list images; skipping release image cleanup.' >&2
    return 1
  fi
  local result=0
  while IFS= read -r ref; do
    repository=${ref%:*}
    tag=${ref##*:}
    # Match only this project's three immutable release tag families.
    [[ "${repository#docker.io/}" == "${image_prefix#docker.io/}" ]] || continue
    [[ "$tag" =~ ^(nestjs-core|nestjs-worker|fastapi-ai)-([0-9a-f]{40})$ ]] || continue
    candidate_sha=${BASH_REMATCH[2]}
    keep=false
    for retained_sha in "$@"; do
      if [[ "$candidate_sha" == "$retained_sha" ]]; then keep=true; break; fi
    done
    [[ "$keep" == false ]] || continue
    # Include stopped containers. No force: Docker also guards against a new
    # container referencing this image between the check and removal.
    if ! containers=$(docker container ls --all --quiet --filter "ancestor=$ref"); then
      echo 'WARNING: Cannot check container references; stopping image cleanup.' >&2
      return 1
    fi
    [[ -z "$containers" ]] || continue
    if ! docker image rm --no-prune "$ref"; then
      echo "WARNING: Could not remove release image $ref." >&2
      result=1
    fi
  done <<< "$images"
  return "$result"
}

check_disk_headroom() {
  local docker_root path available_kib
  docker_root=$(docker info --format '{{.DockerRootDir}}')
  [[ "$docker_root" == /* ]] || { echo 'Cannot determine Docker data directory.' >&2; return 1; }
  local paths=("$deployment_root" "$docker_root")
  # Recent Docker versions may put image layers on a separate containerd disk.
  if [[ -d /var/lib/containerd ]]; then paths+=(/var/lib/containerd); fi
  for path in "${paths[@]}"; do
    available_kib=$(df -Pk -- "$path" | awk 'NR == 2 { print $4 }')
    [[ "$available_kib" =~ ^[0-9]+$ ]] || { echo "Cannot read free disk space for $path." >&2; return 1; }
    echo "Available disk space at $path: $available_kib KiB (minimum 8388608 KiB)."
    if (( available_kib < 8388608 )); then
      echo 'Insufficient disk space: keep at least 8 GiB free before pulling a release. Review disk usage or expand EBS.' >&2
      return 1
    fi
  done
}

aws_cli=(docker run --rm --network host amazon/aws-cli:2.27.41)
load_env() {
  local file=$1 parameter=$2 tmp
  if [[ -f "$file" ]]; then return; fi
  mkdir -p "$(dirname "$file")"
  tmp=$(mktemp "${file}.XXXXXX")
  if ! "${aws_cli[@]}" ssm get-parameter --region "$region" --with-decryption \
    --name "/findkids/production/$parameter" --query Parameter.Value --output text > "$tmp"; then
    rm -f -- "$tmp"
    echo "Set SecureString /findkids/production/$parameter in Parameter Store." >&2
    return 1
  fi
  mv -- "$tmp" "$file"
}

load_env .env.prod compose-env
load_env apps/nestjs-core/.env core-env
load_env apps/nestjs-worker/.env worker-env
load_env apps/fastapi-ai/.env ai-env

export DOCKER_CONFIG
DOCKER_CONFIG=$(mktemp -d)
release_state_dir=
cleanup_temporary_files() {
  rm -f -- "$DOCKER_CONFIG/config.json"
  rmdir -- "$DOCKER_CONFIG"
  if [[ -n "$release_state_dir" ]]; then
    rm -f -- "$release_state_dir/history" "$release_state_dir/revision"
    rmdir -- "$release_state_dir"
  fi
}
trap cleanup_temporary_files EXIT
# Pull credentials stay in Parameter Store; never place tokens in an SSM command.
dockerhub_username=$("${aws_cli[@]}" ssm get-parameter --region "$region" --with-decryption \
  --name /findkids/production/dockerhub-username --query Parameter.Value --output text)
[[ "$dockerhub_username" == "$dockerhub_namespace" ]] || { echo 'Docker Hub namespace does not match pull credentials.' >&2; exit 1; }
"${aws_cli[@]}" ssm get-parameter --region "$region" --with-decryption \
  --name /findkids/production/dockerhub-pull-token --query Parameter.Value --output text |
  docker login docker.io --username "$dockerhub_username" --password-stdin

export RELEASE_SHA="$release_sha" RELEASE_IMAGE_PREFIX="$image_prefix"
# This production stack is reached through the existing Cloudflare Tunnel.
export COMPOSE_PROFILES=tunnel
compose=(docker compose --project-name findkids --project-directory "$PWD" --env-file "$PWD/.env.prod"
  -f "$release_dir/docker-compose.yml" -f "$release_dir/docker-compose.prod.yml" -f "$release_dir/docker-compose.release.yml")
# An administrator may opt into IP-restricted PostgreSQL access with TLS.
# Keep this host-specific overlay across releases; defaults still publish no ports.
if [[ -f "$PWD/postgres-access/compose.yml" ]]; then
  compose+=(-f "$PWD/postgres-access/compose.yml")
fi
"${compose[@]}" config --quiet
if [[ "$history_trusted" == true ]]; then
  # Preserve the incoming SHA too, allowing retries to reuse downloaded layers.
  if ! cleanup_release_images "${release_history[@]}" "$release_sha"; then
    echo 'WARNING: Pre-pull image cleanup incomplete; checking available space.' >&2
  fi
else
  echo 'Release history unavailable/unverified; skipping pre-pull image cleanup.'
fi
check_disk_headroom
"${compose[@]}" pull
"${compose[@]}" up -d --wait --wait-timeout 90 postgres
if [[ "$initialize_database" == true ]]; then
  # Validate the rendered credentials without printing the configuration or URL.
  # This permits URL-encoded passwords while rejecting external database targets.
  "${compose[@]}" config --format json |
    docker run --rm -i --network none --entrypoint node "${image_prefix}:nestjs-core-${release_sha}" -e '
      let input = "";
      process.stdin.on("data", chunk => input += chunk);
      process.stdin.on("end", () => {
        try {
          const services = JSON.parse(input).services;
          const pg = services.postgres.environment;
          for (const name of ["nestjs-core", "nestjs-worker"]) {
            const url = new URL(services[name].environment.DATABASE_URL);
            if (url.protocol !== "postgresql:" || url.hostname !== "postgres" ||
                url.port !== "5432" || decodeURIComponent(url.username) !== pg.POSTGRES_USER ||
                decodeURIComponent(url.password) !== pg.POSTGRES_PASSWORD ||
                decodeURIComponent(url.pathname.slice(1)) !== pg.POSTGRES_DB ||
                url.searchParams.get("schema") !== "public") throw new Error();
          }
        } catch {
          console.error("Schema initialization requires matching Compose PostgreSQL credentials and the public schema.");
          process.exitCode = 1;
        }
      });'
fi
# Use the new image's migration files while the previous applications keep running.
# set -e stops the release here if initialization, baseline checks or migrations fail.
"${compose[@]}" run --rm -T --no-deps --entrypoint node nestjs-core \
  scripts/migrate-release.cjs "$initialize_database"
"${compose[@]}" up -d --no-build --wait --wait-timeout 240

# A retry of the current SHA must not discard its known rollback release.
next_history=("$release_sha")
if [[ -n "$deployed_before" && "$deployed_before" != "$release_sha" ]]; then
  next_history+=("$deployed_before")
elif [[ "$history_trusted" == true && ${#release_history[@]} == 2 ]]; then
  next_history+=("${release_history[1]}")
fi
if [[ "$release_sha" != "$deployed_before" || "$history_trusted" == true ]]; then
  release_state_dir=$(mktemp -d "$deployment_root/.release-state.XXXXXX")
  printf '%s\n' "${next_history[@]}" > "$release_state_dir/history"
  printf '%s\n' "$release_sha" > "$release_state_dir/revision"
  # Each rename is atomic. An interruption between them leaves a mismatch,
  # which safely disables pre-pull cleanup on the next attempt.
  mv -- "$release_state_dir/history" .release-history
  mv -- "$release_state_dir/revision" .deployed-revision
  if ! cleanup_release_images "${next_history[@]}"; then
    echo 'WARNING: Release is healthy; image cleanup incomplete. Review disk usage.' >&2
  fi
else
  echo 'Release is healthy; preserving legacy cache until a distinct release establishes rollback history.'
fi
