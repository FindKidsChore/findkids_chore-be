#!/usr/bin/env bash
# Prepare an optional TLS endpoint. The next release applies the overlay.
# This script does not modify cloud firewall rules or start/recreate containers.
set -euo pipefail
client_cidr=${1:?Pass the allowed client IPv4 address with /32}
server_name=${2:?Pass the public hostname or IPv4 used by pgAdmin}
[[ "$client_cidr" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}/32$ ]]
IFS=. read -r a b c d <<< "${client_cidr%/32}"
for octet in "$a" "$b" "$c" "$d"; do (( 10#$octet <= 255 )); done
[[ "$server_name" =~ ^[a-z0-9][a-z0-9.-]{1,251}[a-z0-9]$ ]]
[[ "$EUID" == 0 ]]
command -v openssl >/dev/null
umask 077
root=${FINDKIDS_DEPLOY_ROOT:-/opt/findkids-be}
[[ "$root" == /* && -f "$root/.deployed-revision" ]]
exec 9>"$root/.deploy.lock"
flock -n 9
container=${FINDKIDS_POSTGRES_CONTAINER:-findkids-postgres-1}
[[ "$(docker inspect -f '{{.State.Running}}' "$container")" == true ]]
network=$(docker inspect -f '{{range $name, $value := .NetworkSettings.Networks}}{{$name}}{{"\n"}}{{end}}' "$container")
[[ "$network" =~ ^[a-zA-Z0-9_-]+$ ]]
subnet=$(docker network inspect -f '{{range .IPAM.Config}}{{.Subnet}}{{"\n"}}{{end}}' "$network")
[[ "$subnet" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}/([0-9]|[12][0-9]|3[0-2])$ ]]
pg_uid=$(docker exec "$container" id -u postgres)
pg_gid=$(docker exec "$container" id -g postgres)
[[ "$pg_uid" =~ ^[0-9]+$ && "$pg_gid" =~ ^[0-9]+$ ]]
access="$root/postgres-access"
mkdir -p "$access/pki" "$access/tls" "$root/backups"
chmod 700 "$access" "$access/pki" "$access/tls" "$root/backups"
# Take a database backup on EC2 before preparing the upcoming restart.
backup="$root/backups/before-postgres-access-$(date -u +%Y%m%dT%H%M%S)-$$.dump"
docker exec "$container" sh -ec 'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$backup"
[[ -s "$backup" ]]
if [[ ! -f "$access/pki/ca.key" ]]; then
  [[ ! -f "$access/pki/ca.crt" ]]
  openssl req -x509 -newkey rsa:3072 -sha256 -nodes -days 1825 \
    -subj '/CN=FindKids PostgreSQL administration CA' \
    -addext 'basicConstraints=critical,CA:TRUE' \
    -addext 'keyUsage=critical,keyCertSign,cRLSign' \
    -keyout "$access/pki/ca.key" -out "$access/pki/ca.crt" 2>/dev/null
fi
openssl req -new -newkey rsa:3072 -sha256 -nodes \
  -subj "/CN=$server_name" -keyout "$access/tls/server.key" -out "$access/pki/server.csr" 2>/dev/null
san="DNS:$server_name"
if [[ "$server_name" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]]; then san="IP:$server_name"; fi
cat > "$access/pki/server.ext" <<EOF
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=$san
EOF
openssl x509 -req -sha256 -days 365 -in "$access/pki/server.csr" \
  -CA "$access/pki/ca.crt" -CAkey "$access/pki/ca.key" -CAcreateserial \
  -extfile "$access/pki/server.ext" -out "$access/tls/server.crt" 2>/dev/null
openssl verify -CAfile "$access/pki/ca.crt" "$access/tls/server.crt" >/dev/null
cat > "$access/tls/pg_hba.conf" <<EOF
# Local administration and existing application traffic in the Compose network.
local all all trust
host all all 127.0.0.1/32 scram-sha-256
host all all ::1/128 scram-sha-256
host all all $subnet scram-sha-256
# External pgAdmin: only this IPv4 and only TLS with password authentication.
hostssl all all $client_cidr scram-sha-256
host all all 0.0.0.0/0 reject
host all all ::/0 reject
EOF
chmod 600 "$access/tls/"*
chown -R "$pg_uid:$pg_gid" "$access/tls"
# Root owns the private parent; the mounted directory is traversable by postgres.
cat > "$access/compose.yml.tmp" <<EOF
services:
  postgres:
    ports:
      - '0.0.0.0:5432:5432'
    command:
      - postgres
      - -c
      - ssl=on
      - -c
      - ssl_min_protocol_version=TLSv1.2
      - -c
      - ssl_cert_file=/etc/postgresql/access/server.crt
      - -c
      - ssl_key_file=/etc/postgresql/access/server.key
      - -c
      - hba_file=/etc/postgresql/access/pg_hba.conf
    volumes:
      - '$access/tls:/etc/postgresql/access:ro'
EOF
mv "$access/compose.yml.tmp" "$access/compose.yml"
printf '%s\n' "$client_cidr" > "$access/client-cidr"
printf '%s\n' "$server_name" > "$access/server-name"
printf 'Prepared PostgreSQL TLS access for %s at %s:5432.\n' "$client_cidr" "$server_name"
printf 'Overlay will be applied on the next deployment. Configure the AWS firewall before opening access.\n'
printf 'CA certificate (public, for pgAdmin Verify-Full):\n'
cat "$access/pki/ca.crt"
openssl x509 -in "$access/pki/ca.crt" -noout -sha256 -fingerprint
