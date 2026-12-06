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
trap 'rm -f -- "$DOCKER_CONFIG/config.json"; rmdir -- "$DOCKER_CONFIG"' EXIT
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
  "${compose[@]}" up -d --wait --wait-timeout 90 postgres
  table_count=$("${compose[@]}" exec -T postgres sh -ec \
    'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "SELECT count(*) FROM pg_catalog.pg_tables WHERE schemaname = '\''public'\''"')
  if [[ "$table_count" == 0 ]]; then
    "${compose[@]}" run --rm -T --no-deps --entrypoint /app/node_modules/.bin/prisma nestjs-core \
      db push --skip-generate --schema prisma/schema.prisma
  else
    echo 'PostgreSQL already has tables. Skipping initial schema setup.'
  fi
fi
"${compose[@]}" up -d --no-build --wait --wait-timeout 240
printf '%s\n' "$release_sha" > .deployed-revision
