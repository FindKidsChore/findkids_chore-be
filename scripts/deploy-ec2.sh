#!/usr/bin/env bash
set -euo pipefail

release_sha=${1:?Pass the released Git commit}
image_prefix=${2:?Pass the ECR repository prefix}
region=${3:?Pass the AWS region}
release_dir=${4:?Pass the extracted release directory}
registry=${image_prefix%/*}
[[ "$release_sha" =~ ^[0-9a-f]{40}$ ]]
[[ "$region" =~ ^[a-z]{2}(-[a-z]+)+-[0-9]+$ ]]
[[ "$registry" =~ ^[0-9]{12}\.dkr\.ecr\.[a-z0-9-]+\.amazonaws\.com$ && "$registry" == *."$region".amazonaws.com ]]
[[ "$image_prefix" == "$registry/findkids" && "$release_dir" == /* ]]

cd /opt/findkids-be
exec 9>.deploy.lock
flock -n 9

export DOCKER_CONFIG
DOCKER_CONFIG=$(mktemp -d)
trap 'rm -f -- "$DOCKER_CONFIG/config.json"; rmdir -- "$DOCKER_CONFIG"' EXIT
docker run --rm --network host amazon/aws-cli:2.27.41 ecr get-login-password --region "$region" |
  docker login "$registry" --username AWS --password-stdin

export RELEASE_SHA="$release_sha" RELEASE_IMAGE_PREFIX="$image_prefix"
compose=(docker compose --project-name findkids --project-directory "$PWD" --env-file "$PWD/.env.prod"
  -f "$release_dir/docker-compose.yml" -f "$release_dir/docker-compose.prod.yml" -f "$release_dir/docker-compose.release.yml")
"${compose[@]}" config --quiet
"${compose[@]}" pull nestjs-core nestjs-worker fastapi-ai
"${compose[@]}" up -d --no-build --wait --wait-timeout 240
printf '%s\n' "$release_sha" > .deployed-revision
