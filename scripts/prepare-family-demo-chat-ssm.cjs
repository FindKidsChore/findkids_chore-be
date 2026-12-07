"use strict";
const fs = require("node:fs"),
  path = require("node:path"),
  { gzipSync } = require("node:zlib");
const target = require("./family-demo-target.cjs").readTarget();
const root = path.resolve(__dirname, "..");
const files = Object.fromEntries(
  [
    "seed-family-demo.cjs",
    "seed-family-demo-chat.cjs",
    "seed-family-demo-chat.test.cjs",
  ].map((n) => [
    n,
    fs.readFileSync(path.join(root, "apps/nestjs-core/prisma", n), "utf8"),
  ]),
);
files["repair-chat.sh"] = `#!/usr/bin/env bash
set -euo pipefail
umask 077
run_dir=\$1
mode=\$2
parent_email=\$3
expected_family=\$4
[[ "\$run_dir" == /opt/findkids-be/chat-20261208-* && -d "\$run_dir" ]]
cd "\$run_dir"
core=\$(docker ps -q --filter label=com.docker.compose.project=findkids --filter label=com.docker.compose.service=nestjs-core)
[[ -n "\$core" && "\$core" != *\$'\\n'* ]]
container_dir="/tmp/\$(basename "\$run_dir")"
seed=(docker exec -u 0 -e NODE_PATH=/app/node_modules -e FAMILY_DEMO_CORE_DIST=/app/apps/nestjs-core/dist/src "\$core" node "\$container_dir/seed-family-demo-chat.cjs" --email "\$parent_email" --family-id "\$expected_family" --base-backup /tmp/family-demo-20261208/recovery.json)
if [[ "\$mode" == check ]]; then
 docker exec -u 0 "\$core" mkdir -p "\$container_dir"
 for f in seed-family-demo.cjs seed-family-demo-chat.cjs seed-family-demo-chat.test.cjs; do docker cp "\$run_dir/\$f" "\$core:\$container_dir/\$f"; done
 docker exec -u 0 -e NODE_PATH=/app/node_modules -e FAMILY_DEMO_CORE_DIST=/app/apps/nestjs-core/dist/src "\$core" node --test "\$container_dir/seed-family-demo-chat.test.cjs"
 "\${seed[@]}" > preview.json
 cat preview.json
 echo "CHAT_RUN_DIR=\$run_dir"
elif [[ "\$mode" == apply ]]; then
 [[ -s preview.json && ! -e recovery.json ]]
 fingerprint=\$(python3 -c 'import json;print(json.load(open("preview.json"))["fingerprint"])')
 [[ "\$fingerprint" =~ ^[0-9a-f]{64}\$ ]]
 copy_recovery(){ if docker cp "\$core:\$container_dir/recovery.json" "\$run_dir/recovery.json" 2>/dev/null; then chmod 600 recovery.json; fi; }
 trap copy_recovery EXIT
 "\${seed[@]}" --apply --expected-fingerprint "\$fingerprint" --backup-file "\$container_dir/recovery.json"
 docker cp "\$core:\$container_dir/recovery.json" "\$run_dir/recovery.json"
 chmod 600 recovery.json
 "\${seed[@]}" --apply --expected-fingerprint "\$fingerprint" --backup-file "\$container_dir/recovery.json"
 "\${seed[@]}" --verify
 echo "CHAT_RECOVERY_DIR=\$run_dir"
else exit 1; fi
`;
const payload = gzipSync(Buffer.from(JSON.stringify(files))).toString("base64");
const command = [
  "set -eu",
  "umask 077",
  "run_dir=$(mktemp -d /opt/findkids-be/chat-20261208-XXXXXX)",
  `printf '%s' '${payload}' | base64 -d | python3 -c 'import sys,gzip,json,pathlib;root=pathlib.Path(sys.argv[1]);files=json.loads(gzip.decompress(sys.stdin.buffer.read()));assert all("/" not in n and "\\\\" not in n and n not in [".",".."] for n in files);[(root/n).write_text(v) for n,v in files.items()]' "$run_dir"`,
  `bash "$run_dir/repair-chat.sh" "$run_dir" check ${target.shellArgs}`,
].join("\n");
const output = path.resolve(
  target.output || path.join(root, "outputs/family-demo-chat-check.sh"),
);
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, command + "\n", { mode: 0o600 });
console.log("Prepared scoped chat reconciliation check.");
