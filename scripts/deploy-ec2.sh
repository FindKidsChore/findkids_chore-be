#!/usr/bin/env bash
set -euo pipefail

release_sha=${1:?Pass the released Git commit}
image_prefix=${2:?Pass the ECR repository prefix}
region=${3:?Pass the AWS region}
release_dir=${4:?Pass the extracted release directory}
initialize_database=${5:?Pass true or false for database initialization}
registry=${image_prefix%/*}
[[ "$release_sha" =~ ^[0-9a-f]{40}$ ]]
[[ "$region" =~ ^[a-z]{2}(-[a-z]+)+-[0-9]+$ ]]
[[ "$registry" =~ ^[0-9]{12}\.dkr\.ecr\.[a-z0-9-]+\.amazonaws\.com$ && "$registry" == *."$region".amazonaws.com ]]
[[ "$image_prefix" == "$registry/findkids" && "$release_dir" == /* ]]
[[ "$initialize_database" == true || "$initialize_database" == false ]]

umask 077
mkdir -p /opt/findkids-be
cd /opt/findkids-be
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
"${aws_cli[@]}" ecr get-login-password --region "$region" |
  docker login "$registry" --username AWS --password-stdin

export RELEASE_SHA="$release_sha" RELEASE_IMAGE_PREFIX="$image_prefix"
compose=(docker compose --project-name findkids --project-directory "$PWD" --env-file "$PWD/.env.prod"
  -f "$release_dir/docker-compose.yml" -f "$release_dir/docker-compose.prod.yml" -f "$release_dir/docker-compose.release.yml")
"${compose[@]}" config --quiet
"${compose[@]}" pull nestjs-core nestjs-worker fastapi-ai
if [[ "$initialize_database" == true ]]; then
  compose_environment=$("${compose[@]}" config --environment)
  if [[ "$compose_environment" =~ (^|$'\n')COMPOSE_DATABASE_URL=. ]]; then
    echo 'Automatic schema initialization requires the PostgreSQL service managed by this Compose project.' >&2
    exit 1
  fi
  unset compose_environment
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
