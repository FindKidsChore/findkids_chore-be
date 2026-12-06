#!/usr/bin/env bash
set -euo pipefail

release_sha=${1:?Pass the released Git commit}
image_prefix=${2:?Pass the GHCR repository prefix}
[[ "$release_sha" =~ ^[0-9a-f]{40}$ && "$image_prefix" =~ ^ghcr\.io/[a-z0-9_-]+/[a-z0-9_.-]+$ ]]

cd /opt/findkids-be
exec 9>.deploy.lock
flock -n 9

release_dir=$(mktemp -d)
trap 'rm -f -- "$release_dir"/docker-compose{,.prod,.release}.yml; rmdir -- "$release_dir"' EXIT
for file in docker-compose.yml docker-compose.prod.yml docker-compose.release.yml; do
  git show "$release_sha:$file" > "$release_dir/$file"
done

export RELEASE_SHA="$release_sha" RELEASE_IMAGE_PREFIX="$image_prefix"
compose=(docker compose --project-name findkids --project-directory "$PWD" --env-file "$PWD/.env.prod"
  -f "$release_dir/docker-compose.yml" -f "$release_dir/docker-compose.prod.yml" -f "$release_dir/docker-compose.release.yml")
"${compose[@]}" config --quiet
"${compose[@]}" pull nestjs-core nestjs-worker fastapi-ai
"${compose[@]}" up -d --no-build --wait --wait-timeout 240
printf '%s\n' "$release_sha" > .deployed-revision
